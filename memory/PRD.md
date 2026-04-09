# Powerloom Factory Workforce Tracking App - PRD

## Overview
Mobile-first workforce and production tracking system for powerloom factories with two roles: Admin and Employee.
**UPDATED:** Now includes weekly wage settlement and comprehensive loan management system.

## Core Features

### Authentication
- Simple JWT-based login with login_id and password
- No password reset or advanced features
- Default admin: admin/admin123

### Employee Features
1. **Attendance System**
   - Multiple check-in/out sessions per day
   - Each check-in must have corresponding check-out
   - Total working hours = sum of all sessions
   - Cannot check in without checking out previous session

2. **Production Entry**
   - Only see assigned looms
   - Enter number of sarees per loom
   - One submission per day
   - Allowed after at least one completed check-out session
   - **Weekly tracking**: Production automatically increments weekly counters

3. **Financial Status (NEW)**
   - View weekly sarees count
   - View weekly earnings
   - View remaining loan amount

### Admin Features
1. **Employee Management** - Create, list, delete employees
2. **Loom Management** - Create, list, update, delete looms with rates
3. **Assignment Management** - Assign/remove looms to employees (soft delete)
4. **Wage Settlement (NEW)**
   - View employee weekly production and wages
   - Settle wages with optional loan deduction
   - Weekly counters reset after settlement
5. **Loan Management (NEW)**
   - Give loans to employees
   - Manually reduce loans
   - Automatic loan deduction during wage settlement
6. **Reports**
   - Production reports (employee-wise, loom-wise)
   - Attendance sessions and total hours
   - Wage calculations

## Data Models

### Employee
- name, login_id, password (hashed), role (Admin/Employee)
- **NEW:** weekly_sarees_count, weekly_total_wage, total_loan_given, remaining_loan

### Loom
- loom_name, type, rate_per_saree

### Assignment
- employee_id, loom_id, assigned_at, removed_at (soft delete)

### AttendanceSession
- employee_id, date, check_in, check_out

### Production
- employee_id, loom_id, date, output, rate_at_time

### Wage (Legacy - kept for compatibility)
- employee_id, date, total_wage, bonus, final_pay

### WageSettlement (NEW)
- employee_id, total_sarees, total_wage, loan_deduction, net_payable, settled_at

### LoanTransaction (NEW)
- employee_id, type (given/reduced/deducted), amount, timestamp

## Business Logic

### Weekly Wage System (NEW)
- Production increments weekly counters automatically
- Wage formula: total_wage = sum(sarees × loom_rate)
- Admin settles wages with optional loan deduction
- Weekly counters reset to 0 after settlement
- Net payable = total_wage - loan_deduction

### Loan Management (NEW)
- Admin can give loans to employees
- Loans can be reduced manually or during wage settlement
- Cannot reduce more than remaining loan
- Cannot deduct more than total wage during settlement
- All transactions tracked in loan_transactions collection

### Validations
- Cannot check in without checking out
- Production requires at least one completed check-out
- Only one production submission per day
- Only assigned looms visible
- Positive integers for output
- Loan deduction cannot exceed remaining loan or total wage

## UI Design
- Blue/gray industrial theme
- Large buttons (min 48px touch targets)
- Minimal typing
- Clean, simple components
- Mobile-first responsive design

## Technical Stack
- Frontend: Expo React Native
- Backend: FastAPI
- Database: MongoDB
- Auth: JWT tokens with bcrypt

