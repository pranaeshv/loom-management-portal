import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  Alert,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import {
  buildDedupeKey,
  fetchWithOfflineCache,
  processSyncQueue,
  requestWithOfflineQueue,
  useSyncMeta,
} from '../lib/sync';

const API_URL = process.env.EXPO_PUBLIC_BACKEND_URL || '';

type User = {
  id: string;
  name: string;
  login_id: string;
  role: string;
};

export default function App() {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedRole, setSelectedRole] = useState<'Admin' | 'Employee' | null>(null);

  useEffect(() => {
    checkAuth();
  }, []);

  useEffect(() => {
    if (!isLoggedIn || !token) return;
    const run = async () => {
      await processSyncQueue();
    };
    run();
    const intervalId = setInterval(run, 15000);
    return () => clearInterval(intervalId);
  }, [isLoggedIn, token]);

  const checkAuth = async () => {
    try {
      const storedToken = await AsyncStorage.getItem('token');
      const storedUser = await AsyncStorage.getItem('user');
      
      if (storedToken && storedUser) {
        setToken(storedToken);
        setUser(JSON.parse(storedUser));
        setIsLoggedIn(true);
      }
    } catch (error) {
      console.error('Auth check error:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    await AsyncStorage.removeItem('token');
    await AsyncStorage.removeItem('user');
    setToken(null);
    setUser(null);
    setIsLoggedIn(false);
    setSelectedRole(null);
  };

  if (loading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#2563eb" />
      </View>
    );
  }

  if (!isLoggedIn) {
    // Show role selection first
    if (!selectedRole) {
      return <RoleSelectionScreen onSelectRole={setSelectedRole} />;
    }
    
    // Show login based on selected role
    return (
      <LoginScreen
        role={selectedRole}
        onLoginSuccess={(token, user) => {
          setToken(token);
          setUser(user);
          setIsLoggedIn(true);
        }}
        onBack={() => setSelectedRole(null)}
      />
    );
  }

  if (user?.role === 'Admin') {
    return <AdminDashboard user={user} token={token!} onLogout={handleLogout} />;
  }

  return <EmployeeHome user={user!} token={token!} onLogout={handleLogout} />;
}

// Role Selection Screen
function RoleSelectionScreen({ onSelectRole }: { onSelectRole: (role: 'Admin' | 'Employee') => void }) {
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.roleSelectionContainer}>
        <Text style={styles.title}>Powerloom Factory</Text>
        <Text style={styles.subtitle}>Workforce Tracking System</Text>
        
        <Text style={styles.roleSelectionTitle}>Select Your Role</Text>
        
        <TouchableOpacity
          style={[styles.roleSelectionButton, styles.adminRoleButton]}
          onPress={() => onSelectRole('Admin')}
        >
          <Text style={styles.roleSelectionButtonText}>ADMIN</Text>
          <Text style={styles.roleSelectionButtonSubtext}>Management & Reports</Text>
        </TouchableOpacity>
        
        <TouchableOpacity
          style={[styles.roleSelectionButton, styles.employeeRoleButton]}
          onPress={() => onSelectRole('Employee')}
        >
          <Text style={styles.roleSelectionButtonText}>EMPLOYEE</Text>
          <Text style={styles.roleSelectionButtonSubtext}>Attendance & Production</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

