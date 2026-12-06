import sys, httpx
from datetime import datetime, timedelta, timezone
API = "http://localhost:3000/api"; PID = "e3adc731-5a56-4118-99f7-ab1d6574a5df"
doc = {"Authorization": "Bearer " + httpx.post(f"{API}/auth/login", json={"email": "demo.doctor@qhs.example", "password": "QhsDemo#2026", "role": "doctor"}).json()["access_token"]}
if sys.argv[1] == "create":
    now = datetime.now(timezone.utc)
    r = httpx.post(f"{API}/prescriptions/patients/{PID}", headers=doc, json={"medication_name": "TEST_UI_Lisinopril", "dosage": "5mg once daily", "start_date": now.date().isoformat(), "refills_allowed": 0}).json()
    t1 = (now + timedelta(minutes=10)).strftime("%H:%M"); t0 = (now - timedelta(minutes=20)).strftime("%H:%M")
    p = httpx.patch(f"{API}/prescriptions/{r['id']}", headers=doc, json={"schedule_times": [t0, t1]})
    print(r["id"], r["rx_number"], t0, t1, p.status_code)
else:
    print(httpx.patch(f"{API}/prescriptions/{sys.argv[2]}", headers=doc, json={"status": "cancelled"}).status_code)
