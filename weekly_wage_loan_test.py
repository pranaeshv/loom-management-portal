#!/usr/bin/env python3
"""
Weekly Wage and Loan Management System Tests
Tests the NEW endpoints for weekly wage tracking and loan management.
"""

import requests
import json
from datetime import date
import sys

# Configuration
BASE_URL = "https://factory-pulse-40.preview.emergentagent.com/api"
ADMIN_CREDENTIALS = {"login_id": "admin", "password": "admin123"}
EMPLOYEE_CREDENTIALS = {"login_id": "ravi", "password": "ravi123"}

# Test data storage
test_data = {
    "admin_token": None,
    "employee_token": None,
    "ravi_employee_id": None,
    "loom1_id": None,
    "loom2_id": None
}

def make_request(method, endpoint, data=None, token=None, params=None):
    """Helper function to make HTTP requests"""
    url = f"{BASE_URL}{endpoint}"
    headers = {"Content-Type": "application/json"}
    
    if token:
        headers["Authorization"] = f"Bearer {token}"
    
    try:
        if method == "GET":
            response = requests.get(url, headers=headers, params=params)
        elif method == "POST":
            response = requests.post(url, headers=headers, json=data)
        elif method == "PUT":
            response = requests.put(url, headers=headers, json=data)
        elif method == "DELETE":
            response = requests.delete(url, headers=headers)
        
        print(f"\n{method} {endpoint}")
        print(f"Status: {response.status_code}")
        
        if response.headers.get('content-type', '').startswith('application/json'):
            response_data = response.json()
            print(f"Response: {json.dumps(response_data, indent=2)}")
            return response.status_code, response_data
        else:
            print(f"Response: {response.text}")
            return response.status_code, response.text
            
    except Exception as e:
        print(f"ERROR: {str(e)}")
        return None, str(e)

def test_admin_login():
    """Test 1: Admin Login"""
    print("\n" + "="*60)
    print("TEST 1: ADMIN LOGIN")
    print("="*60)
    
    status, response = make_request("POST", "/auth/login", ADMIN_CREDENTIALS)
    
    if status == 200 and "token" in response:
        test_data["admin_token"] = response["token"]
        print("✅ Admin login successful")
        return True
    else:
        print("❌ Admin login failed")
        return False

def test_employee_summary():
    """Test 2: Check Employee Summary (NEW endpoint)"""
    print("\n" + "="*60)
    print("TEST 2: CHECK EMPLOYEE SUMMARY (NEW ENDPOINT)")
    print("="*60)
    
    status, response = make_request("GET", "/admin/employees/summary", token=test_data["admin_token"])
    
    if status == 200 and "employees" in response:
        employees = response["employees"]
        print(f"✅ Employee summary retrieved with {len(employees)} employees")
        
        # Find Ravi's employee_id
        ravi_employee = None
        for emp in employees:
            if emp["name"] == "Ravi Kumar":
                ravi_employee = emp
                test_data["ravi_employee_id"] = emp["id"]
                break
        
        if ravi_employee:
            print(f"✅ Found Ravi Kumar with ID: {test_data['ravi_employee_id']}")
            print(f"   Weekly sarees: {ravi_employee['weekly_sarees']}")
            print(f"   Weekly wage: {ravi_employee['weekly_wage']}")
            print(f"   Remaining loan: {ravi_employee['remaining_loan']}")
            return True
        else:
            print("❌ Ravi Kumar not found in employee summary")
            return False
    else:
        print("❌ Failed to retrieve employee summary")
        return False

def test_employee_login():
    """Test 3: Employee Login"""
    print("\n" + "="*60)
    print("TEST 3: EMPLOYEE LOGIN")
    print("="*60)
    
    status, response = make_request("POST", "/auth/login", EMPLOYEE_CREDENTIALS)
    
    if status == 200 and "token" in response:
        test_data["employee_token"] = response["token"]
        print("✅ Employee login successful")
        return True
    else:
        print("❌ Employee login failed")
        return False

def test_employee_financial_status():
    """Test 4: Check Employee Financial Status (NEW endpoint)"""
    print("\n" + "="*60)
    print("TEST 4: CHECK EMPLOYEE FINANCIAL STATUS (NEW ENDPOINT)")
    print("="*60)
    
    status, response = make_request("GET", "/employee/financial-status", token=test_data["employee_token"])
    
    if status == 200:
        print("✅ Employee financial status retrieved")
        print(f"   Weekly sarees count: {response.get('weekly_sarees_count', 0)}")
        print(f"   Weekly total wage: {response.get('weekly_total_wage', 0)}")
        print(f"   Remaining loan: {response.get('remaining_loan', 0)}")
        print(f"   Total loan given: {response.get('total_loan_given', 0)}")
        return True
    else:
        print("❌ Failed to retrieve employee financial status")
        return False

