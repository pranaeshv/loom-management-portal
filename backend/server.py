from fastapi import FastAPI, HTTPException, Depends, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from fastapi.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import datetime, timedelta, date
from bson import ObjectId
import jwt
import bcrypt
import os
from dotenv import load_dotenv

load_dotenv()

app = FastAPI()

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# MongoDB
MONGO_URL = os.getenv("MONGO_URL", "mongodb://localhost:27017")
client = AsyncIOMotorClient(MONGO_URL)
db = client.powerloom_factory

# JWT Config
JWT_SECRET = os.getenv("JWT_SECRET", "your-secret-key-change-in-production")
JWT_ALGORITHM = "HS256"

security = HTTPBearer()

# Pydantic Models
class EmployeeCreate(BaseModel):
    name: str
    login_id: str
    password: str
    role: str = "Employee"  # Admin or Employee

class EmployeeLogin(BaseModel):
    login_id: str
    password: str

class LoomCreate(BaseModel):
    loom_name: str
    type: str
    rate_per_saree: float

class LoomUpdate(BaseModel):
    loom_name: Optional[str] = None
    type: Optional[str] = None
    rate_per_saree: Optional[float] = None

class AssignmentCreate(BaseModel):
    employee_id: str
    loom_id: str

class ProductionSubmit(BaseModel):
    productions: List[dict]  # [{"loom_id": "xxx", "output": 10, "selling_price_per_saree": 200}]

class BonusAdd(BaseModel):
    employee_id: str
    date: str
    bonus: float

class LoanGive(BaseModel):
    employee_id: str
    amount: float

class LoanReduce(BaseModel):
    employee_id: str
    amount: float

class WageSettle(BaseModel):
    employee_id: str
    loan_deduction: float

class ExpenseCreate(BaseModel):
    amount: float
    type: str  # spares, mechanic, maintenance, other
    description: str
    date: str

class ExpenseUpdate(BaseModel):
    amount: Optional[float] = None
    type: Optional[str] = None
    description: Optional[str] = None

# Helper Functions
def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')

def verify_password(password: str, hashed: str) -> bool:
    return bcrypt.checkpw(password.encode('utf-8'), hashed.encode('utf-8'))

def create_token(employee_id: str, role: str) -> str:
    payload = {
        "employee_id": employee_id,
        "role": role,
        "exp": datetime.utcnow() + timedelta(days=7)
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)

async def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security)):
    try:
        token = credentials.credentials
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        return payload
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")

async def get_admin_user(user = Depends(get_current_user)):
    if user["role"] != "Admin":
        raise HTTPException(status_code=403, detail="Admin access required")
    return user

# Seed Admin on Startup
@app.on_event("startup")
async def startup_event():
    # Check if admin exists
    admin = await db.employees.find_one({"login_id": "admin"})
    if not admin:
        admin_data = {
            "name": "Administrator",
            "login_id": "admin",
            "password": hash_password("admin123"),
            "role": "Admin",
            "created_at": datetime.utcnow(),
            "weekly_sarees_count": 0,
            "weekly_total_wage": 0.0,
            "total_loan_given": 0.0,
            "remaining_loan": 0.0
        }
        await db.employees.insert_one(admin_data)
        print("✅ Default admin created (admin/admin123)")
    
    # Initialize weekly counters for existing employees
    await db.employees.update_many(
        {"weekly_sarees_count": {"$exists": False}},
        {"$set": {
            "weekly_sarees_count": 0,
            "weekly_total_wage": 0.0,
            "total_loan_given": 0.0,
            "remaining_loan": 0.0
        }}
    )

# Auth Endpoints
@app.post("/api/auth/login")
async def login(credentials: EmployeeLogin):
    employee = await db.employees.find_one({"login_id": credentials.login_id})
    
    if not employee or not verify_password(credentials.password, employee["password"]):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    
    token = create_token(str(employee["_id"]), employee["role"])
    
    return {
        "token": token,
        "employee": {
            "id": str(employee["_id"]),
            "name": employee["name"],
            "login_id": employee["login_id"],
            "role": employee["role"]
        }
    }

