"""End-to-end auth tests against the live backend (synthetic data only). Run: cd backend && pytest -q tests/"""
import subprocess
import sys
import uuid
from pathlib import Path

import httpx
import pyotp  # noqa: F401
import pytest

from tests.conftest import API_URL

BACKEND = Path(__file__).resolve().parent.parent
PW = "Str0ng!Pass"


def uniq(prefix: str) -> str:
    return f"{prefix}.{uuid.uuid4().hex[:8]}@example.com"


def client() -> httpx.Client:
    return httpx.Client(base_url=API_URL, timeout=30.0)


def register_patient(c: httpx.Client, email: str, **extra) -> httpx.Response:
    return c.post("/auth/register/patient", json={"full_name": "Test Patient", "email": email, "phone_number": "+15550109999",
                                                 "password": PW, "confirm_password": PW, "accept_terms": True, **extra})


def register_doctor(c: httpx.Client, email: str) -> httpx.Response:
    return c.post("/auth/register/doctor", json={
        "full_name": "Test Doctor", "email": email, "phone_number": "+15550108888", "password": PW, "confirm_password": PW,
        "accept_terms": True, "medical_registration_number": "TST-1", "medical_council": "Test Council", "qualification": "MBBS",
        "specialization": "Cardiology", "hospital_name": "Test Hospital", "years_of_experience": 4, "city": "Pune", "state": "MH"})


def login(c: httpx.Client, email: str, role: str, remember: bool = False, password: str = PW) -> httpx.Response:
    return c.post("/auth/login", json={"email": email, "password": password, "role": role, "remember_me": remember})


def bearer(r: httpx.Response) -> dict:
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def csrf(c: httpx.Client) -> dict:
    return {"X-CSRF-Token": c.cookies.get("qhs_csrf")}


@pytest.fixture(scope="module")
def admin_creds():
    email = uniq("admin")
    subprocess.run([sys.executable, "manage.py", "create-admin", email, "--name", "Test Admin", "--phone", "+15550100000"],
                   input=PW + "\n", text=True, cwd=BACKEND, check=True, capture_output=True)
    return email


def test_health():
    with client() as c:
        r = c.get("/health")
        assert r.status_code == 200 and r.json()["database"] == "connected"


def test_patient_register_login_profile():
    email = uniq("pat")
    with client() as c:
        r = register_patient(c, email)
        assert r.status_code == 201
        health_id = r.json()["user"]["patient"]["health_id"]
        assert health_id.startswith("QHS-")
        assert register_patient(c, email.upper()).status_code == 409
        assert login(c, email, "patient", password="Wrong!Pass1").status_code == 401
        r = login(c, email, "patient")
        assert r.status_code == 200 and r.json()["user"]["role"] == "patient"
        p = c.get("/patient/profile", headers=bearer(r))
        assert p.status_code == 200 and p.json()["patient"]["health_id"] == health_id
        assert c.get("/doctor/profile", headers=bearer(r)).status_code == 403
        assert c.get("/admin/dashboard", headers=bearer(r)).status_code == 403
        ov = c.get("/patient/overview", headers=bearer(r)).json()
        assert ov["prescriptions"] == [] and ov["genetic_report"]["available"] is False


def test_validation_errors():
    with client() as c:
        r = c.post("/auth/register/patient", json={"full_name": "X", "email": "bad", "phone_number": "1", "password": "weak",
                                                  "confirm_password": "nope", "accept_terms": False})
        assert r.status_code == 422


def test_role_mismatch_and_unauthenticated():
    email = uniq("pat")
    with client() as c:
        register_patient(c, email)
        assert login(c, email, "doctor").status_code == 403
        assert c.get("/auth/me").status_code == 401
        assert c.get("/patient/profile", headers={"Authorization": "Bearer garbage"}).status_code == 401


