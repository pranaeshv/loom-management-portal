import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const API_URL = process.env.EXPO_PUBLIC_BACKEND_URL || '';
const SYNC_QUEUE_KEY = 'sync_queue_v1';
const LAST_SYNC_AT_KEY = 'last_synced_at';
const SYNC_STATUS_KEY = 'sync_status';
const BASE_RETRY_MS = 2000;
const MAX_RETRY_MS = 60000;
let isSyncRunning = false;

type SyncStatus = 'pending' | 'retrying' | 'synced' | 'failed';
type ConflictPolicy = 'server-wins' | 'drop-on-conflict';
type HttpMethod = 'POST' | 'PUT' | 'DELETE';

type QueuedMutation = {
  id: string;
  path: string;
  method: HttpMethod;
  body?: Record<string, any>;
  token: string;
  dedupeKey: string;
  status: SyncStatus;
  retryCount: number;
  nextRetryAt: number;
  createdAt: number;
  updatedAt: number;
  lastTriedAt?: number;
  lastError?: string;
  conflictPolicy?: ConflictPolicy;
};

function nowMs() {
  return Date.now();
}

async function readQueue(): Promise<QueuedMutation[]> {
  const raw = await AsyncStorage.getItem(SYNC_QUEUE_KEY);
  if (!raw) return [];
  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

async function writeQueue(queue: QueuedMutation[]) {
  await AsyncStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(queue));
}

async function setSyncStatus(status: string) {
  await AsyncStorage.setItem(SYNC_STATUS_KEY, status);
}

async function setLastSyncedAt() {
  await AsyncStorage.setItem(LAST_SYNC_AT_KEY, new Date().toISOString());
}

export function buildDedupeKey(path: string, method: string, body?: Record<string, any>) {
  return `${method}:${path}:${JSON.stringify(body || {})}`;
}

function computeBackoffMs(retryCount: number) {
  return Math.min(BASE_RETRY_MS * Math.pow(2, retryCount), MAX_RETRY_MS);
}

async function enqueueMutation(item: Omit<QueuedMutation, 'id' | 'status' | 'retryCount' | 'nextRetryAt' | 'createdAt' | 'updatedAt'>) {
  const queue = await readQueue();
  const existing = queue.find(q => q.dedupeKey === item.dedupeKey && (q.status === 'pending' || q.status === 'retrying'));
  if (existing) return existing;

  const queued: QueuedMutation = {
    ...item,
    id: `${nowMs()}-${Math.random().toString(36).slice(2, 10)}`,
    status: 'pending',
    retryCount: 0,
    nextRetryAt: nowMs(),
    createdAt: nowMs(),
    updatedAt: nowMs(),
  };
  queue.push(queued);
  await writeQueue(queue);
  await setSyncStatus('queued');
  return queued;
}