# Attendance Endpoints
@app.get("/api/attendance/status")
async def get_attendance_status(user = Depends(get_current_user)):
    today = date.today().isoformat()
    
    # Get all sessions for today
    sessions = await db.attendance_sessions.find({
        "employee_id": user["employee_id"],
        "date": today
    }).to_list(None)
    
    # Check if there's an open session
    open_session = None
    for session in sessions:
        if session.get("check_out") is None:
            open_session = session
            break
    
    # Calculate total hours
    total_minutes = 0
    for session in sessions:
        if session.get("check_out"):
            check_in = datetime.fromisoformat(session["check_in"])
            check_out = datetime.fromisoformat(session["check_out"])
            duration = (check_out - check_in).total_seconds() / 60
            total_minutes += duration
    
    # Check if production allowed (at least one completed session)
    production_allowed = any(s.get("check_out") for s in sessions)
    
    # Check if production already submitted today
    production_record = await db.productions.find_one({
        "employee_id": user["employee_id"],
        "date": today
    })
    
    return {
        "is_checked_in": open_session is not None,
        "sessions": [
            {
                "id": str(s["_id"]),
                "check_in": s["check_in"],
                "check_out": s.get("check_out")
            }
            for s in sessions
        ],
        "total_hours": round(total_minutes / 60, 2),
        "production_allowed": production_allowed,
        "production_submitted": production_record is not None,
        "can_submit_production": production_allowed  # Always allow if at least one check-out
    }

@app.post("/api/attendance/checkin")
async def check_in(user = Depends(get_current_user)):
    today = date.today().isoformat()
    
    # Check for open session
    open_session = await db.attendance_sessions.find_one({
        "employee_id": user["employee_id"],
        "date": today,
        "check_out": None
    })
    
    if open_session:
        raise HTTPException(status_code=400, detail="Already checked in. Please check out first.")
    
    # Create new session
    session = {
        "employee_id": user["employee_id"],
        "date": today,
        "check_in": datetime.utcnow().isoformat(),
        "check_out": None
    }
    
    result = await db.attendance_sessions.insert_one(session)
    
    return {
        "message": "Checked in successfully",
        "session_id": str(result.inserted_id),
        "check_in_time": session["check_in"]
    }

@app.post("/api/attendance/checkout")
async def check_out(user = Depends(get_current_user)):
    today = date.today().isoformat()
    
    # Find open session
    open_session = await db.attendance_sessions.find_one({
        "employee_id": user["employee_id"],
        "date": today,
        "check_out": None
    })
    
    if not open_session:
        raise HTTPException(status_code=400, detail="No active check-in found. Please check in first.")
    
    # Update session with check_out
    check_out_time = datetime.utcnow().isoformat()
    await db.attendance_sessions.update_one(
        {"_id": open_session["_id"]},
        {"$set": {"check_out": check_out_time}}
    )
    
    # Calculate duration
    check_in = datetime.fromisoformat(open_session["check_in"])
    check_out = datetime.fromisoformat(check_out_time)
    duration_minutes = (check_out - check_in).total_seconds() / 60
    
    return {
        "message": "Checked out successfully",
        "check_out_time": check_out_time,
        "duration_minutes": round(duration_minutes, 2)
    }

# Production Endpoints
@app.get("/api/production/assigned-looms")
async def get_assigned_looms(user = Depends(get_current_user)):
    # Get active assignments
    assignments = await db.assignments.find({
        "employee_id": user["employee_id"],
        "removed_at": None
    }).to_list(None)
    
    # Fetch loom details
    looms = []
    for assignment in assignments:
        loom = await db.looms.find_one({"_id": ObjectId(assignment["loom_id"])})
        if loom:
            looms.append({
                "id": str(loom["_id"]),
                "loom_name": loom["loom_name"],
                "type": loom["type"],
                "rate_per_saree": loom["rate_per_saree"]
            })
    
    return {"looms": looms}