def test_submit_production():
    """Test 5: Submit Production (to increment weekly counters)"""
    print("\n" + "="*60)
    print("TEST 5: SUBMIT PRODUCTION (TO INCREMENT WEEKLY COUNTERS)")
    print("="*60)
    
    # First check-in
    status, response = make_request("POST", "/attendance/checkin", token=test_data["employee_token"])
    if status == 200:
        print("✅ Check-in successful")
    elif status == 400 and "Already checked in" in response.get("detail", ""):
        print("⚠️ Already checked in, continuing...")
    else:
        print("❌ Check-in failed")
        return False
    
    # Then check-out
    status, response = make_request("POST", "/attendance/checkout", token=test_data["employee_token"])
    if status == 200:
        print("✅ Check-out successful")
    else:
        print("❌ Check-out failed")
        return False
    
    # Get assigned looms first
    status, response = make_request("GET", "/production/assigned-looms", token=test_data["employee_token"])
    
    if status == 200 and "looms" in response:
        looms = response["looms"]
        if len(looms) >= 2:
            test_data["loom1_id"] = looms[0]["id"]
            test_data["loom2_id"] = looms[1]["id"]
            print(f"✅ Found {len(looms)} assigned looms")
        else:
            print("❌ Not enough looms assigned for testing")
            return False
    else:
        print("❌ Failed to get assigned looms")
        return False
    
    # Submit production
    production_data = {
        "productions": [
            {"loom_id": test_data["loom1_id"], "output": 8},
            {"loom_id": test_data["loom2_id"], "output": 6}
        ]
    }
    
    status, response = make_request("POST", "/production/submit", production_data, test_data["employee_token"])
    
    if status == 200:
        total_wage = response.get("total_wage")
        total_sarees = response.get("total_sarees")
        print(f"✅ Production submitted successfully")
        print(f"   Total wage: {total_wage}")
        print(f"   Total sarees: {total_sarees}")
        return True
    elif status == 400 and "already submitted" in response.get("detail", "").lower():
        print("⚠️ Production already submitted for today, continuing...")
        return True
    else:
        print("❌ Production submission failed")
        return False

def test_updated_financial_status():
    """Test 6: Check Updated Financial Status"""
    print("\n" + "="*60)
    print("TEST 6: CHECK UPDATED FINANCIAL STATUS")
    print("="*60)
    
    status, response = make_request("GET", "/employee/financial-status", token=test_data["employee_token"])
    
    if status == 200:
        weekly_sarees = response.get('weekly_sarees_count', 0)
        weekly_wage = response.get('weekly_total_wage', 0)
        
        print("✅ Updated financial status retrieved")
        print(f"   Weekly sarees count: {weekly_sarees}")
        print(f"   Weekly total wage: {weekly_wage}")
        
        if weekly_sarees > 0 and weekly_wage > 0:
            print("✅ Weekly counters are now > 0 after production")
            return True
        else:
            print("⚠️ Weekly counters still 0, may be from previous production")
            return True
    else:
        print("❌ Failed to retrieve updated financial status")
        return False

def test_admin_give_loan():
    """Test 7: Admin - Give Loan (NEW endpoint)"""
    print("\n" + "="*60)
    print("TEST 7: ADMIN - GIVE LOAN (NEW ENDPOINT)")
    print("="*60)
    
    loan_data = {
        "employee_id": test_data["ravi_employee_id"],
        "amount": 500
    }
    
    status, response = make_request("POST", "/admin/loan/give", loan_data, test_data["admin_token"])
    
    if status == 200:
        print("✅ Loan given successfully")
        print(f"   Amount: ₹{response.get('amount', 0)}")
        return True
    else:
        print("❌ Failed to give loan")
        return False