def test_pending_doctor_blocked_from_clinical(admin_creds):
    email = uniq("doc")
    with client() as c:
        r = register_doctor(c, email)
        assert r.status_code == 201 and r.json()["user"]["doctor"]["verification_status"] == "pending"
        r = login(c, email, "doctor")
        assert r.status_code == 200
        h = bearer(r)
        assert c.get("/doctor/profile", headers=h).status_code == 200
        assert c.get("/doctor/overview", headers=h).status_code == 403
        assert c.get("/patient/profile", headers=h).status_code == 403
        doctor_id = r.json()["user"]["id"]

    with client() as a:
        ar = a.post("/admin/login", json={"email": admin_creds, "password": PW})
        assert ar.status_code == 200
        ah = bearer(ar)
        pending = a.get("/admin/doctors/pending", headers=ah).json()
        assert any(d["id"] == doctor_id for d in pending["items"])
        assert a.patch(f"/admin/doctors/{doctor_id}/status", headers=ah, json={"status": "verified", "reason": ""}).status_code == 422
        u = a.patch(f"/admin/doctors/{doctor_id}/status", headers=ah, json={"status": "verified", "reason": "Registration checked"})
        assert u.status_code == 200 and u.json()["doctor"]["verification_status"] == "verified"
        logs = a.get("/admin/audit-logs", headers=ah, params={"event_type": "doctor.verified"}).json()
        assert any(x["target_user_id"] == doctor_id and x["reason"] == "Registration checked" for x in logs["items"])

    with client() as c:
        h = bearer(login(c, email, "doctor"))
        assert c.get("/doctor/overview", headers=h).status_code == 200
        assert c.get("/admin/doctors", headers=h).status_code == 403

    with client() as a:
        ah = bearer(a.post("/admin/login", json={"email": admin_creds, "password": PW}))
        s = a.patch(f"/admin/doctors/{doctor_id}/status", headers=ah, json={"status": "suspended", "reason": "Licence under review"})
        assert s.status_code == 200 and s.json()["account_status"] == "suspended"
    with client() as c:
        assert login(c, email, "doctor").status_code == 403


def test_admin_cannot_use_public_login(admin_creds):
    with client() as c:
        assert login(c, admin_creds, "patient").status_code == 401
        assert c.post("/admin/login", json={"email": admin_creds, "password": "Wrong!Pass1"}).status_code == 401


def test_refresh_rotation_reuse_and_logout():
    email = uniq("pat")
    with client() as c:
        register_patient(c, email)
        r = login(c, email, "patient", remember=True)
        old_refresh = c.cookies.get("qhs_refresh", path="/api/auth")
        assert c.post("/auth/refresh").status_code == 403  # missing CSRF header
        r2 = c.post("/auth/refresh", headers=csrf(c))
        assert r2.status_code == 200 and r2.json()["access_token"] != r.json()["access_token"]
        assert c.get("/auth/me", headers=bearer(r2)).status_code == 200
        # Reusing the rotated (old) refresh token revokes the whole session family.
        with client() as thief:
            thief.cookies.set("qhs_refresh", old_refresh, path="/api/auth")
            thief.cookies.set("qhs_csrf", "x")
            assert thief.post("/auth/refresh", headers={"X-CSRF-Token": "x"}).status_code == 401
        assert c.get("/auth/me", headers=bearer(r2)).status_code == 401

        r3 = login(c, email, "patient")
        h = bearer(r3)
        assert c.post("/auth/logout", headers=csrf(c)).status_code == 200
        assert c.get("/auth/me", headers=h).status_code == 401
        assert c.post("/auth/refresh", headers={"X-CSRF-Token": "x"}).status_code == 401


def test_remember_me_cookie_persistence():
    email = uniq("pat")
    with client() as c:
        register_patient(c, email)
        r = login(c, email, "patient", remember=True)
        assert "Max-Age=" in r.headers["set-cookie"]
        r = login(c, email, "patient", remember=False)
        refresh_cookie = [h for h in r.headers.get_list("set-cookie") if h.startswith("qhs_refresh=")][0]
        assert "Max-Age" not in refresh_cookie and "HttpOnly" in refresh_cookie


def test_forgot_password_without_smtp_is_honest():
    with client() as c:
        r = c.post("/auth/forgot-password", json={"email": "nobody@example.com"})
        assert r.status_code == 200
        body = r.json()
        if not body["email_delivery_configured"]:
            assert "not available" in body["message"]
        assert c.post("/auth/reset-password", json={"token": "x" * 40, "password": PW, "confirm_password": PW}).status_code == 400


def test_patient_suspension_by_admin(admin_creds):
    email = uniq("pat")
    with client() as c:
        pid = register_patient(c, email).json()["user"]["id"]
        h = bearer(login(c, email, "patient"))
    with client() as a:
        ah = bearer(a.post("/admin/login", json={"email": admin_creds, "password": PW}))
        r = a.patch(f"/admin/patients/{pid}/status", headers=ah, json={"account_status": "suspended", "reason": "Synthetic test"})
        assert r.status_code == 200
        dash = a.get("/admin/dashboard", headers=ah).json()
        assert dash["suspended_accounts"] >= 1
    with client() as c:
        assert c.get("/patient/profile", headers=h).status_code in (401, 403)
        assert login(c, email, "patient").status_code == 403