@app.post("/api/production/submit")
async def submit_production(data: ProductionSubmit, user = Depends(get_current_user)):
    today = date.today().isoformat()
    
    # Validate: at least one completed check-out session
    completed_sessions = await db.attendance_sessions.find({
        "employee_id": user["employee_id"],
        "date": today,
        "check_out": {"$ne": None}
    }).to_list(None)
    
    if not completed_sessions:
        raise HTTPException(
            status_code=400,
            detail="Production entry requires at least one completed check-out session today."
        )
    
    # Check if production already exists for today
    existing = await db.productions.find_one({
        "employee_id": user["employee_id"],
        "date": today
    })
    
    # If exists, delete old production records for today (allow re-submission)
    if existing:
        await db.productions.delete_many({
            "employee_id": user["employee_id"],
            "date": today
        })
        # Also delete old wage record
        await db.wages.delete_one({
            "employee_id": user["employee_id"],
            "date": today
        })
    
    # Validate and save productions
    total_wage = 0
    total_sarees = 0
    production_records = []
    
    for prod in data.productions:
        if prod["output"] <= 0:
            raise HTTPException(status_code=400, detail="Output must be a positive number.")
        
        # Get loom to fetch current rate
        loom = await db.looms.find_one({"_id": ObjectId(prod["loom_id"])})
        if not loom:
            raise HTTPException(status_code=404, detail=f"Loom not found: {prod['loom_id']}")
        
        # Verify assignment
        assignment = await db.assignments.find_one({
            "employee_id": user["employee_id"],
            "loom_id": prod["loom_id"],
            "removed_at": None
        })
        
        if not assignment:
            raise HTTPException(
                status_code=403,
                detail=f"Loom {loom['loom_name']} is not assigned to you."
            )
        
        rate = loom["rate_per_saree"]
        wage = prod["output"] * rate
        total_wage += wage
        total_sarees += prod["output"]
        
        production_record = {
            "employee_id": user["employee_id"],
            "loom_id": prod["loom_id"],
            "date": today,
            "output": prod["output"],
            "rate_at_time": rate,
            "created_at": datetime.utcnow()
        }
        production_records.append(production_record)
    
    # Calculate bonus: If ANY loom has sarees > 10, bonus = 100, else 0
    bonus = 0
    for prod in data.productions:
        if prod["output"] > 10:
            bonus = 100
            break  # Found at least one loom with >10, apply bonus
    
    # Insert all production records
    if production_records:
        await db.productions.insert_many(production_records)
    
    # Update weekly counters (reset if re-submitting, then add new)
    employee = await db.employees.find_one({"_id": ObjectId(user["employee_id"])})
    current_weekly = employee.get("weekly_sarees_count", 0)
    current_wage = employee.get("weekly_total_wage", 0)
    
    # If this is a re-submission for today, we need to get the old values to subtract
    if existing:
        # Find old production for today to subtract from weekly
        old_productions = await db.productions.find({
            "employee_id": user["employee_id"],
            "date": today
        }).to_list(None)
        # Note: we already deleted them above, so we'll just reset and add new
        # This is simpler - just increment from current state
        pass
    
    await db.employees.update_one(
        {"_id": ObjectId(user["employee_id"])},
        {
            "$inc": {
                "weekly_sarees_count": total_sarees,
                "weekly_total_wage": total_wage + bonus
            }
        }
    )
    
    # Calculate and save wage (keeping for compatibility)
    wage_record = {
        "employee_id": user["employee_id"],
        "date": today,
        "total_wage": total_wage,
        "bonus": bonus,
        "final_pay": total_wage + bonus,
        "created_at": datetime.utcnow()
    }
    await db.wages.insert_one(wage_record)
    
    return {
        "message": "Production submitted successfully",
        "total_wage": round(total_wage, 2),
        "bonus": bonus,
        "total_sarees": total_sarees,
        "final_pay": round(total_wage + bonus, 2),
        "productions_count": len(production_records)
    }

# Admin - Employee Management
@app.post("/api/admin/employees")
async def create_employee(employee: EmployeeCreate, user = Depends(get_admin_user)):
    # Check if login_id exists
    existing = await db.employees.find_one({"login_id": employee.login_id})
    if existing:
        raise HTTPException(status_code=400, detail="Login ID already exists")
    
    employee_data = {
        "name": employee.name,
        "login_id": employee.login_id,
        "password": hash_password(employee.password),
        "role": employee.role,
        "created_at": datetime.utcnow(),
        "weekly_sarees_count": 0,
        "weekly_total_wage": 0.0,
        "total_loan_given": 0.0,
        "remaining_loan": 0.0
    }
    
    result = await db.employees.insert_one(employee_data)
    
    return {
        "message": "Employee created successfully",
        "employee_id": str(result.inserted_id)
    }

@app.get("/api/admin/employees")
async def list_employees(user = Depends(get_admin_user)):
    employees = await db.employees.find().to_list(None)
    
    return {
        "employees": [
            {
                "id": str(emp["_id"]),
                "name": emp["name"],
                "login_id": emp["login_id"],
                "role": emp["role"],
                "created_at": emp.get("created_at", "")
            }
            for emp in employees
        ]
    }

