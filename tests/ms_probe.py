import httpx
from datetime import datetime, timedelta, timezone
API = "http://localhost:3000/api"; PID = "e3adc731-5a56-4118-99f7-ab1d6574a5df"
def login(e, r):
    return {"Authorization": "Bearer " + httpx.post(f"{API}/auth/login", json={"email": e, "password": "QhsDemo#2026", "role": r}).json()["access_token"]}
doc = login("demo.doctor@qhs.example", "doctor"); pat = login("demo.patient@qhs.example", "patient")
today = datetime.now(timezone.utc).date(); start = (today - timedelta(days=2)).isoformat()
rx = httpx.post(f"{API}/prescriptions/patients/{PID}", headers=doc, json={"medication_name": "TEST_Probe", "dosage": "1 tab once daily", "start_date": start}).json()
def mine():
    p = httpx.get(f"{API}/medicine-schedule/me", params={"start": start, "days": 3, "tz": "UTC"}, headers=pat).json()
    return [(d["date"], d["time"], d["status"]) for d in p["doses"] if d["rx_number"] == rx["rx_number"]], next(s for s in p["schedules"] if s["rx_number"] == rx["rx_number"])
print("initial", mine())
httpx.patch(f"{API}/prescriptions/{rx['id']}", headers=doc, json={"schedule_times": ["10:00", "22:00"]})
print("after times change (past days rewritten?)", mine())
httpx.patch(f"{API}/prescriptions/{rx['id']}", headers=doc, json={"dosage": "1 tab three times daily"})
print("after dosage->TID (times unchanged?)", mine()[1]["times"], mine()[1]["dosage"])
# patient-side attempt to change dosage via any route
for m, u in [("patch", f"/prescriptions/{rx['id']}"), ("put", f"/patient/prescriptions/{rx['id']}"), ("patch", f"/patient/prescriptions/{rx['id']}")]:
    print(m, u, getattr(httpx, m)(f"{API}{u}", headers=pat, json={"dosage": "999mg"}).status_code)
# tz loophole: mark tomorrow 10:00 with far-ahead tz
sid = mine()[1]["schedule_id"]
tm = (today + timedelta(days=1)).isoformat()
r = httpx.post(f"{API}/medicine-schedule/me/doses", params={"tz": "Etc/GMT-14"}, headers=pat, json={"schedule_id": sid, "date": tm, "time": "10:00", "status": "taken"})
print("mark tomorrow w/ tz=Etc/GMT-14:", r.status_code, r.text[:100], "now UTC", datetime.now(timezone.utc).strftime("%H:%M"))
r = httpx.post(f"{API}/medicine-schedule/me/doses", params={"tz": "Bogus/Zone"}, headers=pat, json={"schedule_id": sid, "date": start, "time": "10:00", "status": "taken"})
print("bogus tz:", r.status_code)
print("days=0:", httpx.get(f"{API}/medicine-schedule/me", params={"days": 0}, headers=pat).status_code, "days=40:", httpx.get(f"{API}/medicine-schedule/me", params={"days": 40}, headers=pat).status_code)
print("doctor bad pid:", httpx.get(f"{API}/medicine-schedule/patients/not-a-uuid", headers=doc).status_code, httpx.get(f"{API}/medicine-schedule/patients/00000000-0000-0000-0000-000000000000", headers=doc).status_code)
print("cancel", httpx.patch(f"{API}/prescriptions/{rx['id']}", headers=doc, json={"status": "cancelled"}).status_code, rx["rx_number"])