// Login Screen
function LoginScreen({
  role,
  onLoginSuccess,
  onBack
}: {
  role: 'Admin' | 'Employee';
  onLoginSuccess: (token: string, user: User) => void;
  onBack: () => void;
}) {
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    if (!loginId || !password) {
      Alert.alert('Error', 'Please enter login ID and password');
      return;
    }

    setLoading(true);

    try {
      const response = await fetch(`${API_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ login_id: loginId, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        Alert.alert('Login Failed', data.detail || 'Invalid credentials');
        return;
      }

      // Store token and user
      await AsyncStorage.setItem('token', data.token);
      await AsyncStorage.setItem('user', JSON.stringify(data.employee));

      onLoginSuccess(data.token, data.employee);
    } catch (error) {
      Alert.alert('Error', 'Network error. Please try again.');
      console.error('Login error:', error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flexOne}
      >
        <View style={styles.loginContainer}>
          <TouchableOpacity onPress={onBack} style={styles.backButtonTop}>
            <Text style={styles.backButtonTopText}>← Back</Text>
          </TouchableOpacity>
          
          <Text style={styles.title}>Powerloom Factory</Text>
          <Text style={styles.subtitle}>{role} Login</Text>

          <View style={styles.inputContainer}>
            <Text style={styles.label}>Login ID</Text>
            <TextInput
              style={styles.input}
              value={loginId}
              onChangeText={setLoginId}
              placeholder="Enter your login ID"
              autoCapitalize="none"
              editable={!loading}
            />
          </View>

          <View style={styles.inputContainer}>
            <Text style={styles.label}>Password</Text>
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              placeholder="Enter your password"
              secureTextEntry
              editable={!loading}
            />
          </View>

          <TouchableOpacity
            style={[styles.primaryButton, loading && styles.disabledButton]}
            onPress={handleLogin}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.primaryButtonText}>LOGIN AS {role.toUpperCase()}</Text>
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// Employee Home Screen
function EmployeeHome({ user, token, onLogout }: { user: User; token: string; onLogout: () => void }) {
  const [status, setStatus] = useState<any>(null);
  const [financial, setFinancial] = useState<any>(null);
  const [dailyHistory, setDailyHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [showProduction, setShowProduction] = useState(false);
  const { syncStatus, pendingCount } = useSyncMeta();

  useEffect(() => {
    fetchData();
  }, []);

  const refreshAttendanceStatus = async () => {
    try {
      const result = await fetchWithOfflineCache<any>({
        cacheKey: `cache:attendance-status:${user.id}`,
        path: '/api/attendance/status',
        token,
      });
      if (result.data) {
        setStatus(result.data);
      }
    } catch {
      // Keep current UI state if refresh fails.
    }
  };

  const fetchData = async () => {
    try {
      const [statusResult, financialResult, historyResult] = await Promise.all([
        fetchWithOfflineCache<any>({
          cacheKey: `cache:attendance-status:${user.id}`,
          path: '/api/attendance/status',
          token,
        }),
        fetchWithOfflineCache<any>({
          cacheKey: `cache:financial-status:${user.id}`,
          path: '/api/employee/financial-status',
          token,
        }),
        fetchWithOfflineCache<any>({
          cacheKey: `cache:production-history:${user.id}`,
          path: '/api/employee/production/history?limit=14',
          token,
        }),
      ]);

      if (statusResult.data) setStatus(statusResult.data);
      if (financialResult.data) setFinancial(financialResult.data);
      if (historyResult.data?.history) setDailyHistory(historyResult.data.history);

      if ((statusResult.error || financialResult.error) && (statusResult.fromCache || financialResult.fromCache)) {
        Alert.alert('Offline mode', 'Showing last synced data.');
      }
    } catch (error) {
      console.error('Data fetch error:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleCheckIn = async () => {
    setActionLoading(true);
    try {
      const requestKey = `in:${Date.now()}`;
      const result = await requestWithOfflineQueue({
        path: '/api/attendance/checkin',
        method: 'POST',
        token,
        dedupeKey: requestKey,
      });
      if (result.queued) {
        Alert.alert('Queued', 'Check-in saved offline. It will sync automatically when online.');
        setStatus((prev: any) => ({
          ...(prev || {}),
          is_checked_in: true,
        }));
      } else if (result.ok) {
        Alert.alert('Success', result.data?.message || 'Checked in successfully');
        setStatus((prev: any) => ({
          ...(prev || {}),
          is_checked_in: true,
        }));
        await refreshAttendanceStatus();
        fetchData();
      } else {
        Alert.alert('Error', result.data?.detail || 'Check-in failed');
      }
    } catch (error) {
      Alert.alert('Error', 'Network error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCheckOut = async () => {
    setActionLoading(true);
    try {
      const requestKey = `out:${Date.now()}`;
      const result = await requestWithOfflineQueue({
        path: '/api/attendance/checkout',
        method: 'POST',
        token,
        dedupeKey: requestKey,
      });
      if (result.queued) {
        Alert.alert('Queued', 'Check-out saved offline. It will sync automatically when online.');
        setStatus((prev: any) => ({
          ...(prev || {}),
          is_checked_in: false,
          can_submit_production: true,
        }));
      } else if (result.ok) {
        Alert.alert('Success', `${result.data?.message || 'Checked out successfully'}\nDuration: ${result.data?.duration_minutes ?? 0} minutes`);
        setStatus((prev: any) => ({
          ...(prev || {}),
          is_checked_in: false,
          can_submit_production: true,
        }));
        await refreshAttendanceStatus();
        fetchData();
      } else {
        Alert.alert('Error', result.data?.detail || 'Check-out failed');
      }
    } catch (error) {
      Alert.alert('Error', 'Network error');
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#2563eb" />
      </View>
    );
  }

  if (showProduction) {
    return (
      <ProductionScreen
        token={token}
        onBack={() => {
          setShowProduction(false);
          fetchData();
        }}
      />
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {pendingCount > 0 && (
          <View style={styles.syncBanner}>
            <Text style={styles.syncBannerText}>
              Sync {syncStatus} - {pendingCount} pending
            </Text>
          </View>
        )}
        <View style={styles.header}>
          <View>
            <Text style={styles.headerTitle}>Welcome, {user.name}</Text>
            <Text style={styles.headerSubtitle}>Employee Dashboard</Text>
          </View>
          <TouchableOpacity onPress={onLogout} style={styles.logoutButton}>
            <Text style={styles.logoutText}>Logout</Text>
          </TouchableOpacity>
        </View>

        {/* Current Status Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Current Status</Text>
          <View style={styles.statusBadge}>
            <View style={[styles.statusDot, { backgroundColor: status?.is_checked_in ? '#22c55e' : '#ef4444' }]} />
            <Text style={styles.statusText}>
              {status?.is_checked_in ? 'IN' : 'OUT'}
            </Text>
          </View>
          <Text style={styles.hoursText}>Today's Hours: {status?.total_hours || 0} hrs</Text>
        </View>

        {/* Action Buttons */}
        <View style={styles.buttonGroup}>
          <TouchableOpacity
            style={[
              styles.actionButton,
              styles.checkInButton,
              (actionLoading || status?.is_checked_in) && styles.disabledButton,
            ]}
            onPress={handleCheckIn}
            disabled={actionLoading || status?.is_checked_in}
          >
            <Text style={styles.actionButtonText}>IN</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.actionButton,
              styles.checkOutButton,
              (actionLoading || !status?.is_checked_in) && styles.disabledButton,
            ]}
            onPress={handleCheckOut}
            disabled={actionLoading || !status?.is_checked_in}
          >
            <Text style={styles.actionButtonText}>OUT</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.productionButton,
              !status?.can_submit_production && styles.disabledButton,
            ]}
            onPress={() => setShowProduction(true)}
            disabled={!status?.can_submit_production}
          >
            <Text style={styles.productionButtonText}>
              {status?.production_submitted ? 'UPDATE PRODUCTION' : 'SUBMIT PRODUCTION'}
            </Text>
            {!status?.can_submit_production && (
              <Text style={styles.productionHint}>Complete at least one check-out first</Text>
            )}
          </TouchableOpacity>
        </View>

        {/* Weekly Summary Card */}
        {financial && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Weekly Summary</Text>
            <View style={styles.statRow}>
              <Text style={styles.statLabel}>Sarees Produced:</Text>
              <Text style={styles.statValue}>{financial.weekly_sarees_count}</Text>
            </View>
            <View style={styles.statRow}>
              <Text style={styles.statLabel}>Weekly Earnings:</Text>
              <Text style={styles.statValueGreen}>₹{financial.weekly_total_wage}</Text>
            </View>
            <View style={styles.statRow}>
              <Text style={styles.statLabel}>Bonus Earned Today:</Text>
              <Text style={[styles.statValue, { 
                color: financial.bonus_earned_today > 0 ? '#22c55e' : '#64748b',
                fontWeight: 'bold'
              }]}>
                ₹{financial.bonus_earned_today || 0}
              </Text>
            </View>
          </View>
        )}

        {/* Daily Sarees History */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Daily Sarees (Day / Date)</Text>
          {dailyHistory.length === 0 ? (
            <Text style={styles.emptyText}>No production history yet.</Text>
          ) : (
            dailyHistory.map((item) => (
              <View key={item.date} style={styles.sessionItem}>
                <Text style={styles.sessionText}>
                  {item.day_name}, {item.date} - Sarees: {item.sarees} - Wage: Rs {item.wage}
                </Text>
              </View>
            ))
          )}
        </View>

        {/* Loan Card (Separate, Lower Priority) */}
        {financial && financial.remaining_loan > 0 && (
          <View style={styles.loanCard}>
            <Text style={styles.loanCardTitle}>Loan Information</Text>
            <View style={styles.statRow}>
              <Text style={styles.loanLabel}>Remaining Loan:</Text>
              <Text style={styles.loanValue}>₹{financial.remaining_loan}</Text>
            </View>
          </View>
        )}

        {/* Sessions */}
        {status?.sessions && status.sessions.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Today's Sessions</Text>
            {status.sessions.map((session: any, index: number) => (
              <View key={session.id} style={styles.sessionItem}>
                <Text style={styles.sessionText}>
                  Session {index + 1}: {new Date(session.check_in).toLocaleTimeString()}
                  {session.check_out ? ` - ${new Date(session.check_out).toLocaleTimeString()}` : ' (In Progress)'}
                </Text>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

// Production Entry Screen
function ProductionScreen({ token, onBack }: { token: string; onBack: () => void }) {
  const [looms, setLooms] = useState<any[]>([]);
  const [outputs, setOutputs] = useState<{ [key: string]: string }>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetchLooms();
  }, []);

  const fetchLooms = async () => {
    try {
      const result = await fetchWithOfflineCache<any>({
        cacheKey: 'cache:production-assigned-looms',
        path: '/api/production/assigned-looms',
        token,
      });
      if (result.data?.looms) {
        setLooms(result.data.looms);
      } else {
        setLooms([]);
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to fetch looms');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async () => {
    // Validate
    const productions = looms
      .map((loom) => ({
        loom_id: loom.id,
        output: parseInt(outputs[loom.id] || '0'),
      }))
      .filter((p) => p.output > 0);

    if (productions.length === 0) {
      Alert.alert('Error', 'Please enter at least one production output');
      return;
    }

    setSubmitting(true);

    try {
      const payload = { productions };
      const result = await requestWithOfflineQueue({
        path: '/api/production/submit',
        method: 'POST',
        token,
        body: payload,
        dedupeKey: `production:${new Date().toISOString().slice(0, 10)}:${JSON.stringify(payload)}`,
      });
      if (result.queued) {
        Alert.alert('Queued', 'Production saved offline and queued for automatic sync.', [{ text: 'OK', onPress: onBack }]);
      } else if (result.ok) {
        Alert.alert(
          'Success',
          `Production submitted successfully!\nTotal entries: ${result.data?.productions_count ?? productions.length}`,
          [{ text: 'OK', onPress: onBack }]
        );
      } else {
        Alert.alert('Error', result.data?.detail || 'Production submission failed');
      }
    } catch (error) {
      Alert.alert('Error', 'Network error');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#2563eb" />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flexOne}
      >
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Production Entry</Text>
            <TouchableOpacity onPress={onBack} style={styles.backButton}>
              <Text style={styles.backButtonText}>← Back</Text>
            </TouchableOpacity>
          </View>

          {looms.length === 0 ? (
            <View style={styles.card}>
              <Text style={styles.emptyText}>No looms assigned to you yet.</Text>
            </View>
          ) : (
            looms.map((loom) => (
              <View key={loom.id} style={styles.card}>
                <Text style={styles.loomName}>{loom.loom_name}</Text>
                <Text style={styles.loomType}>Type: {loom.type}</Text>
                <Text style={styles.loomRate}>Rate: ₹{loom.rate_per_saree}/saree</Text>

                <View style={styles.inputContainer}>
                  <Text style={styles.label}>Number of Sarees Produced</Text>
                  <TextInput
                    style={styles.input}
                    value={outputs[loom.id] || ''}
                    onChangeText={(text) => setOutputs({ ...outputs, [loom.id]: text })}
                    keyboardType="numeric"
                    placeholder="0"
                    editable={!submitting}
                  />
                </View>
              </View>
            ))
          )}

          {looms.length > 0 && (
            <TouchableOpacity
              style={[styles.primaryButton, submitting && styles.disabledButton]}
              onPress={handleSubmit}
              disabled={submitting}
            >
              {submitting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryButtonText}>SUBMIT PRODUCTION</Text>
              )}
            </TouchableOpacity>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// Admin Dashboard
function AdminDashboard({ user, token, onLogout }: { user: User; token: string; onLogout: () => void }) {
  const [activeTab, setActiveTab] = useState<'employees' | 'looms' | 'assignments' | 'wages' | 'analytics'>('employees');
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const { syncStatus, pendingCount, lastSyncedAt, queuePreview } = useSyncMeta();

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Admin Dashboard</Text>
          <Text style={styles.headerSubtitle}>Welcome, {user.name}</Text>
        </View>
        <TouchableOpacity onPress={onLogout} style={styles.logoutButton}>
          <Text style={styles.logoutText}>Logout</Text>
        </TouchableOpacity>
      </View>

      {pendingCount > 0 && (
        <View style={styles.syncBanner}>
          <View style={styles.syncBannerRow}>
            <Text style={styles.syncBannerText}>
              Sync {syncStatus} - {pendingCount} pending
            </Text>
            <TouchableOpacity onPress={() => setShowDiagnostics(!showDiagnostics)} style={styles.syncDiagnosticsButton}>
              <Text style={styles.syncDiagnosticsButtonText}>{showDiagnostics ? 'Hide Diagnostics' : 'Sync Diagnostics'}</Text>
            </TouchableOpacity>
          </View>
          {showDiagnostics && (
            <View style={styles.syncDiagnosticsPanel}>
              <Text style={styles.syncDiagnosticsMeta}>Last synced: {lastSyncedAt ? new Date(lastSyncedAt).toLocaleString() : 'Never'}</Text>
              {queuePreview.length === 0 ? (
                <Text style={styles.syncDiagnosticsItem}>No queued operations.</Text>
              ) : (
                queuePreview.map((item) => (
                  <View key={item.id} style={styles.syncDiagnosticsItemWrap}>
                    <Text style={styles.syncDiagnosticsItem}>{item.path}</Text>
                    <Text style={styles.syncDiagnosticsSubItem}>
                      retry #{item.retryCount} • next {new Date(item.nextRetryAt).toLocaleTimeString()}
                    </Text>
                    {item.lastError ? (
                      <Text style={styles.syncDiagnosticsError}>last error: {item.lastError}</Text>
                    ) : null}
                  </View>
                ))
              )}
            </View>
          )}
        </View>
      )}

      {/* Tab Navigation */}
      <View style={styles.tabBarWrap}>
        <ScrollView
          horizontal
          style={styles.tabContainer}
          contentContainerStyle={styles.tabScrollContent}
          showsHorizontalScrollIndicator={false}
        >
          <TouchableOpacity
            style={[styles.tab, activeTab === 'employees' && styles.activeTab]}
            onPress={() => setActiveTab('employees')}
          >
            <Text style={[styles.tabText, activeTab === 'employees' && styles.activeTabText]}>Employees</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, activeTab === 'looms' && styles.activeTab]}
            onPress={() => setActiveTab('looms')}
          >
            <Text style={[styles.tabText, activeTab === 'looms' && styles.activeTabText]}>Looms</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, activeTab === 'assignments' && styles.activeTab]}
            onPress={() => setActiveTab('assignments')}
          >
            <Text style={[styles.tabText, activeTab === 'assignments' && styles.activeTabText]}>Assign</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, activeTab === 'wages' && styles.activeTab]}
            onPress={() => setActiveTab('wages')}
          >
            <Text style={[styles.tabText, activeTab === 'wages' && styles.activeTabText]}>Wages</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, activeTab === 'analytics' && styles.activeTab]}
            onPress={() => setActiveTab('analytics')}
          >
            <Text style={[styles.tabText, activeTab === 'analytics' && styles.activeTabText]}>Analytics</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>

      {/* Tab Content */}
      <ScrollView
        style={styles.flexOne}
        contentContainerStyle={styles.adminContentContainer}
      >
        {activeTab === 'employees' && <EmployeesTab token={token} />}
        {activeTab === 'looms' && <LoomsTab token={token} />}
        {activeTab === 'assignments' && <AssignmentsTab token={token} />}
        {activeTab === 'wages' && <WagesTab token={token} />}
        {activeTab === 'analytics' && <AnalyticsTab token={token} />}
      </ScrollView>
    </SafeAreaView>
  );
}

// Admin Tabs
function EmployeesTab({ token }: { token: string }) {
  const [employees, setEmployees] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({ name: '', login_id: '', password: '', role: 'Employee' });

  useEffect(() => {
    fetchEmployees();
  }, []);

  const fetchEmployees = async () => {
    try {
      const result = await fetchWithOfflineCache<any>({
        cacheKey: 'cache:admin-employees',
        path: '/api/admin/employees',
        token,
      });
      setEmployees(result.data?.employees || []);
    } catch (error) {
      Alert.alert('Error', 'Failed to fetch employees');
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async () => {
    if (actionLoading) return;
    if (!formData.name || !formData.login_id || !formData.password) {
      Alert.alert('Error', 'All fields are required');
      return;
    }

    try {
      setActionLoading(true);
      const result = await requestWithOfflineQueue({
        path: '/api/admin/employees',
        method: 'POST',
        token,
        body: formData,
        dedupeKey: buildDedupeKey('/api/admin/employees', 'POST', formData),
        conflictPolicy: 'server-wins',
      });
      if (result.queued) {
        Alert.alert('Queued', 'Employee create request saved offline and will sync automatically.');
        setFormData({ name: '', login_id: '', password: '', role: 'Employee' });
        setShowForm(false);
      } else if (result.ok) {
        Alert.alert('Success', 'Employee created');
        setFormData({ name: '', login_id: '', password: '', role: 'Employee' });
        setShowForm(false);
        fetchEmployees();
      } else {
        Alert.alert('Error', result.data?.detail || 'Failed to create employee');
      }
    } catch (error) {
      Alert.alert('Error', 'Network error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    Alert.alert('Confirm Delete', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            setActionLoading(true);
            const result = await requestWithOfflineQueue({
              path: `/api/admin/employees/${id}`,
              method: 'DELETE',
              token,
              dedupeKey: `delete-employee:${id}`,
              conflictPolicy: 'server-wins',
            });
            if (result.queued) {
              Alert.alert('Queued', 'Delete request saved offline and will sync automatically.');
            } else if (!result.ok) {
              Alert.alert('Error', result.data?.detail || 'Failed to delete');
              return;
            }
            fetchEmployees();
          } catch (error) {
            Alert.alert('Error', 'Failed to delete');
          } finally {
            setActionLoading(false);
          }
        },
      },
    ]);
  };

  if (loading) {
    return <ActivityIndicator size="large" color="#2563eb" style={{ marginTop: 20 }} />;
  }

  return (
    <View>
      <TouchableOpacity style={[styles.addButton, actionLoading && styles.disabledButton]} disabled={actionLoading} onPress={() => setShowForm(!showForm)}>
        <Text style={styles.addButtonText}>{showForm ? '✕ Cancel' : '+ Add Employee'}</Text>
      </TouchableOpacity>

      {showForm && (
        <View style={[styles.card, styles.formCard]}>
          <Text style={styles.cardTitle}>New Employee</Text>
          <TextInput
            style={[styles.input, styles.formInput]}
            placeholder="Name"
            value={formData.name}
            onChangeText={(text) => setFormData({ ...formData, name: text })}
          />
          <TextInput
            style={[styles.input, styles.formInput]}
            placeholder="Login ID"
            value={formData.login_id}
            onChangeText={(text) => setFormData({ ...formData, login_id: text })}
            autoCapitalize="none"
          />
          <TextInput
            style={[styles.input, styles.formInput]}
            placeholder="Password"
            value={formData.password}
            onChangeText={(text) => setFormData({ ...formData, password: text })}
            secureTextEntry
          />
          <View style={styles.roleButtons}>
            <TouchableOpacity
              style={[styles.roleButton, formData.role === 'Employee' && styles.roleButtonActive]}
              onPress={() => setFormData({ ...formData, role: 'Employee' })}
            >
              <Text style={[styles.roleButtonText, formData.role === 'Employee' && styles.roleButtonTextActive]}>Employee</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.roleButton, formData.role === 'Admin' && styles.roleButtonActive]}
              onPress={() => setFormData({ ...formData, role: 'Admin' })}
            >
              <Text style={[styles.roleButtonText, formData.role === 'Admin' && styles.roleButtonTextActive]}>Admin</Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity style={[styles.primaryButton, actionLoading && styles.disabledButton]} disabled={actionLoading} onPress={handleCreate}>
            {actionLoading ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>CREATE</Text>}
          </TouchableOpacity>
        </View>
      )}

      {employees.map((emp) => (
        <View key={emp.id} style={styles.listItem}>
          <View style={styles.listItemContent}>
            <Text style={styles.listItemTitle}>{emp.name}</Text>
            <Text style={styles.listItemSubtitle}>ID: {emp.login_id} • {emp.role}</Text>
          </View>
          <TouchableOpacity disabled={actionLoading} onPress={() => handleDelete(emp.id)} style={[styles.deleteButton, actionLoading && styles.disabledButton]}>
            <Text style={styles.deleteButtonText}>Delete</Text>
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
}

function LoomsTab({ token }: { token: string }) {
  const [looms, setLooms] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({ loom_name: '', type: '', rate_per_saree: '' });

  useEffect(() => {
    fetchLooms();
  }, []);

  const fetchLooms = async () => {
    try {
      const result = await fetchWithOfflineCache<any>({
        cacheKey: 'cache:admin-looms',
        path: '/api/admin/looms',
        token,
      });
      setLooms(result.data?.looms || []);
    } catch (error) {
      Alert.alert('Error', 'Failed to fetch looms');
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async () => {
    if (actionLoading) return;
    if (!formData.loom_name || !formData.type || !formData.rate_per_saree) {
      Alert.alert('Error', 'All fields are required');
      return;
    }

    try {
      setActionLoading(true);
      const payload = {
        ...formData,
        rate_per_saree: parseFloat(formData.rate_per_saree),
      };
      const result = await requestWithOfflineQueue({
        path: '/api/admin/looms',
        method: 'POST',
        token,
        body: payload,
        dedupeKey: buildDedupeKey('/api/admin/looms', 'POST', payload),
        conflictPolicy: 'server-wins',
      });
      if (result.queued) {
        Alert.alert('Queued', 'Loom create request saved offline and will sync automatically.');
        setFormData({ loom_name: '', type: '', rate_per_saree: '' });
        setShowForm(false);
      } else if (result.ok) {
        Alert.alert('Success', 'Loom created');
        setFormData({ loom_name: '', type: '', rate_per_saree: '' });
        setShowForm(false);
        fetchLooms();
      } else {
        Alert.alert('Error', result.data?.detail || 'Failed to create loom');
      }
    } catch (error) {
      Alert.alert('Error', 'Network error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    Alert.alert('Confirm Delete', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            setActionLoading(true);
            const result = await requestWithOfflineQueue({
              path: `/api/admin/looms/${id}`,
              method: 'DELETE',
              token,
              dedupeKey: `delete-loom:${id}`,
              conflictPolicy: 'server-wins',
            });
            if (result.queued) {
              Alert.alert('Queued', 'Delete request saved offline and will sync automatically.');
            } else if (!result.ok) {
              Alert.alert('Error', result.data?.detail || 'Failed to delete');
              return;
            }
            fetchLooms();
          } catch (error) {
            Alert.alert('Error', 'Failed to delete');
          } finally {
            setActionLoading(false);
          }
        },
      },
    ]);
  };

  if (loading) {
    return <ActivityIndicator size="large" color="#2563eb" style={{ marginTop: 20 }} />;
  }

  return (
    <View>
      <TouchableOpacity style={[styles.addButton, actionLoading && styles.disabledButton]} disabled={actionLoading} onPress={() => setShowForm(!showForm)}>
        <Text style={styles.addButtonText}>{showForm ? '✕ Cancel' : '+ Add Loom'}</Text>
      </TouchableOpacity>

      {showForm && (
        <View style={[styles.card, styles.formCard]}>
          <Text style={styles.cardTitle}>New Loom</Text>
          <TextInput
            style={[styles.input, styles.formInput]}
            placeholder="Loom Name"
            value={formData.loom_name}
            onChangeText={(text) => setFormData({ ...formData, loom_name: text })}
          />
          <TextInput
            style={[styles.input, styles.formInput]}
            placeholder="Type"
            value={formData.type}
            onChangeText={(text) => setFormData({ ...formData, type: text })}
          />
          <TextInput
            style={[styles.input, styles.formInput]}
            placeholder="Rate per Saree (₹)"
            value={formData.rate_per_saree}
            onChangeText={(text) => setFormData({ ...formData, rate_per_saree: text })}
            keyboardType="numeric"
          />
          <TouchableOpacity style={[styles.primaryButton, actionLoading && styles.disabledButton]} disabled={actionLoading} onPress={handleCreate}>
            {actionLoading ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>CREATE</Text>}
          </TouchableOpacity>
        </View>
      )}

      {looms.map((loom) => (
        <View key={loom.id} style={styles.listItem}>
          <View style={styles.listItemContent}>
            <Text style={styles.listItemTitle}>{loom.loom_name}</Text>
            <Text style={styles.listItemSubtitle}>
              {loom.type} • ₹{loom.rate_per_saree}/saree
            </Text>
          </View>
          <TouchableOpacity disabled={actionLoading} onPress={() => handleDelete(loom.id)} style={[styles.deleteButton, actionLoading && styles.disabledButton]}>
            <Text style={styles.deleteButtonText}>Delete</Text>
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
}

function AssignmentsTab({ token }: { token: string }) {
  const [assignments, setAssignments] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [looms, setLooms] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState('');
  const [selectedLoom, setSelectedLoom] = useState('');

  const availableLooms = looms.filter(
    (loom) => !assignments.some((assignment) => assignment.loom_id === loom.id)
  );

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const [assignmentsResult, employeesResult, loomsResult] = await Promise.all([
        fetchWithOfflineCache<any>({ cacheKey: 'cache:admin-assignments', path: '/api/admin/assignments', token }),
        fetchWithOfflineCache<any>({ cacheKey: 'cache:admin-employees', path: '/api/admin/employees', token }),
        fetchWithOfflineCache<any>({ cacheKey: 'cache:admin-looms', path: '/api/admin/looms', token }),
      ]);
      setAssignments(assignmentsResult.data?.assignments || []);
      setEmployees((employeesResult.data?.employees || []).filter((e: any) => e.role === 'Employee'));
      setLooms(loomsResult.data?.looms || []);
    } catch (error) {
      Alert.alert('Error', 'Failed to fetch data');
    } finally {
      setLoading(false);
    }
  };

  const handleAssign = async () => {
    if (actionLoading) return;
    if (!selectedEmployee || !selectedLoom) {
      Alert.alert('Error', 'Please select both employee and loom');
      return;
    }

    try {
      setActionLoading(true);
      const payload = {
        employee_id: selectedEmployee,
        loom_id: selectedLoom,
      };
      const result = await requestWithOfflineQueue({
        path: '/api/admin/assignments',
        method: 'POST',
        token,
        body: payload,
        dedupeKey: buildDedupeKey('/api/admin/assignments', 'POST', payload),
        conflictPolicy: 'server-wins',
      });
      if (result.queued) {
        Alert.alert('Queued', 'Assignment request saved offline and will sync automatically.');
        setSelectedEmployee('');
        setSelectedLoom('');
        setShowForm(false);
      } else if (result.ok) {
        Alert.alert('Success', 'Loom assigned');
        setSelectedEmployee('');
        setSelectedLoom('');
        setShowForm(false);
        fetchData();
      } else {
        Alert.alert('Error', result.data?.detail || 'Failed to assign');
      }
    } catch (error) {
      Alert.alert('Error', 'Network error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleRemove = async (id: string) => {
    Alert.alert('Confirm Remove', 'Remove this assignment?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          const previousAssignments = assignments;
          setAssignments((prev) => prev.filter((a) => a.id !== id));
          try {
            setActionLoading(true);
            const result = await requestWithOfflineQueue({
              path: `/api/admin/assignments/${id}`,
              method: 'DELETE',
              token,
              dedupeKey: `delete-assignment:${id}`,
              conflictPolicy: 'server-wins',
            });
            if (result.queued) {
              Alert.alert('Queued', 'Remove request saved offline and will sync automatically.');
            } else if (!result.ok) {
              setAssignments(previousAssignments);
              Alert.alert('Error', result.data?.detail || 'Failed to remove');
              return;
            }
            fetchData();
          } catch (error) {
            setAssignments(previousAssignments);
            Alert.alert('Error', 'Failed to remove');
          } finally {
            setActionLoading(false);
          }
        },
      },
    ]);
  };

  if (loading) {
    return <ActivityIndicator size="large" color="#2563eb" style={{ marginTop: 20 }} />;
  }

  return (
    <View>
      <TouchableOpacity style={[styles.addButton, actionLoading && styles.disabledButton]} disabled={actionLoading} onPress={() => setShowForm(!showForm)}>
        <Text style={styles.addButtonText}>{showForm ? '✕ Cancel' : '+ Assign Loom'}</Text>
      </TouchableOpacity>

      {showForm && (
        <View style={[styles.card, styles.formCard]}>
          <Text style={styles.cardTitle}>Assign Loom to Employee</Text>
          
          <Text style={styles.label}>Select Employee</Text>
          <ScrollView horizontal style={styles.chipContainer}>
            {employees.map((emp) => (
              <TouchableOpacity
                key={emp.id}
                style={[styles.chip, selectedEmployee === emp.id && styles.chipActive]}
                onPress={() => setSelectedEmployee(emp.id)}
              >
                <Text style={styles.chipText}>{emp.name}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <Text style={styles.label}>Select Loom</Text>
          <ScrollView horizontal style={styles.chipContainer}>
            {availableLooms.map((loom) => (
              <TouchableOpacity
                key={loom.id}
                style={[styles.chip, selectedLoom === loom.id && styles.chipActive]}
                onPress={() => setSelectedLoom(loom.id)}
              >
                <Text style={styles.chipText}>{loom.loom_name}</Text>
              </TouchableOpacity>
            ))}
            {availableLooms.length === 0 && (
              <Text style={styles.emptyText}>All looms are currently assigned.</Text>
            )}
          </ScrollView>

          <TouchableOpacity style={[styles.primaryButton, actionLoading && styles.disabledButton]} disabled={actionLoading} onPress={handleAssign}>
            {actionLoading ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>ASSIGN</Text>}
          </TouchableOpacity>
        </View>
      )}

      {assignments.map((assignment) => (
        <View key={assignment.id} style={styles.listItem}>
          <View style={styles.listItemContent}>
            <Text style={styles.listItemTitle}>{assignment.employee_name}</Text>
            <Text style={styles.listItemSubtitle}>→ {assignment.loom_name}</Text>
          </View>
          <TouchableOpacity disabled={actionLoading} onPress={() => handleRemove(assignment.id)} style={[styles.deleteButton, actionLoading && styles.disabledButton]}>
            <Text style={styles.deleteButtonText}>Remove</Text>
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
}

function WagesTab({ token }: { token: string }) {
  const [employees, setEmployees] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedEmployee, setSelectedEmployee] = useState<any>(null);
  const [showSettleModal, setShowSettleModal] = useState(false);
  const [showLoanModal, setShowLoanModal] = useState(false);
  const [loanDeduction, setLoanDeduction] = useState('');
  const [loanAmount, setLoanAmount] = useState('');
  const [loanAction, setLoanAction] = useState<'give' | 'reduce'>('give');
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    fetchEmployees();
  }, []);

  const fetchEmployees = async () => {
    try {
      const result = await fetchWithOfflineCache<any>({
        cacheKey: 'cache:admin-employees-summary',
        path: '/api/admin/employees/summary',
        token,
      });
      setEmployees(result.data?.employees || []);
    } catch (error) {
      Alert.alert('Error', 'Failed to fetch employee data');
    } finally {
      setLoading(false);
    }
  };

  const handleSettleWages = async () => {
    if (!selectedEmployee) return;

    const deduction = parseFloat(loanDeduction || '0');
    if (deduction < 0) {
      Alert.alert('Error', 'Deduction cannot be negative');
      return;
    }

    if (deduction > selectedEmployee.remaining_loan) {
      Alert.alert('Error', `Deduction cannot exceed remaining loan (₹${selectedEmployee.remaining_loan})`);
      return;
    }

    if (deduction > selectedEmployee.weekly_wage) {
      Alert.alert('Error', `Deduction cannot exceed weekly wage (₹${selectedEmployee.weekly_wage})`);
      return;
    }

    setProcessing(true);

    try {
      const payload = {
        employee_id: selectedEmployee.id,
        loan_deduction: deduction,
      };
      const result = await requestWithOfflineQueue({
        path: '/api/admin/wages/settle',
        method: 'POST',
        token,
        body: payload,
        dedupeKey: buildDedupeKey('/api/admin/wages/settle', 'POST', payload),
        conflictPolicy: 'server-wins',
      });
      if (result.queued) {
        Alert.alert('Queued', 'Wage settlement queued offline and will sync automatically.');
        setShowSettleModal(false);
        setSelectedEmployee(null);
        setLoanDeduction('');
      } else if (result.ok) {
        Alert.alert(
          'Success',
          `Wages settled for ${selectedEmployee.name}\n\nTotal Sarees: ${result.data?.total_sarees}\nTotal Wage: ₹${result.data?.total_wage}\nLoan Deducted: ₹${result.data?.loan_deduction}\nNet Payable: ₹${result.data?.net_payable}\n\nRemaining Loan: ₹${result.data?.new_remaining_loan}`
        );
        setShowSettleModal(false);
        setSelectedEmployee(null);
        setLoanDeduction('');
        fetchEmployees();
      } else {
        Alert.alert('Error', result.data?.detail || 'Failed to settle wages');
      }
    } catch (error) {
      Alert.alert('Error', 'Network error');
    } finally {
      setProcessing(false);
    }
  };

  const handleLoanAction = async () => {
    if (!selectedEmployee) return;

    const amount = parseFloat(loanAmount || '0');
    if (amount <= 0) {
      Alert.alert('Error', 'Amount must be positive');
      return;
    }

    if (loanAction === 'reduce' && amount > selectedEmployee.remaining_loan) {
      Alert.alert('Error', `Cannot reduce more than remaining loan (₹${selectedEmployee.remaining_loan})`);
      return;
    }

    setProcessing(true);

    try {
      const endpoint = loanAction === 'give' ? 'give' : 'reduce';
      const payload = {
        employee_id: selectedEmployee.id,
        amount,
      };
      const result = await requestWithOfflineQueue({
        path: `/api/admin/loan/${endpoint}`,
        method: 'POST',
        token,
        body: payload,
        dedupeKey: buildDedupeKey(`/api/admin/loan/${endpoint}`, 'POST', payload),
        conflictPolicy: 'server-wins',
      });
      if (result.queued) {
        Alert.alert('Queued', `Loan ${loanAction === 'give' ? 'give' : 'reduce'} request queued offline and will sync automatically.`);
        setShowLoanModal(false);
        setSelectedEmployee(null);
        setLoanAmount('');
      } else if (result.ok) {
        Alert.alert(
          'Success',
          `Loan ${loanAction === 'give' ? 'given' : 'reduced'} successfully\nAmount: ₹${amount}`
        );
        setShowLoanModal(false);
        setSelectedEmployee(null);
        setLoanAmount('');
        fetchEmployees();
      } else {
        Alert.alert('Error', result.data?.detail || 'Loan action failed');
      }
    } catch (error) {
      Alert.alert('Error', 'Network error');
    } finally {
      setProcessing(false);
    }
  };

  if (loading) {
    return <ActivityIndicator size="large" color="#2563eb" style={{ marginTop: 20 }} />;
  }

  return (
    <View>
      <Text style={styles.sectionTitle}>Wage Settlement & Loan Management</Text>

      {employees.map((emp) => (
        <View key={emp.id} style={styles.wageCard}>
          <Text style={styles.employeeName}>{emp.name}</Text>
          <Text style={styles.employeeInfo}>Looms: {emp.looms_assigned}</Text>
          
          <View style={styles.wageStatsRow}>
            <View style={styles.wageStat}>
              <Text style={styles.wageStatLabel}>Weekly Sarees</Text>
              <Text style={styles.wageStatValue}>{emp.weekly_sarees}</Text>
            </View>
            <View style={styles.wageStat}>
              <Text style={styles.wageStatLabel}>Weekly Wage</Text>
              <Text style={styles.wageStatValueGreen}>₹{emp.weekly_wage}</Text>
            </View>
            <View style={styles.wageStat}>
              <Text style={styles.wageStatLabel}>Loan Remaining</Text>
              <Text style={styles.wageStatValueOrange}>₹{emp.remaining_loan}</Text>
            </View>
          </View>

          <View style={styles.actionButtonsRow}>
            <TouchableOpacity
              style={[styles.settleButton, emp.weekly_sarees === 0 && styles.disabledButton]}
              onPress={() => {
                setSelectedEmployee(emp);
                setShowSettleModal(true);
              }}
              disabled={emp.weekly_sarees === 0}
            >
              <Text style={styles.settleButtonText}>Settle Wages</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.loanGiveButton}
              onPress={() => {
                setSelectedEmployee(emp);
                setLoanAction('give');
                setShowLoanModal(true);
              }}
            >
              <Text style={styles.loanButtonText}>Give Loan</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.loanReduceButton, emp.remaining_loan === 0 && styles.disabledButton]}
              onPress={() => {
                setSelectedEmployee(emp);
                setLoanAction('reduce');
                setShowLoanModal(true);
              }}
              disabled={emp.remaining_loan === 0}
            >
              <Text style={styles.loanButtonText}>Reduce Loan</Text>
            </TouchableOpacity>
          </View>
        </View>
      ))}

      {/* Settle Wages Modal */}
      {showSettleModal && selectedEmployee && (
        <View style={styles.modalOverlay}>
          <View style={styles.modal}>
            <Text style={styles.modalTitle}>Settle Wages - {selectedEmployee.name}</Text>
            
            <View style={styles.modalInfo}>
              <Text style={styles.modalInfoText}>Total Sarees: {selectedEmployee.weekly_sarees}</Text>
              <Text style={styles.modalInfoText}>Total Wage: ₹{selectedEmployee.weekly_wage}</Text>
              <Text style={styles.modalInfoText}>Remaining Loan: ₹{selectedEmployee.remaining_loan}</Text>
            </View>

            <View style={styles.inputContainer}>
              <Text style={styles.label}>Loan Deduction Amount (Optional)</Text>
              <TextInput
                style={styles.input}
                value={loanDeduction}
                onChangeText={setLoanDeduction}
                keyboardType="numeric"
                placeholder="0"
                editable={!processing}
              />
              <Text style={styles.hint}>
                Net Payable: ₹{(selectedEmployee.weekly_wage - parseFloat(loanDeduction || '0')).toFixed(2)}
              </Text>
            </View>

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.modalButton, styles.cancelButton]}
                onPress={() => {
                  setShowSettleModal(false);
                  setSelectedEmployee(null);
                  setLoanDeduction('');
                }}
                disabled={processing}
              >
                <Text style={styles.modalButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, styles.confirmButton, processing && styles.disabledButton]}
                onPress={handleSettleWages}
                disabled={processing}
              >
                {processing ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.modalButtonText}>Settle</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}

      {/* Loan Action Modal */}
      {showLoanModal && selectedEmployee && (
        <View style={styles.modalOverlay}>
          <View style={styles.modal}>
            <Text style={styles.modalTitle}>
              {loanAction === 'give' ? 'Give Loan' : 'Reduce Loan'} - {selectedEmployee.name}
            </Text>
            
            <View style={styles.modalInfo}>
              <Text style={styles.modalInfoText}>Total Loan Given: ₹{selectedEmployee.total_loan_given}</Text>
              <Text style={styles.modalInfoText}>Remaining Loan: ₹{selectedEmployee.remaining_loan}</Text>
            </View>

            <View style={styles.inputContainer}>
              <Text style={styles.label}>Amount</Text>
              <TextInput
                style={styles.input}
                value={loanAmount}
                onChangeText={setLoanAmount}
                keyboardType="numeric"
                placeholder="Enter amount"
                editable={!processing}
              />
              {loanAction === 'give' && (
                <Text style={styles.hint}>
                  New total loan: ₹{(selectedEmployee.remaining_loan + parseFloat(loanAmount || '0')).toFixed(2)}
                </Text>
              )}
              {loanAction === 'reduce' && (
                <Text style={styles.hint}>
                  Remaining after reduction: ₹{(selectedEmployee.remaining_loan - parseFloat(loanAmount || '0')).toFixed(2)}
                </Text>
              )}
            </View>

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.modalButton, styles.cancelButton]}
                onPress={() => {
                  setShowLoanModal(false);
                  setSelectedEmployee(null);
                  setLoanAmount('');
                }}
                disabled={processing}
              >
                <Text style={styles.modalButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, styles.confirmButton, processing && styles.disabledButton]}
                onPress={handleLoanAction}
                disabled={processing}
              >
                {processing ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.modalButtonText}>{loanAction === 'give' ? 'Give' : 'Reduce'}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

// Analytics Tab
function AnalyticsTab({ token }: { token: string}) {
  const [analytics, setAnalytics] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    fetchAnalytics();
  }, []);

  const fetchAnalytics = async () => {
    try {
      const result = await fetchWithOfflineCache<any>({
        cacheKey: 'cache:admin-employees-summary',
        path: '/api/admin/employees/summary',
        token,
      });
      const data = result.data || { employees: [] };
      
      // Calculate overview metrics
      const totalEmployees = data.employees.length;
      const totalSarees = data.employees.reduce((sum: number, emp: any) => sum + emp.weekly_sarees, 0);
      const totalWages = data.employees.reduce((sum: number, emp: any) => sum + emp.weekly_wage, 0);
      const totalLoans = data.employees.reduce((sum: number, emp: any) => sum + emp.remaining_loan, 0);
      
      // Get top performers
      const sorted = [...data.employees].sort((a: any, b: any) => b.weekly_sarees - a.weekly_sarees);
      const topPerformers = sorted.slice(0, 3);
      
      setAnalytics({
        overview: { totalEmployees, totalSarees, totalWages, totalLoans },
        employees: data.employees,
        topPerformers
      });
    } catch (error) {
      Alert.alert('Error', 'Failed to fetch analytics');
    } finally {
      setLoading(false);
    }
  };

  const generatePDFReport = async () => {
    setExporting(true);
    
    try {
      // Create HTML content for PDF
      const htmlContent = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <style>
            body { font-family: Arial, sans-serif; padding: 20px; }
            h1 { color: #2563eb; border-bottom: 3px solid #2563eb; padding-bottom: 10px; }
            h2 { color: #475569; margin-top: 30px; }
            table { width: 100%; border-collapse: collapse; margin-top: 15px; }
            th { background: #2563eb; color: white; padding: 12px; text-align: left; }
            td { padding: 10px; border-bottom: 1px solid #e2e8f0; }
            .metric { background: #f8fafc; padding: 15px; margin: 10px 0; border-radius: 8px; }
            .metric-label { color: #64748b; font-size: 14px; }
            .metric-value { color: #1e293b; font-size: 24px; font-weight: bold; }
            .status-improving { color: #22c55e; font-weight: bold; }
            .status-stable { color: #f97316; font-weight: bold; }
            .status-declining { color: #ef4444; font-weight: bold; }
          </style>
        </head>
        <body>
          <h1>Powerloom Factory - Performance Report</h1>
          <p>Generated on: ${new Date().toLocaleDateString()}</p>
          
          <h2>Overview Metrics</h2>
          <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 15px;">
            <div class="metric">
              <div class="metric-label">Total Employees</div>
              <div class="metric-value">${analytics?.overview.totalEmployees || 0}</div>
            </div>
            <div class="metric">
              <div class="metric-label">Total Sarees (This Week)</div>
              <div class="metric-value">${analytics?.overview.totalSarees || 0}</div>
            </div>
            <div class="metric">
              <div class="metric-label">Total Wages (This Week)</div>
              <div class="metric-value">₹${analytics?.overview.totalWages?.toFixed(2) || 0}</div>
            </div>
            <div class="metric">
              <div class="metric-label">Total Loans Pending</div>
              <div class="metric-value">₹${analytics?.overview.totalLoans?.toFixed(2) || 0}</div>
            </div>
          </div>
          
          <h2>Employee Performance</h2>
          <table>
            <thead>
              <tr>
                <th>Employee</th>
                <th>Looms</th>
                <th>Weekly Sarees</th>
                <th>Weekly Wage</th>
                <th>Prev Week</th>
                <th>Growth</th>
                <th>Status</th>
                <th>Loan</th>
              </tr>
            </thead>
            <tbody>
              ${analytics?.employees.map((emp: any) => `
                <tr>
                  <td>${emp.name}</td>
                  <td>${emp.looms_assigned}</td>
                  <td>${emp.weekly_sarees}</td>
                  <td>₹${emp.weekly_wage.toFixed(2)}</td>
                  <td>${emp.previous_week_sarees}</td>
                  <td>${emp.growth >= 0 ? '+' : ''}${emp.growth}</td>
                  <td class="status-${emp.status.toLowerCase()}">${emp.status}</td>
                  <td>₹${emp.remaining_loan.toFixed(2)}</td>
                </tr>
              `).join('') || ''}
            </tbody>
          </table>
          
          <h2>Top Performers</h2>
          <table>
            <thead>
              <tr>
                <th>Rank</th>
                <th>Employee</th>
                <th>Weekly Sarees</th>
                <th>Weekly Wage</th>
              </tr>
            </thead>
            <tbody>
              ${analytics?.topPerformers.map((emp: any, index: number) => `
                <tr style="background: ${index === 0 ? '#fef3c7' : 'white'}">
                  <td>${index + 1}</td>
                  <td>${emp.name}</td>
                  <td>${emp.weekly_sarees}</td>
                  <td>₹${emp.weekly_wage.toFixed(2)}</td>
                </tr>
              `).join('') || ''}
            </tbody>
          </table>
        </body>
        </html>
      `;

      // For now, show alert (PDF generation would require expo-print package)
      Alert.alert(
        'PDF Report Ready',
        'Report generated successfully! In production, this would download as PDF.\n\nTo enable PDF download, install expo-print package.',
        [
          { text: 'OK' },
          {
            text: 'Copy HTML',
            onPress: () => console.log(htmlContent)
          }
        ]
      );
      
    } catch (error) {
      Alert.alert('Error', 'Failed to generate report');
    } finally {
      setExporting(false);
    }
  };

  if (loading) {
    return <ActivityIndicator size="large" color="#2563eb" style={{ marginTop: 20 }} />;
  }

  return (
    <View>
      <View style={styles.analyticsHeader}>
        <Text style={styles.sectionTitle}>Analytics Dashboard</Text>
        <TouchableOpacity
          style={styles.exportButton}
          onPress={generatePDFReport}
          disabled={exporting}
        >
          {exporting ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Text style={styles.exportButtonText}>📄 DOWNLOAD REPORT</Text>
          )}
        </TouchableOpacity>
      </View>

      {/* Overview Metrics */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Overview Metrics</Text>
        <View style={styles.metricsGrid}>
          <View style={styles.metricCard}>
            <Text style={styles.metricLabel}>Total Employees</Text>
            <Text style={styles.metricValue}>{analytics?.overview.totalEmployees}</Text>
          </View>
          <View style={styles.metricCard}>
            <Text style={styles.metricLabel}>Total Sarees (Week)</Text>
            <Text style={[styles.metricValue, { color: '#2563eb' }]}>{analytics?.overview.totalSarees}</Text>
          </View>
          <View style={styles.metricCard}>
            <Text style={styles.metricLabel}>Total Wages (Week)</Text>
            <Text style={[styles.metricValue, { color: '#22c55e' }]}>₹{analytics?.overview.totalWages.toFixed(2)}</Text>
          </View>
          <View style={styles.metricCard}>
            <Text style={styles.metricLabel}>Total Loans</Text>
            <Text style={[styles.metricValue, { color: '#f97316' }]}>₹{analytics?.overview.totalLoans.toFixed(2)}</Text>
          </View>
        </View>
      </View>

      {/* Top Performers */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>🏆 Top Performers</Text>
        {analytics?.topPerformers.map((emp: any, index: number) => (
          <View
            key={emp.id}
            style={[
              styles.topPerformerCard,
              index === 0 && styles.topPerformerFirst
            ]}
          >
            <View style={styles.topPerformerRank}>
              <Text style={styles.topPerformerRankText}>#{index + 1}</Text>
            </View>
            <View style={styles.topPerformerInfo}>
              <Text style={styles.topPerformerName}>{emp.name}</Text>
              <Text style={styles.topPerformerStats}>
                {emp.weekly_sarees} sarees • ₹{emp.weekly_wage.toFixed(2)}
              </Text>
            </View>
            {index === 0 && (
              <View style={styles.topPerformerBadge}>
                <Text style={styles.topPerformerBadgeText}>⭐ Best</Text>
              </View>
            )}
          </View>
        ))}
      </View>

      {/* Employee Performance */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Employee Performance</Text>
        {analytics?.employees.map((emp: any) => (
          <View key={emp.id} style={styles.analyticsEmployeeCard}>
            <View style={styles.analyticsEmployeeHeader}>
              <Text style={styles.analyticsEmployeeName}>{emp.name}</Text>
              <View style={[
                styles.statusBadgeSmall,
                emp.status === 'Improving' && styles.statusImproving,
                emp.status === 'Stable' && styles.statusStable,
                emp.status === 'Declining' && styles.statusDeclining
              ]}>
                <Text style={styles.statusBadgeText}>{emp.status}</Text>
              </View>
            </View>
            
            <Text style={styles.analyticsEmployeeLooms}>Looms: {emp.looms_assigned}</Text>
            
            <View style={styles.analyticsStatsRow}>
              <View style={styles.analyticsStat}>
                <Text style={styles.analyticsStatLabel}>This Week</Text>
                <Text style={styles.analyticsStatValue}>{emp.weekly_sarees}</Text>
              </View>
              <View style={styles.analyticsStat}>
                <Text style={styles.analyticsStatLabel}>Last Week</Text>
                <Text style={styles.analyticsStatValue}>{emp.previous_week_sarees}</Text>
              </View>
              <View style={styles.analyticsStat}>
                <Text style={styles.analyticsStatLabel}>Growth</Text>
                <Text style={[
                  styles.analyticsStatValue,
                  { color: emp.growth > 0 ? '#22c55e' : emp.growth < 0 ? '#ef4444' : '#64748b' }
                ]}>
                  {emp.growth >= 0 ? '+' : ''}{emp.growth}
                </Text>
              </View>
            </View>
            
            <View style={styles.analyticsStatsRow}>
              <View style={styles.analyticsStat}>
                <Text style={styles.analyticsStatLabel}>Wage</Text>
                <Text style={[styles.analyticsStatValue, { color: '#22c55e' }]}>₹{emp.weekly_wage.toFixed(2)}</Text>
              </View>
              <View style={styles.analyticsStat}>
                <Text style={styles.analyticsStatLabel}>Loan</Text>
                <Text style={[styles.analyticsStatValue, { color: '#f97316' }]}>₹{emp.remaining_loan.toFixed(2)}</Text>
              </View>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

function ReportsTab({ token }: { token: string }) {
  const [reportType, setReportType] = useState<'production' | 'attendance' | 'wages'>('production');
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchReport = async () => {
    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/admin/reports/${reportType}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await response.json();
      
      if (reportType === 'production') setData(result.productions);
      if (reportType === 'attendance') setData(result.attendance);
      if (reportType === 'wages') setData(result.wages);
    } catch (error) {
      Alert.alert('Error', 'Failed to fetch report');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReport();
  }, [reportType]);

  return (
    <View>
      <View style={styles.reportTypeButtons}>
        <TouchableOpacity
          style={[styles.reportTypeButton, reportType === 'production' && styles.reportTypeButtonActive]}
          onPress={() => setReportType('production')}
        >
          <Text style={styles.reportTypeButtonText}>Production</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.reportTypeButton, reportType === 'attendance' && styles.reportTypeButtonActive]}
          onPress={() => setReportType('attendance')}
        >
          <Text style={styles.reportTypeButtonText}>Attendance</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.reportTypeButton, reportType === 'wages' && styles.reportTypeButtonActive]}
          onPress={() => setReportType('wages')}
        >
          <Text style={styles.reportTypeButtonText}>Wages</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#2563eb" style={{ marginTop: 20 }} />
      ) : (
        <View>
          {reportType === 'production' && data.map((item, index) => (
            <View key={index} style={styles.reportCard}>
              <Text style={styles.reportTitle}>{item.employee_name} - {item.loom_name}</Text>
              <Text style={styles.reportText}>Date: {item.date}</Text>
              <Text style={styles.reportText}>Output: {item.output} sarees</Text>
              <Text style={styles.reportText}>Rate: ₹{item.rate_at_time}</Text>
              <Text style={styles.reportWage}>Wage: ₹{item.wage.toFixed(2)}</Text>
            </View>
          ))}

          {reportType === 'attendance' && data.map((item, index) => (
            <View key={index} style={styles.reportCard}>
              <Text style={styles.reportTitle}>{item.employee_name}</Text>
              <Text style={styles.reportText}>Date: {item.date}</Text>
              <Text style={styles.reportText}>Sessions: {item.sessions_count}</Text>
              <Text style={styles.reportWage}>Total Hours: {item.total_hours} hrs</Text>
            </View>
          ))}

          {reportType === 'wages' && data.map((item, index) => (
            <View key={index} style={styles.reportCard}>
              <Text style={styles.reportTitle}>{item.employee_name}</Text>
              <Text style={styles.reportText}>Date: {item.date}</Text>
              <Text style={styles.reportText}>Base Wage: ₹{(item.total_wage || 0).toFixed(2)}</Text>
              <Text style={styles.reportText}>Bonus: ₹{(item.bonus || 0).toFixed(2)}</Text>
              <Text style={styles.reportWage}>Final Pay: ₹{(item.final_pay || 0).toFixed(2)}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#eef2f7',
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f3f4f6',
  },
  flexOne: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  syncBanner: {
    backgroundColor: '#e0f2fe',
    borderWidth: 1,
    borderColor: '#7dd3fc',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    marginBottom: 10,
  },
  syncBannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  syncBannerText: {
    color: '#075985',
    fontSize: 13,
    fontWeight: '600',
  },
  syncDiagnosticsButton: {
    backgroundColor: '#0369a1',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  syncDiagnosticsButtonText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  syncDiagnosticsPanel: {
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#bae6fd',
    paddingTop: 8,
  },
  syncDiagnosticsMeta: {
    color: '#0c4a6e',
    fontSize: 12,
    marginBottom: 6,
  },
  syncDiagnosticsItemWrap: {
    marginBottom: 8,
  },
  syncDiagnosticsItem: {
    color: '#0f172a',
    fontSize: 12,
    fontWeight: '600',
  },
  syncDiagnosticsSubItem: {
    color: '#334155',
    fontSize: 12,
  },
  syncDiagnosticsError: {
    color: '#b91c1c',
    fontSize: 12,
  },
  loginContainer: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  title: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#1e293b',
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 18,
    color: '#64748b',
    textAlign: 'center',
    marginBottom: 48,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#dbe3ee',
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#0f172a',
  },
  headerSubtitle: {
    fontSize: 14,
    color: '#475569',
    marginTop: 2,
  },
  logoutButton: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    backgroundColor: '#ef4444',
    borderRadius: 10,
  },
  logoutText: {
    color: '#fff',
    fontWeight: '600',
    fontSize: 14,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#dbe3ee',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
    elevation: 1,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1e293b',
    marginBottom: 14,
  },
  formCard: {
    paddingTop: 16,
    paddingBottom: 14,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 8,
  },
  statusDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: 8,
  },
  statusText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1e293b',
  },
  hoursText: {
    fontSize: 14,
    color: '#64748b',
    marginTop: 4,
  },
  buttonGroup: {
    marginBottom: 16,
  },
  actionButton: {
    paddingVertical: 20,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 12,
    minHeight: 56,
  },
  checkInButton: {
    backgroundColor: '#22c55e',
  },
  checkOutButton: {
    backgroundColor: '#ef4444',
  },
  actionButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  productionButton: {
    backgroundColor: '#2563eb',
    paddingVertical: 20,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 16,
    minHeight: 56,
  },
  productionButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  productionHint: {
    color: '#fff',
    fontSize: 12,
    marginTop: 4,
    opacity: 0.8,
  },
  disabledButton: {
    opacity: 0.5,
  },
  sessionItem: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  sessionText: {
    fontSize: 14,
    color: '#475569',
  },
  inputContainer: {
    marginBottom: 16,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#475569',
    marginBottom: 8,
  },
  input: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#cfd9e6',
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: '#0f172a',
  },
  formInput: {
    marginBottom: 10,
  },
  primaryButton: {
    backgroundColor: '#2563eb',
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 8,
    minHeight: 52,
  },
  primaryButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  backButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#64748b',
    borderRadius: 8,
  },
  backButtonText: {
    color: '#fff',
    fontWeight: '600',
    fontSize: 14,
  },
  loomName: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1e293b',
    marginBottom: 4,
  },
  loomType: {
    fontSize: 14,
    color: '#64748b',
    marginBottom: 2,
  },
  loomRate: {
    fontSize: 14,
    color: '#22c55e',
    fontWeight: '600',
    marginBottom: 12,
  },
  emptyText: {
    fontSize: 16,
    color: '#64748b',
    textAlign: 'center',
    paddingVertical: 20,
  },
  tabBarWrap: {
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#dbe3ee',
  },
  tabContainer: {
    backgroundColor: '#fff',
    paddingHorizontal: 8,
    flexGrow: 0,
    minHeight: 58,
    maxHeight: 58,
  },
  tabScrollContent: {
    alignItems: 'center',
    flexGrow: 0,
  },
  tab: {
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderBottomWidth: 3,
    borderBottomColor: 'transparent',
    minWidth: 100,
  },
  activeTab: {
    borderBottomColor: '#2563eb',
  },
  tabText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#475569',
  },
  activeTabText: {
    color: '#2563eb',
  },
  tabContent: {
    padding: 16,
  },
  adminContentContainer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
  },
  addButton: {
    backgroundColor: '#2563eb',
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
    marginBottom: 12,
    minHeight: 52,
  },
  addButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  roleButtons: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 2,
    marginBottom: 14,
  },
  roleButton: {
    flex: 1,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: '#f8fafc',
  },
  roleButtonActive: {
    backgroundColor: '#2563eb',
    borderColor: '#2563eb',
  },
  roleButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#475569',
  },
  roleButtonTextActive: {
    color: '#fff',
  },
  listItem: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#dbe3ee',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  listItemContent: {
    flex: 1,
  },
  listItemTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1e293b',
    marginBottom: 4,
  },
  listItemSubtitle: {
    fontSize: 13,
    color: '#64748b',
  },
  deleteButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: '#ef4444',
    borderRadius: 6,
    marginLeft: 12,
    minHeight: 36,
    justifyContent: 'center',
  },
  deleteButtonText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '600',
  },
  chipContainer: {
    marginBottom: 16,
  },
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 20,
    marginRight: 8,
    backgroundColor: '#f8fafc',
  },
  chipActive: {
    backgroundColor: '#2563eb',
    borderColor: '#2563eb',
  },
  chipText: {
    fontSize: 14,
    color: '#475569',
  },
  reportTypeButtons: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  reportTypeButton: {
    flex: 1,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 8,
    alignItems: 'center',
    backgroundColor: '#f8fafc',
  },
  reportTypeButtonActive: {
    backgroundColor: '#2563eb',
    borderColor: '#2563eb',
  },
  reportTypeButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#475569',
  },
  reportCard: {
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 8,
    marginBottom: 12,
    borderLeftWidth: 4,
    borderLeftColor: '#2563eb',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  reportTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#1e293b',
    marginBottom: 8,
  },
  reportText: {
    fontSize: 14,
    color: '#64748b',
    marginBottom: 4,
  },
  reportWage: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#22c55e',
    marginTop: 4,
  },
  statRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  statLabel: {
    fontSize: 14,
    color: '#64748b',
  },
  statValue: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1e293b',
  },
  statValueGreen: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#22c55e',
  },
  statValueOrange: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#f97316',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1e293b',
    marginBottom: 16,
  },
  wageCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  employeeName: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1e293b',
    marginBottom: 4,
  },
  employeeInfo: {
    fontSize: 14,
    color: '#64748b',
    marginBottom: 12,
  },
  wageStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  wageStat: {
    flex: 1,
    alignItems: 'center',
  },
  wageStatLabel: {
    fontSize: 12,
    color: '#64748b',
    marginBottom: 4,
  },
  wageStatValue: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#1e293b',
  },
  wageStatValueGreen: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#22c55e',
  },
  wageStatValueOrange: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#f97316',
  },
  actionButtonsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  settleButton: {
    flex: 1,
    backgroundColor: '#2563eb',
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    minHeight: 44,
  },
  settleButtonText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '600',
  },
  loanGiveButton: {
    flex: 1,
    backgroundColor: '#22c55e',
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    minHeight: 44,
  },
  loanReduceButton: {
    flex: 1,
    backgroundColor: '#f97316',
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    minHeight: 44,
  },
  loanButtonText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '600',
  },
  modalOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    zIndex: 1000,
  },
  modal: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 20,
    width: '100%',
    maxWidth: 400,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1e293b',
    marginBottom: 16,
  },
  modalInfo: {
    backgroundColor: '#f8fafc',
    padding: 12,
    borderRadius: 8,
    marginBottom: 16,
  },
  modalInfoText: {
    fontSize: 14,
    color: '#475569',
    marginBottom: 4,
  },
  modalButtons: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
  },
  modalButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
    minHeight: 48,
  },
  cancelButton: {
    backgroundColor: '#94a3b8',
  },
  confirmButton: {
    backgroundColor: '#2563eb',
  },
  modalButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  hint: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 4,
  },
  loanCard: {
    backgroundColor: '#fff9e6',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    borderLeftWidth: 4,
    borderLeftColor: '#f97316',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  loanCardTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#92400e',
    marginBottom: 12,
  },
  loanLabel: {
    fontSize: 13,
    color: '#78350f',
  },
  loanValue: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#f97316',
  },
  roleSelectionContainer: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  roleSelectionTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: '#475569',
    textAlign: 'center',
    marginTop: 48,
    marginBottom: 32,
  },
  roleSelectionButton: {
    paddingVertical: 32,
    borderRadius: 16,
    alignItems: 'center',
    marginBottom: 20,
    minHeight: 120,
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 5,
  },
  adminRoleButton: {
    backgroundColor: '#2563eb',
  },
  employeeRoleButton: {
    backgroundColor: '#22c55e',
  },
  roleSelectionButtonText: {
    color: '#fff',
    fontSize: 28,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  roleSelectionButtonSubtext: {
    color: '#fff',
    fontSize: 14,
    opacity: 0.9,
  },
  backButtonTop: {
    position: 'absolute',
    top: 20,
    left: 20,
    zIndex: 10,
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: '#f1f5f9',
    borderRadius: 8,
  },
  backButtonTopText: {
    color: '#475569',
    fontSize: 14,
    fontWeight: '600',
  },
  analyticsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  exportButton: {
    backgroundColor: '#2563eb',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 8,
    minHeight: 44,
    justifyContent: 'center',
  },
  exportButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  metricCard: {
    flex: 1,
    minWidth: '45%',
    backgroundColor: '#f8fafc',
    padding: 16,
    borderRadius: 8,
    borderLeftWidth: 4,
    borderLeftColor: '#2563eb',
  },
  metricLabel: {
    fontSize: 12,
    color: '#64748b',
    marginBottom: 8,
  },
  metricValue: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#1e293b',
  },
  topPerformerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
    padding: 16,
    borderRadius: 8,
    marginBottom: 12,
  },
  topPerformerFirst: {
    backgroundColor: '#fef3c7',
    borderWidth: 2,
    borderColor: '#f59e0b',
  },
  topPerformerRank: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#2563eb',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  topPerformerRankText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  topPerformerInfo: {
    flex: 1,
  },
  topPerformerName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#1e293b',
    marginBottom: 4,
  },
  topPerformerStats: {
    fontSize: 13,
    color: '#64748b',
  },
  topPerformerBadge: {
    backgroundColor: '#f59e0b',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  topPerformerBadgeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  analyticsEmployeeCard: {
    backgroundColor: '#f8fafc',
    padding: 16,
    borderRadius: 8,
    marginBottom: 12,
  },
  analyticsEmployeeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  analyticsEmployeeName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#1e293b',
  },
  analyticsEmployeeLooms: {
    fontSize: 13,
    color: '#64748b',
    marginBottom: 12,
  },
  analyticsStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  analyticsStat: {
    flex: 1,
  },
  analyticsStatLabel: {
    fontSize: 11,
    color: '#64748b',
    marginBottom: 4,
  },
  analyticsStatValue: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1e293b',
  },
  statusBadgeSmall: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusImproving: {
    backgroundColor: '#dcfce7',
  },
  statusStable: {
    backgroundColor: '#fed7aa',
  },
  statusDeclining: {
    backgroundColor: '#fee2e2',
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#1e293b',
  },
});