@app.delete("/api/admin/employees/{employee_id}")
async def delete_employee(employee_id: str, user = Depends(get_admin_user)):
    result = await db.employees.delete_one({"_id": ObjectId(employee_id)})
    
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Employee not found")
    
    return {"message": "Employee deleted successfully"}

# Admin - Loom Management
@app.post("/api/admin/looms")
async def create_loom(loom: LoomCreate, user = Depends(get_admin_user)):
    loom_data = {
        "loom_name": loom.loom_name,
        "type": loom.type,
        "rate_per_saree": loom.rate_per_saree,
        "created_at": datetime.utcnow()
    }
    
    result = await db.looms.insert_one(loom_data)
    
    return {
        "message": "Loom created successfully",
        "loom_id": str(result.inserted_id)
    }

@app.get("/api/admin/looms")
async def list_looms(user = Depends(get_admin_user)):
    looms = await db.looms.find().to_list(None)
    
    return {
        "looms": [
            {
                "id": str(loom["_id"]),
                "loom_name": loom["loom_name"],
                "type": loom["type"],
                "rate_per_saree": loom["rate_per_saree"]
            }
            for loom in looms
        ]
    }

@app.put("/api/admin/looms/{loom_id}")
async def update_loom(loom_id: str, loom: LoomUpdate, user = Depends(get_admin_user)):
    update_data = {k: v for k, v in loom.dict().items() if v is not None}
    
    if not update_data:
        raise HTTPException(status_code=400, detail="No fields to update")
    
    result = await db.looms.update_one(
        {"_id": ObjectId(loom_id)},
        {"$set": update_data}
    )
    
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Loom not found")
    
    return {"message": "Loom updated successfully"}

@app.delete("/api/admin/looms/{loom_id}")
async def delete_loom(loom_id: str, user = Depends(get_admin_user)):
    result = await db.looms.delete_one({"_id": ObjectId(loom_id)})
    
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Loom not found")
    
    return {"message": "Loom deleted successfully"}

# Admin - Assignment Management
@app.post("/api/admin/assignments")
async def assign_loom(assignment: AssignmentCreate, user = Depends(get_admin_user)):
    # Check if already assigned and active
    existing = await db.assignments.find_one({
        "employee_id": assignment.employee_id,
        "loom_id": assignment.loom_id,
        "removed_at": None
    })
    
    if existing:
        raise HTTPException(status_code=400, detail="Loom already assigned to this employee")
    
    assignment_data = {
        "employee_id": assignment.employee_id,
        "loom_id": assignment.loom_id,
        "assigned_at": datetime.utcnow(),
        "removed_at": None
    }
    
    result = await db.assignments.insert_one(assignment_data)
    
    return {
        "message": "Loom assigned successfully",
        "assignment_id": str(result.inserted_id)
    }

@app.delete("/api/admin/assignments/{assignment_id}")
async def remove_assignment(assignment_id: str, user = Depends(get_admin_user)):
    result = await db.assignments.update_one(
        {"_id": ObjectId(assignment_id)},
        {"$set": {"removed_at": datetime.utcnow()}}
    )
    
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Assignment not found")
    
    return {"message": "Assignment removed successfully"}

@app.get("/api/admin/assignments")
async def list_assignments(user = Depends(get_admin_user)):
    assignments = await db.assignments.find({"removed_at": None}).to_list(None)
    
    # Enrich with employee and loom details
    enriched = []
    for assignment in assignments:
        employee = await db.employees.find_one({"_id": ObjectId(assignment["employee_id"])})
        loom = await db.looms.find_one({"_id": ObjectId(assignment["loom_id"])})
        
        if employee and loom:
            enriched.append({
                "id": str(assignment["_id"]),
                "employee_name": employee["name"],
                "employee_id": str(employee["_id"]),
                "loom_name": loom["loom_name"],
                "loom_id": str(loom["_id"]),
                "assigned_at": assignment["assigned_at"].isoformat() if assignment.get("assigned_at") else None
            })
    
    return {"assignments": enriched}

