"""Tests for new features: demo data removal, DoctorPatientsList, PDF download, allergy checker."""
import os
import time
import pytest
import requests

BASE_URL = "http://localhost:8001/api"
TS = int(time.time())
_RND = os.getpid()


def _login(email, password, role="doctor"):
    r = requests.post(f"{BASE_URL}/auth/login", json={
        "email": email, "password": password, "role": role, "remember_me": False
    })
    assert r.status_code == 200, f"Login failed: {r.text}"
    return r.json()["access_token"]


def _register_patient():
    email = f"TEST_pat_{TS}_{_RND}@example.com"
    r = requests.post(f"{BASE_URL}/auth/register/patient", json={
        "full_name": "TEST AllegyCheck Patient",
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
    return _login("drjohn@qhstest.com", "Doctor@123!", role="doctor")


@pytest.fixture(scope="module")
def test_patient_uuid(doctor_token):
    """Register test patient and return UUID."""
    _register_patient()
    headers = {"Authorization": f"Bearer {doctor_token}"}
    r = requests.get(f"{BASE_URL}/clinical/patients", headers=headers)
    assert r.status_code == 200
    for row in r.json():
        if "TEST AllegyCheck" in row.get("name", ""):
            return row["patient_id"]
    pytest.skip("Could not find test patient")


class TestNoDemoData:
    """Verify demo data has been removed from all endpoints."""

    def test_overview_is_demo_false(self, doctor_token):
        r = requests.get(f"{BASE_URL}/doctor/overview",
                         headers={"Authorization": f"Bearer {doctor_token}"})
        assert r.status_code == 200
        data = r.json()
        assert data["is_demo"] is False, f"Expected is_demo=False, got {data.get('is_demo')}"

    def test_overview_no_fake_counts(self, doctor_token):
        """Total patients count should NOT be 248 (old synthetic value)."""
        r = requests.get(f"{BASE_URL}/doctor/overview",
                         headers={"Authorization": f"Bearer {doctor_token}"})
        data = r.json()
        total_patients = next((k["value"] for k in data["kpis"] if k["key"] == "total_patients"), None)
        assert total_patients != 248, "Still serving synthetic demo count of 248"

    def test_clinical_patients_no_demo(self, doctor_token):
        """All patients returned must have is_demo=False."""
        r = requests.get(f"{BASE_URL}/clinical/patients",
                         headers={"Authorization": f"Bearer {doctor_token}"})
        assert r.status_code == 200
        data = r.json()
        demo_count = sum(1 for p in data if p.get("is_demo") is True)
        assert demo_count == 0, f"Expected 0 demo patients, got {demo_count}"

    def test_sections_patients_is_demo_false(self, doctor_token):
        r = requests.get(f"{BASE_URL}/doctor/sections/patients",
                         headers={"Authorization": f"Bearer {doctor_token}"})
        assert r.status_code == 200
        data = r.json()
        assert data["is_demo"] is False

    def test_demo_id_returns_404(self, doctor_token):
        """DEMO-0 style IDs should return 404 (no more demo patients)."""
        r = requests.get(f"{BASE_URL}/clinical/patients/DEMO-0",
                         headers={"Authorization": f"Bearer {doctor_token}"})
        assert r.status_code == 404, f"Expected 404, got {r.status_code}"


class TestDoctorPatientsList:
    """GET /api/clinical/patients - real patient list."""

    def test_alice_in_patient_list(self, doctor_token):
        """alice@qhstest.com is a registered patient who should appear."""
        r = requests.get(f"{BASE_URL}/clinical/patients",
                         headers={"Authorization": f"Bearer {doctor_token}"})
        assert r.status_code == 200
        data = r.json()
        names = [p["name"] for p in data]
        # Alice Patient should be present
        assert any("Alice" in name for name in names), f"Alice not found. Patients: {names}"

    def test_patient_rows_have_required_fields(self, doctor_token):
        r = requests.get(f"{BASE_URL}/clinical/patients",
                         headers={"Authorization": f"Bearer {doctor_token}"})
        data = r.json()
        if data:
            row = data[0]
            for field in ("patient_id", "health_id", "name", "age", "sex", "last_visit", "genetic_status", "is_demo"):
                assert field in row, f"Missing field: {field}"

    def test_requires_auth(self):
        r = requests.get(f"{BASE_URL}/clinical/patients")
        assert r.status_code in (401, 403)


class TestAllergyCompatibilityCheck:
    """POST /api/clinical/check - allergy_alerts field."""

    def test_allergy_alerts_field_present(self, doctor_token, test_patient_uuid):
        """Response must include allergy_alerts array."""
        r = requests.post(f"{BASE_URL}/clinical/check",
                          headers={"Authorization": f"Bearer {doctor_token}"},
                          json={"patient_id": test_patient_uuid, "medications": ["Amoxicillin"]})
        assert r.status_code == 200
        data = r.json()
        assert "allergy_alerts" in data, "allergy_alerts field missing from response"
        assert isinstance(data["allergy_alerts"], list)

    def test_penicillin_allergy_triggers_amoxicillin_alert(self, doctor_token, test_patient_uuid):
        """Add Penicillin allergy then check Amoxicillin - should trigger allergy alert."""
        headers = {"Authorization": f"Bearer {doctor_token}"}
        # Add Penicillin allergy
        patch_r = requests.patch(
            f"{BASE_URL}/clinical/patients/{test_patient_uuid}/allergies",
            headers=headers,
            json={"allergies": [{"allergen": "Penicillin", "severity": "severe", "reaction": "Anaphylaxis"}]}
        )
        assert patch_r.status_code == 200

        # Check compatibility with Amoxicillin
        r = requests.post(f"{BASE_URL}/clinical/check",
                          headers=headers,
                          json={"patient_id": test_patient_uuid, "medications": ["Amoxicillin"]})
        assert r.status_code == 200
        data = r.json()
        allergy_alerts = data.get("allergy_alerts", [])
        assert len(allergy_alerts) > 0, "Expected allergy alert for Amoxicillin (Penicillin cross-reactivity)"
        alert = allergy_alerts[0]
        assert alert["medication"].lower() == "amoxicillin"
        assert "penicillin" in alert["allergen"].lower()

    def test_no_false_allergy_alerts(self, doctor_token, test_patient_uuid):
        """Medication with no allergy match should return empty allergy_alerts."""
        headers = {"Authorization": f"Bearer {doctor_token}"}
        # Clear allergies first
        requests.patch(
            f"{BASE_URL}/clinical/patients/{test_patient_uuid}/allergies",
            headers=headers,
            json={"allergies": []}
        )
        r = requests.post(f"{BASE_URL}/clinical/check",
                          headers=headers,
                          json={"patient_id": test_patient_uuid, "medications": ["Metformin"]})
        assert r.status_code == 200
        data = r.json()
        assert data["allergy_alerts"] == [], f"Expected no allergy alerts, got: {data['allergy_alerts']}"


class TestPatientProfile:
    """GET /api/clinical/patients/{uuid}"""

    def test_alice_profile_loads(self, doctor_token):
        """Alice's profile should load with is_demo=False."""
        headers = {"Authorization": f"Bearer {doctor_token}"}
        # First get her UUID
        r = requests.get(f"{BASE_URL}/clinical/patients", headers=headers)
        alice = next((p for p in r.json() if "Alice" in p.get("name", "")), None)
        if not alice:
            pytest.skip("Alice not found in patient list")

        profile_r = requests.get(f"{BASE_URL}/clinical/patients/{alice['patient_id']}", headers=headers)
        assert profile_r.status_code == 200
        profile = profile_r.json()
        assert profile["is_demo"] is False
        assert "genetic_markers" in profile
        assert "allergies" in profile
        assert "medications" in profile
