"""Backend tests for clinical endpoints: patient profiles, pgx-rules, compatibility check, genetics/allergies/medications PATCH."""
import time
import pytest
import requests

BASE_URL = "http://localhost:8001/api"
import os
import random
TS = int(time.time())
_RND = os.getpid()


def _register_doctor():
    email = f"TEST_doc_{TS}_{_RND}@example.com"
    r = requests.post(f"{BASE_URL}/auth/register/doctor", json={
        "full_name": "TEST Doctor",
        "email": email,
        "phone_number": "+1234567890",
        "password": "TestPass1!",
        "confirm_password": "TestPass1!",
        "accept_terms": True,
        "medical_registration_number": "MCI-TEST-12345",
        "medical_council": "Medical Council of India",
        "qualification": "MBBS",
        "specialization": "General Physician",
        "hospital_name": "TEST Hospital",
        "years_of_experience": 5,
        "city": "Mumbai",
        "state": "Maharashtra",
    })
    assert r.status_code in (200, 201), f"Doctor reg failed: {r.text}"
    return email, "TestPass1!"


def _login(email, password, role="doctor"):
    r = requests.post(f"{BASE_URL}/auth/login", json={
        "email": email, "password": password, "role": role, "remember_me": False
    })
    assert r.status_code == 200, f"Login failed: {r.text}"
    return r.json()["access_token"]


def _register_patient():
    email = f"TEST_pat_{TS}_{_RND}@example.com"
    r = requests.post(f"{BASE_URL}/auth/register/patient", json={
        "full_name": "TEST Patient",
        "email": email,
        "phone_number": "+9876543210",
        "password": "TestPass1!",
        "confirm_password": "TestPass1!",
        "accept_terms": True,
    })
    assert r.status_code in (200, 201), f"Patient reg failed: {r.text}"
    return email, "TestPass1!"


@pytest.fixture(scope="module")
def doctor_token():
    email, pwd = _register_doctor()
    return _login(email, pwd, role="doctor")


@pytest.fixture(scope="module")
def patient_uuid(doctor_token):
    """Register a patient and return their UUID."""
    _register_patient()
    # Get patient list to find the new patient
    headers = {"Authorization": f"Bearer {doctor_token}"}
    r = requests.get(f"{BASE_URL}/clinical/patients", headers=headers)
    assert r.status_code == 200
    for row in r.json():
        if not row["is_demo"] and "TEST Patient" in row.get("name", ""):
            return row["patient_id"]
    pytest.skip("Could not find registered test patient in patient list")


class TestPatientList:
    """GET /api/clinical/patients"""

    def test_returns_200(self, doctor_token):
        r = requests.get(f"{BASE_URL}/clinical/patients",
                         headers={"Authorization": f"Bearer {doctor_token}"})
        assert r.status_code == 200

    def test_includes_24_demo_patients(self, doctor_token):
        r = requests.get(f"{BASE_URL}/clinical/patients",
                         headers={"Authorization": f"Bearer {doctor_token}"})
        data = r.json()
        demo_count = sum(1 for p in data if p.get("is_demo") is True)
        assert demo_count == 24, f"Expected 24 demo patients, got {demo_count}"

    def test_has_is_demo_field(self, doctor_token):
        r = requests.get(f"{BASE_URL}/clinical/patients",
                         headers={"Authorization": f"Bearer {doctor_token}"})
        data = r.json()
        assert all("is_demo" in p for p in data)

    def test_requires_auth(self):
        r = requests.get(f"{BASE_URL}/clinical/patients")
        assert r.status_code in (401, 403)


class TestDemoPatientProfile:
    """GET /api/clinical/patients/DEMO-0"""

    def test_returns_200(self, doctor_token):
        r = requests.get(f"{BASE_URL}/clinical/patients/DEMO-0",
                         headers={"Authorization": f"Bearer {doctor_token}"})
        assert r.status_code == 200

    def test_has_expected_fields(self, doctor_token):
        r = requests.get(f"{BASE_URL}/clinical/patients/DEMO-0",
                         headers={"Authorization": f"Bearer {doctor_token}"})
        data = r.json()
        assert data["patient_id"] == "DEMO-0"
        assert data["is_demo"] is True
        assert "name" in data
        assert isinstance(data.get("genetic_markers"), list)
        assert isinstance(data.get("allergies"), list)
        assert isinstance(data.get("medications"), list)

    def test_demo_out_of_range_404(self, doctor_token):
        r = requests.get(f"{BASE_URL}/clinical/patients/DEMO-99",
                         headers={"Authorization": f"Bearer {doctor_token}"})
        assert r.status_code == 404