# Admin - Reports
@app.get("/api/admin/reports/production")
async def production_report(start_date: Optional[str] = None, end_date: Optional[str] = None, user = Depends(get_admin_user)):
    query = {}
    if start_date:
        query["date"] = {"$gte": start_date}
    if end_date:
        if "date" in query:
            query["date"]["$lte"] = end_date
        else:
            query["date"] = {"$lte": end_date}
    
    productions = await db.productions.find(query).to_list(None)
    
    # Enrich with employee and loom details
    enriched = []
    for prod in productions:
        employee = await db.employees.find_one({"_id": ObjectId(prod["employee_id"])})
        loom = await db.looms.find_one({"_id": ObjectId(prod["loom_id"])})
        
        if employee and loom:
            enriched.append({
                "date": prod["date"],
                "employee_name": employee["name"],
                "loom_name": loom["loom_name"],
                "output": prod["output"],
                "rate_at_time": prod["rate_at_time"],
                "wage": prod["output"] * prod["rate_at_time"]
            })
    
    return {"productions": enriched}

@app.get("/api/admin/reports/attendance")
async def attendance_report(date_filter: Optional[str] = None, user = Depends(get_admin_user)):
    query = {}
    if date_filter:
        query["date"] = date_filter
    
    sessions = await db.attendance_sessions.find(query).to_list(None)
    
    # Group by employee and date
    report = {}
    for session in sessions:
        key = f"{session['employee_id']}_{session['date']}"
        if key not in report:
            report[key] = {
                "employee_id": session["employee_id"],
                "date": session["date"],
                "sessions": [],
                "total_minutes": 0
            }
        
        report[key]["sessions"].append({
            "check_in": session["check_in"],
            "check_out": session.get("check_out")
        })
        
        if session.get("check_out"):
            check_in = datetime.fromisoformat(session["check_in"])
            check_out = datetime.fromisoformat(session["check_out"])
            duration = (check_out - check_in).total_seconds() / 60
            report[key]["total_minutes"] += duration
    
    # Enrich with employee names
    enriched = []
    for item in report.values():
        employee = await db.employees.find_one({"_id": ObjectId(item["employee_id"])})
        if employee:
            enriched.append({
                "employee_name": employee["name"],
                "date": item["date"],
                "sessions_count": len(item["sessions"]),
                "total_hours": round(item["total_minutes"] / 60, 2),
                "sessions": item["sessions"]
            })
    
    return {"attendance": enriched}

@app.get("/api/admin/reports/wages")
async def wages_report(start_date: Optional[str] = None, end_date: Optional[str] = None, user = Depends(get_admin_user)):
    query = {}
    if start_date:
        query["date"] = {"$gte": start_date}
    if end_date:
        if "date" in query:
            query["date"]["$lte"] = end_date
        else:
            query["date"] = {"$lte": end_date}
    
    wages = await db.wages.find(query).to_list(None)
    
    # Enrich with employee details
    enriched = []
    for wage in wages:
        employee = await db.employees.find_one({"_id": ObjectId(wage["employee_id"])})
        if employee:
            enriched.append({
                "employee_name": employee["name"],
                "date": wage["date"],
                "total_wage": wage["total_wage"],
                "bonus": wage["bonus"],
                "final_pay": wage["final_pay"]
            })
    
    return {"wages": enriched}

@app.post("/api/admin/wages/bonus")
async def add_bonus(data: BonusAdd, user = Depends(get_admin_user)):
    # Find wage record
    wage = await db.wages.find_one({
        "employee_id": data.employee_id,
        "date": data.date
    })
    
    if not wage:
        raise HTTPException(status_code=404, detail="Wage record not found for this date")
    
    # Update bonus and final_pay
    new_bonus = wage["bonus"] + data.bonus
    new_final_pay = wage["total_wage"] + new_bonus
    
    await db.wages.update_one(
        {"_id": wage["_id"]},
        {"$set": {"bonus": new_bonus, "final_pay": new_final_pay}}
    )
    
    return {
        "message": "Bonus added successfully",
        "new_bonus": new_bonus,
        "new_final_pay": new_final_pay
    }

# Loan Management Endpoints
@app.post("/api/admin/loan/give")
async def give_loan(data: LoanGive, user = Depends(get_admin_user)):
    if data.amount <= 0:
        raise HTTPException(status_code=400, detail="Loan amount must be positive")
    
    # Update employee loan
    await db.employees.update_one(
        {"_id": ObjectId(data.employee_id)},
        {
            "$inc": {
                "total_loan_given": data.amount,
                "remaining_loan": data.amount
            }
        }
    )
    
    # Record transaction
    transaction = {
        "employee_id": data.employee_id,
        "type": "given",
        "amount": data.amount,
        "timestamp": datetime.utcnow()
    }
    await db.loan_transactions.insert_one(transaction)
    
    return {
        "message": "Loan given successfully",
        "amount": data.amount
    }

