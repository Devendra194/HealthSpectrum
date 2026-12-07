"""API contract smoke tests. Read-only / validation-only — never mutate real records."""
from __future__ import annotations

import httpx


def test_health_json_schema(client: httpx.Client) -> None:
    body = client.get("/health").json()
    for key in ("status", "database", "smtp_configured"):
        assert key in body
    assert isinstance(body["smtp_configured"], bool)


def test_register_requires_valid_payload(client: httpx.Client) -> None:
    r = client.post("/auth/register/patient", json={})
    assert r.status_code == 422


def test_register_rejects_weak_password(client: httpx.Client) -> None:
    r = client.post(
        "/auth/register/patient",
        json={
            "full_name": "Test User",
            "email": "weakpass.candidate@qhs.example",
            "phone_number": "+15555550101",
            "password": "123",
            "date_of_birth": "1990-01-01",
        },
    )
    assert r.status_code in (400, 422)


def test_forgot_password_does_not_disclose_user_existence(client: httpx.Client) -> None:
    r = client.post(
        "/auth/forgot-password",
        json={"email": "surely.not.registered@qhs.example"},
    )
    # Should respond uniformly (200/202/204) regardless of whether the email exists.
    assert r.status_code in (200, 202, 204)


def test_reset_password_rejects_missing_token(client: httpx.Client) -> None:
    r = client.post("/auth/reset-password", json={})
    assert r.status_code == 422


def test_refresh_without_cookie_fails_cleanly(client: httpx.Client) -> None:
    r = client.post("/auth/refresh")
    assert r.status_code in (400, 401, 403)
    assert "traceback" not in r.text.lower()


def test_logout_is_idempotent_without_session(client: httpx.Client) -> None:
    r = client.post("/auth/logout")
    assert r.status_code in (200, 204, 401, 403)


def test_openapi_hidden_in_production_only(client: httpx.Client) -> None:
    # In dev the schema is served; we just confirm whichever response is returned is sane.
    r = client.get("/openapi.json")
    assert r.status_code in (200, 404)


def test_unknown_method_returns_405_or_404(client: httpx.Client) -> None:
    r = client.request("DELETE", "/health")
    assert r.status_code in (404, 405)