async function safeJson(response: Response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export async function processSyncQueue() {
  if (isSyncRunning) return;
  isSyncRunning = true;
  try {
    const queue = await readQueue();
    if (queue.length === 0) return;

    let changed = false;
    for (const item of queue) {
      if (!(item.status === 'pending' || item.status === 'retrying')) continue;
      if (item.nextRetryAt > nowMs()) continue;

      try {
        const response = await fetch(`${API_URL}${item.path}`, {
          method: item.method,
          headers: {
            Authorization: `Bearer ${item.token}`,
            'Content-Type': 'application/json',
            'X-Idempotency-Key': item.dedupeKey,
          },
          body: item.body ? JSON.stringify(item.body) : undefined,
        });

        const payload = await safeJson(response);
        if (response.ok) {
          item.status = 'synced';
          item.updatedAt = nowMs();
          item.lastTriedAt = nowMs();
          changed = true;
          continue;
        }

        if ((response.status === 409 || response.status === 404) && item.conflictPolicy === 'server-wins') {
          item.status = 'synced';
          item.updatedAt = nowMs();
          item.lastTriedAt = nowMs();
          item.lastError = payload?.detail || `conflict-${response.status}`;
          changed = true;
          continue;
        }

        item.retryCount += 1;
        item.status = 'retrying';
        item.lastTriedAt = nowMs();
        item.updatedAt = nowMs();
        item.lastError = payload?.detail || `HTTP ${response.status}`;
        item.nextRetryAt = nowMs() + computeBackoffMs(item.retryCount);
        changed = true;
      } catch (error: any) {
        item.retryCount += 1;
        item.status = 'retrying';
        item.lastTriedAt = nowMs();
        item.updatedAt = nowMs();
        item.lastError = error?.message || 'Network error';
        item.nextRetryAt = nowMs() + computeBackoffMs(item.retryCount);
        changed = true;
      }
    }

    if (changed) {
      const active = queue.filter(q => q.status === 'pending' || q.status === 'retrying');
      await writeQueue(active);
      if (active.length === 0) {
        await setLastSyncedAt();
        await setSyncStatus('idle');
      } else {
        await setSyncStatus('retrying');
      }
    }
  } finally {
    isSyncRunning = false;
  }
}

export async function requestWithOfflineQueue(args: {
  path: string;
  method: HttpMethod;
  token: string;
  body?: Record<string, any>;
  dedupeKey?: string;
  conflictPolicy?: ConflictPolicy;
}) {
  const dedupeKey = args.dedupeKey || buildDedupeKey(args.path, args.method, args.body);
  try {
    const response = await fetch(`${API_URL}${args.path}`, {
      method: args.method,
      headers: {
        Authorization: `Bearer ${args.token}`,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': dedupeKey,
      },
      body: args.body ? JSON.stringify(args.body) : undefined,
    });
    const data = await safeJson(response);
    return { ok: response.ok, status: response.status, data, queued: false };
  } catch (error) {
    await enqueueMutation({
      path: args.path,
      method: args.method,
      body: args.body,
      token: args.token,
      dedupeKey,
      conflictPolicy: args.conflictPolicy || 'server-wins',
    });
    return { ok: false, status: 0, data: { detail: 'Queued for sync. Will retry automatically when online.' }, queued: true };
  }
}

async function readCached<T>(key: string): Promise<T | null> {
  const raw = await AsyncStorage.getItem(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function writeCached<T>(key: string, value: T) {
  await AsyncStorage.setItem(key, JSON.stringify(value));
}

export async function fetchWithOfflineCache<T>(args: {
  cacheKey: string;
  path: string;
  token: string;
}): Promise<{ data: T | null; fromCache: boolean; error?: string }> {
  try {
    const response = await fetch(`${API_URL}${args.path}`, {
      headers: { Authorization: `Bearer ${args.token}` },
    });
    const payload = await safeJson(response);
    if (response.ok) {
      await writeCached(args.cacheKey, payload);
      return { data: payload as T, fromCache: false };
    }
    const cached = await readCached<T>(args.cacheKey);
    if (cached) return { data: cached, fromCache: true, error: payload?.detail || `HTTP ${response.status}` };
    return { data: null, fromCache: false, error: payload?.detail || `HTTP ${response.status}` };
  } catch (error: any) {
    const cached = await readCached<T>(args.cacheKey);
    if (cached) return { data: cached, fromCache: true, error: error?.message || 'Network error' };
    return { data: null, fromCache: false, error: error?.message || 'Network error' };
  }
}

export function useSyncMeta() {
  const [syncStatus, setSyncStatusState] = useState('idle');
  const [pendingCount, setPendingCount] = useState(0);
  const [lastSyncedAt, setLastSyncedAtState] = useState<string | null>(null);
  const [queuePreview, setQueuePreview] = useState<Array<{
    id: string;
    path: string;
    retryCount: number;
    nextRetryAt: number;
    lastError?: string;
  }>>([]);

  useEffect(() => {
    let mounted = true;
    const refresh = async () => {
      const [status, queue, lastSyncedRaw] = await Promise.all([
        AsyncStorage.getItem(SYNC_STATUS_KEY),
        readQueue(),
        AsyncStorage.getItem(LAST_SYNC_AT_KEY),
      ]);
      if (!mounted) return;
      setSyncStatusState(status || 'idle');
      setPendingCount(queue.length);
       setLastSyncedAtState(lastSyncedRaw);
      setQueuePreview(
        queue
          .sort((a, b) => a.nextRetryAt - b.nextRetryAt)
          .slice(0, 5)
          .map((q) => ({
            id: q.id,
            path: q.path,
            retryCount: q.retryCount,
            nextRetryAt: q.nextRetryAt,
            lastError: q.lastError,
          }))
      );
    };
    refresh();
    const id = setInterval(refresh, 5000);
    return () => {
      mounted = false;
      clearInterval(id);
    };
  }, []);

  return { syncStatus, pendingCount, lastSyncedAt, queuePreview };
}