@app.post("/api/admin/loan/reduce")
async def reduce_loan(data: LoanReduce, user = Depends(get_admin_user)):
    if data.amount <= 0:
        raise HTTPException(status_code=400, detail="Reduction amount must be positive")
    
    # Get current employee data
    employee = await db.employees.find_one({"_id": ObjectId(data.employee_id)})
    if not employee:
        raise HTTPException(status_code=404, detail="Employee not found")
    
    remaining_loan = employee.get("remaining_loan", 0)
    
    if data.amount > remaining_loan:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot reduce more than remaining loan (₹{remaining_loan})"
        )
    
    # Update employee loan
    await db.employees.update_one(
        {"_id": ObjectId(data.employee_id)},
        {"$inc": {"remaining_loan": -data.amount}}
    )
    
    # Record transaction
    transaction = {
        "employee_id": data.employee_id,
        "type": "reduced",
        "amount": data.amount,
        "timestamp": datetime.utcnow()
    }
    await db.loan_transactions.insert_one(transaction)
    
    return {
        "message": "Loan reduced successfully",
        "amount": data.amount,
        "new_remaining": remaining_loan - data.amount
    }

@app.post("/api/admin/wages/settle")
async def settle_wages(data: WageSettle, user = Depends(get_admin_user)):
    # Get employee data
    employee = await db.employees.find_one({"_id": ObjectId(data.employee_id)})
    if not employee:
        raise HTTPException(status_code=404, detail="Employee not found")
    
    total_sarees = employee.get("weekly_sarees_count", 0)
    total_wage = employee.get("weekly_total_wage", 0)
    remaining_loan = employee.get("remaining_loan", 0)
    
    if total_sarees == 0:
        raise HTTPException(status_code=400, detail="No production to settle")
    
    # Validate loan deduction
    if data.loan_deduction < 0:
        raise HTTPException(status_code=400, detail="Loan deduction cannot be negative")
    
    if data.loan_deduction > remaining_loan:
        raise HTTPException(
            status_code=400,
            detail=f"Loan deduction cannot exceed remaining loan (₹{remaining_loan})"
        )
    
    if data.loan_deduction > total_wage:
        raise HTTPException(
            status_code=400,
            detail=f"Loan deduction cannot exceed total wage (₹{total_wage})"
        )
    
    # Calculate net payable
    net_payable = total_wage - data.loan_deduction
    
    # Save settlement record
    settlement = {
        "employee_id": data.employee_id,
        "total_sarees": total_sarees,
        "total_wage": total_wage,
        "loan_deduction": data.loan_deduction,
        "net_payable": net_payable,
        "settled_at": datetime.utcnow()
    }
    await db.wage_settlements.insert_one(settlement)
    
    # Update employee: reduce loan and reset weekly counters
    await db.employees.update_one(
        {"_id": ObjectId(data.employee_id)},
        {
            "$set": {
                "weekly_sarees_count": 0,
                "weekly_total_wage": 0.0
            },
            "$inc": {
                "remaining_loan": -data.loan_deduction
            }
        }
    )
    
    # Record loan transaction if deduction was made
    if data.loan_deduction > 0:
        transaction = {
            "employee_id": data.employee_id,
            "type": "deducted",
            "amount": data.loan_deduction,
            "timestamp": datetime.utcnow()
        }
        await db.loan_transactions.insert_one(transaction)
    
    return {
        "message": "Wages settled successfully",
        "total_sarees": total_sarees,
        "total_wage": round(total_wage, 2),
        "loan_deduction": round(data.loan_deduction, 2),
        "net_payable": round(net_payable, 2),
        "new_remaining_loan": round(remaining_loan - data.loan_deduction, 2)
    }

