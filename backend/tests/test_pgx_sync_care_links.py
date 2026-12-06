# Iteration 7: PGx queue sync on genetics change, Add Patient (Health ID + consent care links), care-request approve/decline
import os
import subprocess

import pytest
import requests

API = "http://localhost:3000/api"  # Vite proxies /api to backend (no public URL in frontend/.env)
PW = "QhsDemo#2026"
DEMO_PID = "e3adc731-5a56-4118-99f7-ab1d6574a5df"
NEW_HID = "QHS-00120"
NEW_PID = "a690a638-121d-47e5-ae44-0a53af1607c7"


def _login(email, role):
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": PW, "role": role}, timeout=30)
    assert r.status_code == 200, r.text
    s = requests.Session()
    s.headers["Authorization"] = f"Bearer {r.json()['access_token']}"
    return s


def _psql(sql):
    env = dict(os.environ, PGPASSWORD="qhs_local_pw")
    return subprocess.run(["psql", "-h", "localhost", "-U", "qhs_app", "qhs", "-tAc", sql],
                          capture_output=True, text=True, env=env).stdout.strip()


@pytest.fixture(scope="module")
def doc():
    return _login("demo.doctor@qhs.example", "doctor")


@pytest.fixture(scope="module")
def pat_new():
    return _login("new.patient@qhs.example", "patient")


def _clop_alerts(doc, path="/alerts/pgx-queue", **params):
    r = doc.get(f"{API}{path}", params=params)
    assert r.status_code == 200, r.text
    return [a for a in r.json() if a["patient_id"] == DEMO_PID and (a.get("medication") or "").lower() == "clopidogrel"]


# PGx sync: genetics change resolves / reactivates alert without duplicates
class TestPgxSync:
    def test_resolve_and_reactivate(self, doc):
        prof = doc.get(f"{API}/clinical/patients/{DEMO_PID}").json()
        orig = [{"gene": m["gene"], "variant": m["variant"], "phenotype": m.get("phenotype"), "notes": m.get("notes")}
                for m in prof["genetic_markers"]]
        try:
            assert len(_clop_alerts(doc)) == 1
            r = doc.patch(f"{API}/clinical/patients/{DEMO_PID}/genetics",
                          json={"markers": [{"gene": "CYP2C19", "variant": "*1/*1", "phenotype": "Normal metabolizer"}]})
            assert r.status_code == 200, r.text
            assert _clop_alerts(doc) == []
            assert _clop_alerts(doc, "/alerts") == []
            res = _clop_alerts(doc, status="resolved")
            assert len(res) == 1
            r = doc.patch(f"{API}/clinical/patients/{DEMO_PID}/genetics",
                          json={"markers": [{"gene": "CYP2C19", "variant": "*2/*2", "phenotype": "Poor metabolizer"}]})
            assert r.status_code == 200
            q = _clop_alerts(doc)
            assert len(q) == 1 and q[0]["status"] == "active" and q[0]["id"] == res[0]["id"]
            assert len(_clop_alerts(doc, "/alerts")) == 1
            # repeated sync never duplicates
            doc.post(f"{API}/alerts/sync")
            assert len(_clop_alerts(doc, "/alerts")) == 1
        finally:
            doc.patch(f"{API}/clinical/patients/{DEMO_PID}/genetics", json={"markers": orig})


# Add Patient: lookup + link requests + consent
class TestAddPatient:
    def test_lookup_unknown(self, doc):
        r = doc.get(f"{API}/clinical/link-lookup", params={"health_id": "QHS-99999"})
        assert r.status_code == 404

    def test_lookup_linked(self, doc):
        r = doc.get(f"{API}/clinical/link-lookup", params={"health_id": "qhs-00100"})
        assert r.status_code == 200 and r.json()["link_status"] == "approved"
        r2 = doc.post(f"{API}/clinical/link-requests", json={"health_id": "QHS-00100"})
        assert r2.status_code == 409

    def test_unlinked_not_accessible(self, doc):
        ids = [p["patient_id"] for p in doc.get(f"{API}/clinical/patients").json()]
        assert NEW_PID not in ids
        assert doc.get(f"{API}/clinical/patients/{NEW_PID}").status_code == 404
        assert doc.patch(f"{API}/clinical/patients/{NEW_PID}/genetics", json={"markers": []}).status_code == 404

    def test_unlinked_other_doctor_endpoints(self, doc):
        """Consent should also gate prescriptions / medicine schedule / compatibility check."""
        res = {
            "rx_list": doc.get(f"{API}/prescriptions/patients/{NEW_PID}").status_code,
            "schedule": doc.get(f"{API}/medicine-schedule/patients/{NEW_PID}").status_code,
            "check": doc.post(f"{API}/clinical/check", json={"patient_id": NEW_PID, "medications": ["Clopidogrel"]}).status_code,
        }
        print("UNLINKED ACCESS:", res)
        assert all(v in (403, 404) for v in res.values()), res

    def test_request_decline_rerequest_approve(self, doc, pat_new):
        r1 = doc.post(f"{API}/clinical/link-requests", json={"health_id": NEW_HID})
        assert r1.status_code == 200 and r1.json()["status"] == "pending"
        lid = r1.json()["id"]
        try:
            r2 = doc.post(f"{API}/clinical/link-requests", json={"health_id": NEW_HID.lower()})
            assert r2.json()["id"] == lid
            assert _psql(f"select count(*) from care_links where patient_id='{NEW_PID}'") == "1"
            reqs = doc.get(f"{API}/clinical/link-requests").json()
            assert [x for x in reqs if x["id"] == lid][0]["status"] == "pending"
            pr = pat_new.get(f"{API}/patient/care-requests").json()
            assert any(x["id"] == lid for x in pr)
            # decline
            d = pat_new.post(f"{API}/patient/care-requests/{lid}", json={"approve": False})
            assert d.status_code == 200 and d.json()["status"] == "declined"
            assert pat_new.post(f"{API}/patient/care-requests/{lid}", json={"approve": True}).status_code == 404
            assert doc.get(f"{API}/clinical/link-lookup", params={"health_id": NEW_HID}).json()["link_status"] == "declined"
            assert doc.get(f"{API}/clinical/patients/{NEW_PID}").status_code == 404
            # re-request
            r3 = doc.post(f"{API}/clinical/link-requests", json={"health_id": NEW_HID})
            assert r3.status_code == 200 and r3.json()["id"] == lid and r3.json()["status"] == "pending"
            # approve
            a = pat_new.post(f"{API}/patient/care-requests/{lid}", json={"approve": True})
            assert a.status_code == 200 and a.json()["status"] == "approved"
            rows = doc.get(f"{API}/clinical/patients").json()
            assert any(p["patient_id"] == NEW_PID and p["name"] == "Meera Unlinked" for p in rows)
            assert doc.get(f"{API}/clinical/patients/{NEW_PID}").status_code == 200
            assert pat_new.get(f"{API}/patient/care-requests").json() == []
        finally:
            # cleanup: remove the care link this test created (restore unlinked state)
            _psql(f"delete from care_links where id='{lid}'")

    def test_patient_cannot_respond_to_others_request(self, doc):
        pat_demo = _login("demo.patient@qhs.example", "patient")
        r = pat_demo.post(f"{API}/patient/care-requests/8200987d-0e3a-4b68-9475-293eebec4784", json={"approve": False})
        assert r.status_code == 404
        assert pat_demo.post(f"{API}/patient/care-requests/not-a-uuid", json={"approve": True}).status_code == 404