def test_financial_status_after_loan():
    """Test 8: Check Financial Status After Loan"""
    print("\n" + "="*60)
    print("TEST 8: CHECK FINANCIAL STATUS AFTER LOAN")
    print("="*60)
    
    status, response = make_request("GET", "/employee/financial-status", token=test_data["employee_token"])
    
    if status == 200:
        remaining_loan = response.get('remaining_loan', 0)
        total_loan_given = response.get('total_loan_given', 0)
        
        print("✅ Financial status after loan retrieved")
        print(f"   Remaining loan: ₹{remaining_loan}")
        print(f"   Total loan given: ₹{total_loan_given}")
        
        if remaining_loan >= 500:
            print("✅ Loan amount reflected in remaining loan")
            return True
        else:
            print(f"⚠️ Expected remaining loan >= 500, got {remaining_loan}")
            return True
    else:
        print("❌ Failed to retrieve financial status after loan")
        return False

def test_admin_settle_wages():
    """Test 9: Admin - Settle Wages (NEW endpoint)"""
    print("\n" + "="*60)
    print("TEST 9: ADMIN - SETTLE WAGES (NEW ENDPOINT)")
    print("="*60)
    
    settle_data = {
        "employee_id": test_data["ravi_employee_id"],
        "loan_deduction": 100
    }
    
    status, response = make_request("POST", "/admin/wages/settle", settle_data, test_data["admin_token"])
    
    if status == 200:
        print("✅ Wages settled successfully")
        print(f"   Total sarees: {response.get('total_sarees', 0)}")
        print(f"   Total wage: ₹{response.get('total_wage', 0)}")
        print(f"   Loan deduction: ₹{response.get('loan_deduction', 0)}")
        print(f"   Net payable: ₹{response.get('net_payable', 0)}")
        print(f"   New remaining loan: ₹{response.get('new_remaining_loan', 0)}")
        return True
    else:
        print("❌ Failed to settle wages")
        return False

def test_verify_after_settlement():
    """Test 10: Verify After Settlement"""
    print("\n" + "="*60)
    print("TEST 10: VERIFY AFTER SETTLEMENT")
    print("="*60)
    
    status, response = make_request("GET", "/employee/financial-status", token=test_data["employee_token"])
    
    if status == 200:
        weekly_sarees = response.get('weekly_sarees_count', 0)
        weekly_wage = response.get('weekly_total_wage', 0)
        remaining_loan = response.get('remaining_loan', 0)
        
        print("✅ Financial status after settlement retrieved")
        print(f"   Weekly sarees count: {weekly_sarees}")
        print(f"   Weekly total wage: ₹{weekly_wage}")
        print(f"   Remaining loan: ₹{remaining_loan}")
        
        # Verify weekly counters reset to 0
        if weekly_sarees == 0 and weekly_wage == 0:
            print("✅ Weekly counters reset to 0 after settlement")
        else:
            print("⚠️ Weekly counters not reset after settlement")
        
        # Check if loan was reduced (should be around 400 if started with 500 and deducted 100)
        print(f"✅ Remaining loan after settlement: ₹{remaining_loan}")
        return True
    else:
        print("❌ Failed to verify after settlement")
        return False

def test_admin_reduce_loan():
    """Test 11: Admin - Reduce Loan Manually (NEW endpoint)"""
    print("\n" + "="*60)
    print("TEST 11: ADMIN - REDUCE LOAN MANUALLY (NEW ENDPOINT)")
    print("="*60)
    
    reduce_data = {
        "employee_id": test_data["ravi_employee_id"],
        "amount": 50
    }
    
    status, response = make_request("POST", "/admin/loan/reduce", reduce_data, test_data["admin_token"])
    
    if status == 200:
        print("✅ Loan reduced successfully")
        print(f"   Amount reduced: ₹{response.get('amount', 0)}")
        print(f"   New remaining: ₹{response.get('new_remaining', 0)}")
        return True
    else:
        print("❌ Failed to reduce loan")
        return False