class TestRealPatientProfile:
    """GET /api/clinical/patients/{uuid}"""

    def test_returns_profile(self, doctor_token, patient_uuid):
        r = requests.get(f"{BASE_URL}/clinical/patients/{patient_uuid}",
                         headers={"Authorization": f"Bearer {doctor_token}"})
        assert r.status_code == 200
        data = r.json()
        assert data["is_demo"] is False
        assert "genetic_markers" in data


class TestPgxRules:
    """GET /api/clinical/pgx-rules"""

    def test_returns_100_rules(self, doctor_token):
        r = requests.get(f"{BASE_URL}/clinical/pgx-rules",
                         headers={"Authorization": f"Bearer {doctor_token}"})
        assert r.status_code == 200
        data = r.json()
        assert len(data) == 100, f"Expected 100 rules, got {len(data)}"

    def test_rule_has_required_fields(self, doctor_token):
        r = requests.get(f"{BASE_URL}/clinical/pgx-rules",
                         headers={"Authorization": f"Bearer {doctor_token}"})
        rule = r.json()[0]
        for field in ("gene", "medication", "alert_action", "risk_level"):
            assert field in rule, f"Missing field: {field}"


class TestCompatibilityCheck:
    """POST /api/clinical/check"""

    def test_demo_patient_check(self, doctor_token):
        r = requests.post(f"{BASE_URL}/clinical/check",
                          headers={"Authorization": f"Bearer {doctor_token}"},
                          json={"patient_id": "DEMO-0", "medications": ["Clopidogrel", "Warfarin"]})
        assert r.status_code == 200
        data = r.json()
        assert "alerts" in data
        assert "no_data_medications" in data

    def test_alert_has_risk_level_and_action(self, doctor_token):
        r = requests.post(f"{BASE_URL}/clinical/check",
                          headers={"Authorization": f"Bearer {doctor_token}"},
                          json={"patient_id": "DEMO-0", "medications": ["Clopidogrel", "Warfarin"]})
        data = r.json()
        for alert in data["alerts"]:
            assert "risk_level" in alert
            assert "alert_action" in alert
            assert "insufficient_data" in alert


class TestSaveGenetics:
    """PATCH /api/clinical/patients/{id}/genetics"""

    def test_save_genetics_real_patient(self, doctor_token, patient_uuid):
        payload = {"markers": [{"gene": "CYP2C19", "variant": "*2/*2", "phenotype": "Poor metabolizer", "notes": None}]}
        r = requests.patch(f"{BASE_URL}/clinical/patients/{patient_uuid}/genetics",
                           headers={"Authorization": f"Bearer {doctor_token}"},
                           json=payload)
        assert r.status_code == 200
        assert r.json()["saved"] == 1

    def test_save_genetics_persists(self, doctor_token, patient_uuid):
        r = requests.get(f"{BASE_URL}/clinical/patients/{patient_uuid}",
                         headers={"Authorization": f"Bearer {doctor_token}"})
        assert r.status_code == 200
        markers = r.json()["genetic_markers"]
        assert any(m["gene"] == "CYP2C19" for m in markers)

    def test_demo_patient_blocked(self, doctor_token):
        r = requests.patch(f"{BASE_URL}/clinical/patients/DEMO-0/genetics",
                           headers={"Authorization": f"Bearer {doctor_token}"},
                           json={"markers": []})
        assert r.status_code == 400


class TestSaveAllergies:
    def test_save_allergies(self, doctor_token, patient_uuid):
        payload = {"allergies": [{"allergen": "Penicillin", "severity": "severe", "reaction": "Anaphylaxis"}]}
        r = requests.patch(f"{BASE_URL}/clinical/patients/{patient_uuid}/allergies",
                           headers={"Authorization": f"Bearer {doctor_token}"},
                           json=payload)
        assert r.status_code == 200
        assert r.json()["saved"] == 1

    def test_demo_blocked(self, doctor_token):
        r = requests.patch(f"{BASE_URL}/clinical/patients/DEMO-0/allergies",
                           headers={"Authorization": f"Bearer {doctor_token}"},
                           json={"allergies": []})
        assert r.status_code == 400


class TestSaveMedications:
    def test_save_medications(self, doctor_token, patient_uuid):
        payload = {"medications": [{"medication_name": "Metformin", "dosage": "500mg", "status": "active", "notes": None}]}
        r = requests.patch(f"{BASE_URL}/clinical/patients/{patient_uuid}/medications",
                           headers={"Authorization": f"Bearer {doctor_token}"},
                           json=payload)
        assert r.status_code == 200
        assert r.json()["saved"] == 1

    def test_demo_blocked(self, doctor_token):
        r = requests.patch(f"{BASE_URL}/clinical/patients/DEMO-0/medications",
                           headers={"Authorization": f"Bearer {doctor_token}"},
                           json={"medications": []})
        assert r.status_code == 400
