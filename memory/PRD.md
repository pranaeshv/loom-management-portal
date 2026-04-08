# Powerloom Factory Workforce Tracking App - PRD

## Overview
Mobile-first workforce and production tracking system for powerloom factories with two roles: Admin and Employee.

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
   - Don't need to wait for final check-out

### Admin Features
1. **Employee Management** - Create, list, delete employees
2. **Loom Management** - Create, list, update, delete looms with rates
3. **Assignment Management** - Assign/remove looms to employees (soft delete)
4. **Reports**
   - Production reports (employee-wise, loom-wise)
   - Attendance sessions and total hours
   - Wage calculations
   - Add bonus to employees

## Data Models

### Employee
- name, login_id, password (hashed), role (Admin/Employee)

### Loom
- loom_name, type, rate_per_saree

### Assignment
- employee_id, loom_id, assigned_at, removed_at (soft delete)

### AttendanceSession
- employee_id, date, check_in, check_out

### Production
- employee_id, loom_id, date, output, rate_at_time

### Wage
- employee_id, date, total_wage, bonus, final_pay

## Business Logic

### Wage Calculation
- total_wage = sum(output × rate_at_time)
- final_pay = total_wage + bonus
- Calculated automatically after production submission

### Validations
- Cannot check in without checking out
- Production requires at least one completed check-out
- Only one production submission per day
- Only assigned looms visible
- Positive integers for output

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
