# Stage 9: Medicine schedule (doctor + patient portals), prefs, access control, patient records
import uuid
from datetime import datetime, timedelta, timezone

import httpx
import pytest

API = "http://localhost:3000/api"  # Vite proxies /api to backend (no public URL in frontend/.env)
PID = "e3adc731-5a56-4118-99f7-ab1d6574a5df"
PW = "QhsDemo#2026"


def _login(email, role):
    r = httpx.post(f"{API}/auth/login", json={"email": email, "password": PW, "role": role}, timeout=30)
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture(scope="module")
def doc():
    return _login("demo.doctor@qhs.example", "doctor")


@pytest.fixture(scope="module")
def pat():
    return _login("demo.patient@qhs.example", "patient")


@pytest.fixture(scope="module")
def rx(doc):
    today = datetime.now(timezone.utc).date()
    r = httpx.post(f"{API}/prescriptions/patients/{PID}", headers=doc, timeout=30, json={
        "medication_name": f"TEST_Atorva_{uuid.uuid4().hex[:4]}", "dosage": "10mg twice daily",
        "instructions": "with food", "start_date": (today - timedelta(days=2)).isoformat(), "refills_allowed": 0})
    assert r.status_code == 201, r.text
    data = r.json()
    yield data
    # cleanup: no DELETE endpoint; cancel the test prescription
    httpx.patch(f"{API}/prescriptions/{data['id']}", headers=doc, json={"status": "cancelled"}, timeout=30)


def _me(pat, start, days=7):
    r = httpx.get(f"{API}/medicine-schedule/me", params={"start": start, "days": days, "tz": "UTC"}, headers=pat, timeout=30)
    assert r.status_code == 200, r.text
    return r.json()


def _sched(payload, rx_number):
    return next(s for s in payload["schedules"] if s["rx_number"] == rx_number)


def test_create_autogenerates_schedule(pat, rx):
    start = (datetime.now(timezone.utc).date() - timedelta(days=2)).isoformat()
    p = _me(pat, start)
    for k in ("schedules", "doses", "summary", "history", "upcoming", "preferences"):
        assert k in p
    s = _sched(p, rx["rx_number"])
    assert s["times"] == ["08:00", "20:00"]
    assert s["status"] == "active"
    # doses on start day (2 days ago) are past window and unmarked
    first = [d for d in p["doses"] if d["rx_number"] == rx["rx_number"] and d["date"] == start]
    assert len(first) == 2
    assert all(d["status"] == "missed_unconfirmed" for d in first)


def test_mark_dose_and_doctor_sees_it(pat, doc, rx):
    y = (datetime.now(timezone.utc).date() - timedelta(days=1)).isoformat()
    start = (datetime.now(timezone.utc).date() - timedelta(days=2)).isoformat()
    sid = _sched(_me(pat, start), rx["rx_number"])["schedule_id"]
    r = httpx.post(f"{API}/medicine-schedule/me/doses", params={"tz": "UTC"}, headers=pat, timeout=30,
                   json={"schedule_id": sid, "date": y, "time": "08:00", "status": "taken"})
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "taken" and r.json()["marked_at"]
    # correct later (upsert)
    r2 = httpx.post(f"{API}/medicine-schedule/me/doses", params={"tz": "UTC"}, headers=pat, timeout=30,
                    json={"schedule_id": sid, "date": y, "time": "20:00", "status": "skipped"})
    assert r2.status_code == 200
    r3 = httpx.post(f"{API}/medicine-schedule/me/doses", params={"tz": "UTC"}, headers=pat, timeout=30,
                    json={"schedule_id": sid, "date": y, "time": "20:00", "status": "missed"})
    assert r3.status_code == 200
    d = httpx.get(f"{API}/medicine-schedule/patients/{PID}", params={"start": start, "days": 7, "tz": "UTC"},
                  headers=doc, timeout=30)
    assert d.status_code == 200
    doses = {(x["date"], x["time"]): x for x in d.json()["doses"] if x["rx_number"] == rx["rx_number"]}
    assert doses[(y, "08:00")]["status"] == "taken" and doses[(y, "08:00")]["marked_at"]
    assert doses[(y, "08:00")]["marked_by_role"] == "patient"
    assert doses[(y, "20:00")]["status"] == "missed"
    assert any(h["status"] == "taken" for h in d.json()["history"])


def test_mark_future_and_invalid(pat, rx):
    start = (datetime.now(timezone.utc).date() - timedelta(days=2)).isoformat()
    sid = _sched(_me(pat, start), rx["rx_number"])["schedule_id"]
    fut = (datetime.now(timezone.utc).date() + timedelta(days=2)).isoformat()
    r = httpx.post(f"{API}/medicine-schedule/me/doses", params={"tz": "UTC"}, headers=pat, timeout=30,
                   json={"schedule_id": sid, "date": fut, "time": "08:00", "status": "taken"})
    assert r.status_code == 400
    for bad in ("25:00", "8am", "09:00"):
        r = httpx.post(f"{API}/medicine-schedule/me/doses", params={"tz": "UTC"}, headers=pat, timeout=30,
                       json={"schedule_id": sid, "date": start, "time": bad, "status": "taken"})
        assert r.status_code == 400, (bad, r.status_code)
    r = httpx.post(f"{API}/medicine-schedule/me/doses", params={"tz": "UTC"}, headers=pat, timeout=30,
                   json={"schedule_id": sid, "date": start, "time": "08:00", "status": "due"})
    assert r.status_code == 422
    r = httpx.post(f"{API}/medicine-schedule/me/doses", params={"tz": "UTC"}, headers=pat, timeout=30,
                   json={"schedule_id": str(uuid.uuid4()), "date": start, "time": "08:00", "status": "taken"})
    assert r.status_code == 404


