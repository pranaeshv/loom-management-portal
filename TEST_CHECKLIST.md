# Production Test Checklist

This checklist validates attendance, production, wages, loans, and offline sync safety for factory use.

## Preconditions

- Backend running on `http://localhost:8001`
- Frontend running on `http://localhost:8080`
- At least one admin and one employee account exist
- Employee has at least one assigned loom

## 1) Attendance Flow

- [ ] Employee can check in once.
- [ ] Second check in without check out is blocked.
- [ ] Employee can check out after check in.
- [ ] Check out without active check in is blocked.
- [ ] Multiple IN/OUT sessions in one day work correctly.

## 2) Saree Production Entry

- [ ] Production submission is blocked until at least one completed check-out session exists.
- [ ] Employee can submit positive output only.
- [ ] Duplicate loom entries in one payload are blocked.
- [ ] Second production submission on same day is blocked.

## 3) Wage Calculation

- [ ] Daily wage = sum(output × loom rate).
- [ ] Bonus applied when business rule threshold is met.
- [ ] Weekly employee counters update after production submit.
- [ ] Wage settlement resets weekly counters to zero.
- [ ] Net payable = weekly wage - loan deduction.

## 4) Loan Deduction / Loan Ledger

- [ ] Admin can give loan with positive amount.
- [ ] Admin can reduce loan with positive amount.
- [ ] Reduce loan cannot exceed remaining loan.
- [ ] Wage settlement deduction cannot exceed remaining loan.
- [ ] Wage settlement deduction cannot exceed total weekly wage.

## 5) Offline Write Queue + Replay

- [ ] Turn off network and submit check-in: UI shows queued message.
- [ ] Turn off network and submit production: UI shows queued message.
- [ ] Turn off network and perform admin create/delete action: UI shows queued message.
- [ ] Queue banner shows pending count while offline.
- [ ] Restore network: queued operations replay automatically.
- [ ] Queue count returns to zero after successful replay.

## 6) Idempotency / Duplicate Protection

- [ ] Re-submit same write request with same idempotency key does not duplicate data.
- [ ] Retry after timeout does not create duplicate loan/wage/production rows.
- [ ] Server handles duplicate key race safely.

## 7) Error & UX Safety

- [ ] Buttons are disabled during in-flight actions.
- [ ] No double-submit from repeated taps.
- [ ] User sees clear error message on failed request.
- [ ] User sees offline cache fallback when server unreachable.

## 8) Final Release Gate

- [ ] Run backend syntax check: `python -m py_compile backend/server.py`
- [ ] Run frontend web export: `npm run build:web` in `frontend`
- [ ] Start containers: `docker compose up --build -d`
- [ ] Verify health:
  - [ ] Frontend `http://localhost:8080`
  - [ ] Backend `http://localhost:8001/api/health`
