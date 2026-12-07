# Regression: auth works after PostgreSQL recovery (health, login, invalid creds, registration, smoke endpoints)
import os
import uuid

import httpx
import pytest

API = os.environ.get("TEST_API_URL", "http://localhost:3000/api")
PW = "QhsDemo#2026"


def login(c, email, role, pw=PW):
    return c.post("/auth/login", json={"email": email, "password": pw, "role": role, "remember_me": False})


@pytest.fixture
def c():
    with httpx.Client(base_url=API, timeout=30) as cl:
        yield cl


def test_health(c):
    r = c.get("/health")
    assert r.status_code == 200, r.text
    d = r.json()
    print(d)
    assert d.get("status") == "ok"
    assert "connect" in str(d).lower() or d.get("database") in ("ok", True)


@pytest.mark.parametrize("email,role", [("demo.doctor@qhs.example", "doctor"), ("demo.patient@qhs.example", "patient")])
def test_login_demo(c, email, role):
    r = login(c, email, role)
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["access_token"] and d["user"]["email"] == email and d["user"]["role"] == role
    me = c.get("/auth/me", headers={"Authorization": f"Bearer {d['access_token']}"})
    assert me.status_code == 200


def test_customer_case_unknown_email(c):
    r = login(c, "sinanzshaikh@gmail.com", "patient", "WhateverPw#1")
    assert r.status_code == 401, r.text
    print(r.json())


def test_wrong_role(c):
    r = login(c, "demo.doctor@qhs.example", "patient")
    assert r.status_code == 403


def test_register_patient_then_login(c):
    email = f"test.reg.{uuid.uuid4().hex[:8]}@example.com"
    body = {"full_name": "TEST Reg Patient", "email": email, "phone_number": "+919876543210",
            "password": "TestPass#2026", "confirm_password": "TestPass#2026", "accept_terms": True}
    r = c.post("/auth/register/patient", json=body)
    assert r.status_code == 201, r.text
    print("registered", email, r.json().get("message"))
    r2 = login(c, email, "patient", "TestPass#2026")
    assert r2.status_code == 200, r2.text
    dup = c.post("/auth/register/patient", json=body)
    assert dup.status_code == 409, dup.text