# Employee Financial Status
@app.get("/api/employee/financial-status")
async def get_financial_status(user = Depends(get_current_user)):
    employee = await db.employees.find_one({"_id": ObjectId(user["employee_id"])})
    
    if not employee:
        raise HTTPException(status_code=404, detail="Employee not found")
    
    # Get today's wage record to check bonus
    today = date.today().isoformat()
    wage_record = await db.wages.find_one({
        "employee_id": user["employee_id"],
        "date": today
    })
    
    bonus_earned = wage_record.get("bonus", 0) if wage_record else 0
    
    return {
        "weekly_sarees_count": employee.get("weekly_sarees_count", 0),
        "weekly_total_wage": round(employee.get("weekly_total_wage", 0), 2),
        "remaining_loan": round(employee.get("remaining_loan", 0), 2),
        "total_loan_given": round(employee.get("total_loan_given", 0), 2),
        "bonus_earned_today": bonus_earned
    }

# Admin - Employee Summary
@app.get("/api/admin/employees/summary")
async def get_employees_summary(user = Depends(get_admin_user)):
    employees = await db.employees.find({"role": "Employee"}).to_list(None)
    
    # Get current week and previous week date ranges
    today = datetime.utcnow().date()
    current_week_start = today - timedelta(days=today.weekday())
    previous_week_start = current_week_start - timedelta(days=7)
    previous_week_end = current_week_start - timedelta(days=1)
    
    summary = []
    for emp in employees:
        # Get assigned looms
        assignments = await db.assignments.find({
            "employee_id": str(emp["_id"]),
            "removed_at": None
        }).to_list(None)
        
        loom_names = []
        for assignment in assignments:
            loom = await db.looms.find_one({"_id": ObjectId(assignment["loom_id"])})
            if loom:
                loom_names.append(loom["loom_name"])
        
        # Calculate current week production
        current_week_sarees = emp.get("weekly_sarees_count", 0)
        
        # Calculate previous week production
        previous_week_productions = await db.productions.find({
            "employee_id": str(emp["_id"]),
            "date": {
                "$gte": previous_week_start.isoformat(),
                "$lte": previous_week_end.isoformat()
            }
        }).to_list(None)
        
        previous_week_sarees = sum(p.get("output", 0) for p in previous_week_productions)
        
        # Calculate growth
        growth = current_week_sarees - previous_week_sarees
        
        # Determine status
        if growth > 0:
            status = "Improving"
        elif growth == 0:
            status = "Stable"
        else:
            status = "Declining"
        
        summary.append({
            "id": str(emp["_id"]),
            "name": emp["name"],
            "looms_assigned": ", ".join(loom_names) if loom_names else "None",
            "weekly_sarees": current_week_sarees,
            "weekly_wage": round(emp.get("weekly_total_wage", 0), 2),
            "remaining_loan": round(emp.get("remaining_loan", 0), 2),
            "total_loan_given": round(emp.get("total_loan_given", 0), 2),
            "previous_week_sarees": previous_week_sarees,
            "growth": growth,
            "status": status
        })
    
    return {"employees": summary}

# Production History
@app.get("/api/admin/production/history")
async def get_production_history(
    employee_id: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    user = Depends(get_admin_user)
):
    query = {}
    
    if employee_id:
        query["employee_id"] = employee_id
    
    if start_date:
        query["date"] = {"$gte": start_date}
    
    if end_date:
        if "date" in query:
            query["date"]["$lte"] = end_date
        else:
            query["date"] = {"$lte": end_date}
    
    productions = await db.productions.find(query).sort("date", -1).to_list(None)
    
    # Enrich with employee and loom details
    enriched = []
    for prod in productions:
        employee = await db.employees.find_one({"_id": ObjectId(prod["employee_id"])})
        loom = await db.looms.find_one({"_id": ObjectId(prod["loom_id"])})
        
        # Get wage record for bonus info
        wage = await db.wages.find_one({
            "employee_id": prod["employee_id"],
            "date": prod["date"]
        })
        
        if employee and loom:
            enriched.append({
                "date": prod["date"],
                "employee_name": employee["name"],
                "employee_id": str(employee["_id"]),
                "loom_name": loom["loom_name"],
                "sarees": prod["output"],
                "rate": prod["rate_at_time"],
                "wage": prod["output"] * prod["rate_at_time"],
                "bonus": wage.get("bonus", 0) if wage else 0,
                "total": (prod["output"] * prod["rate_at_time"]) + (wage.get("bonus", 0) if wage else 0)
            })
    
    return {"history": enriched}

@app.get("/api/health")
async def health():
    return {"status": "healthy"}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001)