def test_preferences_persist(pat):
    orig = httpx.get(f"{API}/medicine-schedule/me/preferences", headers=pat, timeout=30).json()
    try:
        r = httpx.put(f"{API}/medicine-schedule/me/preferences", headers=pat, timeout=30,
                      json={"enabled": False, "lead_minutes": 45, "missed_window_minutes": 180})
        assert r.status_code == 200
        g = httpx.get(f"{API}/medicine-schedule/me/preferences", headers=pat, timeout=30).json()
        assert g == {"enabled": False, "lead_minutes": 45, "missed_window_minutes": 180}
        bad = httpx.put(f"{API}/medicine-schedule/me/preferences", headers=pat, timeout=30,
                        json={"enabled": True, "lead_minutes": 30, "missed_window_minutes": 5})
        assert bad.status_code == 422
    finally:
        httpx.put(f"{API}/medicine-schedule/me/preferences", headers=pat, json=orig, timeout=30)


def test_doctor_patch_times_and_cancel(doc, pat, rx):
    start = (datetime.now(timezone.utc).date() - timedelta(days=2)).isoformat()
    r = httpx.patch(f"{API}/prescriptions/{rx['id']}", headers=doc, timeout=30, json={"schedule_times": ["09:30", "21:15"]})
    assert r.status_code == 200, r.text
    assert _sched(_me(pat, start), rx["rx_number"])["times"] == ["09:30", "21:15"]
    for bad in (["24:00"], [], ["9:30"]):
        b = httpx.patch(f"{API}/prescriptions/{rx['id']}", headers=doc, timeout=30, json={"schedule_times": bad})
        assert b.status_code == 400, (bad, b.status_code)
    # past marked dose (08:00 yesterday) still shown in history/doses after time change
    p = _me(pat, start)
    y = (datetime.now(timezone.utc).date() - timedelta(days=1)).isoformat()
    assert any(d["date"] == y and d["time"] == "08:00" and d["status"] == "taken"
               for d in p["doses"] if d["rx_number"] == rx["rx_number"])


def test_access_control(doc, pat, rx):
    assert httpx.get(f"{API}/medicine-schedule/patients/{PID}", headers=pat, timeout=30).status_code == 403
    assert httpx.patch(f"{API}/prescriptions/{rx['id']}", headers=pat, json={"dosage": "1000mg"}, timeout=30).status_code == 403
    assert httpx.post(f"{API}/prescriptions/patients/{PID}", headers=pat, json={"medication_name": "x", "dosage": "y"}, timeout=30).status_code == 403
    assert httpx.get(f"{API}/medicine-schedule/me", headers=doc, timeout=30).status_code == 403
    assert httpx.put(f"{API}/medicine-schedule/me/preferences", headers=doc, timeout=30,
                     json={"enabled": True, "lead_minutes": 30, "missed_window_minutes": 120}).status_code == 403
    assert httpx.get(f"{API}/medicine-schedule/me", timeout=30).status_code in (401, 403)
    assert httpx.get(f"{API}/patient/clinical-profile", headers=doc, timeout=30).status_code == 403


def test_patient_records_own_only(pat):
    rxs = httpx.get(f"{API}/patient/prescriptions", headers=pat, timeout=30)
    assert rxs.status_code == 200
    assert rxs.json() and all(r["patient_id"] == PID for r in rxs.json())
    prof = httpx.get(f"{API}/patient/clinical-profile", headers=pat, timeout=30)
    assert prof.status_code == 200
    body = prof.json()
    s = str(body)
    assert "CYP2C19" in s and "Penicillin" in s
    if "patient_id" in body:
        assert body["patient_id"] == PID


def test_cancel_makes_inactive(doc, pat, rx):
    start = (datetime.now(timezone.utc).date() - timedelta(days=2)).isoformat()
    r = httpx.patch(f"{API}/prescriptions/{rx['id']}", headers=doc, timeout=30, json={"status": "cancelled"})
    assert r.status_code == 200
    p = _me(pat, start)
    assert _sched(p, rx["rx_number"])["status"] == "inactive"
    sid = _sched(p, rx["rx_number"])["schedule_id"]
    m = httpx.post(f"{API}/medicine-schedule/me/doses", params={"tz": "UTC"}, headers=pat, timeout=30,
                   json={"schedule_id": sid, "date": start, "time": "09:30", "status": "taken"})
    assert m.status_code == 400