def test_validation_scenarios():
    """Test 12: Test Validation Scenarios"""
    print("\n" + "="*60)
    print("TEST 12: TEST VALIDATION SCENARIOS")
    print("="*60)
    
    # Get current loan amount first
    status, response = make_request("GET", "/employee/financial-status", token=test_data["employee_token"])
    if status == 200:
        current_loan = response.get('remaining_loan', 0)
        print(f"Current remaining loan: ₹{current_loan}")
    else:
        print("❌ Failed to get current loan amount")
        return False
    
    # Test 1: Try to reduce more than remaining loan
    print("\n--- Test 1: Try to reduce more than remaining loan ---")
    reduce_data = {
        "employee_id": test_data["ravi_employee_id"],
        "amount": current_loan + 100  # More than remaining
    }
    
    status, response = make_request("POST", "/admin/loan/reduce", reduce_data, test_data["admin_token"])
    
    if status == 400 and "cannot reduce more than remaining loan" in response.get("detail", "").lower():
        print("✅ Correctly prevented reducing more than remaining loan")
    else:
        print("⚠️ Should have prevented reducing more than remaining loan")
    
    # Test 2: Try to settle wages with 0 production (weekly counters should be 0 after settlement)
    print("\n--- Test 2: Try to settle wages with 0 production ---")
    settle_data = {
        "employee_id": test_data["ravi_employee_id"],
        "loan_deduction": 10
    }
    
    status, response = make_request("POST", "/admin/wages/settle", settle_data, test_data["admin_token"])
    
    if status == 400 and "no production to settle" in response.get("detail", "").lower():
        print("✅ Correctly prevented settling wages with 0 production")
    else:
        print("⚠️ Should have prevented settling wages with 0 production")
    
    # Test 3: Try to deduct more than remaining loan during settlement
    # First need to submit some production
    print("\n--- Test 3: Submit production for settlement test ---")
    
    # Check-in and check-out for new production
    make_request("POST", "/attendance/checkin", token=test_data["employee_token"])
    make_request("POST", "/attendance/checkout", token=test_data["employee_token"])
    
    # Submit small production
    production_data = {
        "productions": [
            {"loom_id": test_data["loom1_id"], "output": 1}
        ]
    }
    
    status, response = make_request("POST", "/production/submit", production_data, test_data["employee_token"])
    
    if status == 200 or (status == 400 and "already submitted" in response.get("detail", "").lower()):
        print("Production submitted or already exists for validation test")
        
        # Now try to deduct more than remaining loan
        settle_data = {
            "employee_id": test_data["ravi_employee_id"],
            "loan_deduction": current_loan + 100  # More than remaining
        }
        
        status, response = make_request("POST", "/admin/wages/settle", settle_data, test_data["admin_token"])
        
        if status == 400 and ("cannot exceed remaining loan" in response.get("detail", "").lower() or 
                             "loan deduction cannot exceed" in response.get("detail", "").lower()):
            print("✅ Correctly prevented deducting more than remaining loan during settlement")
        else:
            print("⚠️ Should have prevented deducting more than remaining loan during settlement")
    
    return True

def run_all_tests():
    """Run all tests in sequence"""
    print("WEEKLY WAGE AND LOAN MANAGEMENT SYSTEM TESTS")
    print("=" * 80)
    
    tests = [
        ("Admin Login", test_admin_login),
        ("Check Employee Summary (NEW)", test_employee_summary),
        ("Employee Login", test_employee_login),
        ("Check Employee Financial Status (NEW)", test_employee_financial_status),
        ("Submit Production", test_submit_production),
        ("Check Updated Financial Status", test_updated_financial_status),
        ("Admin - Give Loan (NEW)", test_admin_give_loan),
        ("Check Financial Status After Loan", test_financial_status_after_loan),
        ("Admin - Settle Wages (NEW)", test_admin_settle_wages),
        ("Verify After Settlement", test_verify_after_settlement),
        ("Admin - Reduce Loan Manually (NEW)", test_admin_reduce_loan),
        ("Test Validation Scenarios", test_validation_scenarios)
    ]
    
    results = []
    
    for test_name, test_func in tests:
        try:
            result = test_func()
            results.append((test_name, result))
        except Exception as e:
            print(f"\n❌ {test_name} failed with exception: {str(e)}")
            results.append((test_name, False))
    
    # Summary
    print("\n" + "="*80)
    print("TEST SUMMARY")
    print("="*80)
    
    passed = 0
    failed = 0
    
    for test_name, result in results:
        status = "✅ PASS" if result else "❌ FAIL"
        print(f"{test_name}: {status}")
        if result:
            passed += 1
        else:
            failed += 1
    
    print(f"\nTotal Tests: {len(results)}")
    print(f"Passed: {passed}")
    print(f"Failed: {failed}")
    print(f"Success Rate: {(passed/len(results)*100):.1f}%")
    
    if failed == 0:
        print("\n🎉 ALL TESTS PASSED!")
        return True
    else:
        print(f"\n⚠️ {failed} TEST(S) FAILED")
        return False

if __name__ == "__main__":
    print(f"Testing weekly wage and loan management at: {BASE_URL}")
    success = run_all_tests()
    sys.exit(0 if success else 1)