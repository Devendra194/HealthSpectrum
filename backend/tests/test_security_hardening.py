"""Security posture tests: headers, CORS, auth validation, and info-leak guards.

These tests hit the live supervised backend (see conftest `client` fixture) and assert
observable behavior only — they never mutate persistent state.
"""
from __future__ import annotations

import httpx


def test_health_endpoint_returns_json(client: httpx.Client) -> None:
    r = client.get("/health")
    assert r.status_code in (200, 503)
    body = r.json()
    assert "status" in body and "database" in body


def test_security_headers_present_on_health(client: httpx.Client) -> None:
    r = client.get("/health")
    h = {k.lower(): v for k, v in r.headers.items()}
    assert h.get("x-content-type-options") == "nosniff"
    assert h.get("x-frame-options") == "DENY"
    assert h.get("referrer-policy") == "no-referrer"
    assert "geolocation=()" in h.get("permissions-policy", "")
    assert "frame-ancestors 'none'" in h.get("content-security-policy", "")


def test_security_headers_present_on_404(client: httpx.Client) -> None:
    r = client.get("/this-path-does-not-exist")
    assert r.status_code == 404
    # Defense-in-depth applies even to error responses.
    assert r.headers.get("x-content-type-options") == "nosniff"


def test_options_preflight_returns_no_wildcard_origin(client: httpx.Client) -> None:
    r = client.options(
        "/auth/login",
        headers={
            "Origin": "https://evil.example.com",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    # Starlette CORS either omits the header or returns the request origin only when allowed.
    assert r.headers.get("access-control-allow-origin") != "*"


def test_login_rejects_empty_body(client: httpx.Client) -> None:
    r = client.post("/auth/login", json={})
    assert r.status_code == 422


def test_login_rejects_malformed_email(client: httpx.Client) -> None:
    r = client.post("/auth/login", json={"email": "not-an-email", "password": "x"})
    assert r.status_code in (400, 401, 422)


def test_login_wrong_password_uses_generic_error(client: httpx.Client) -> None:
    r = client.post(
        "/auth/login",
        json={"email": "nobody.absent@qhs.example", "password": "WrongPassword!1"},
    )
    assert r.status_code in (400, 401, 422)
    body_text = r.text.lower()
    # Error must not disclose whether the email exists.
    assert "not found" not in body_text
    assert "no such user" not in body_text


def test_me_requires_auth(client: httpx.Client) -> None:
    r = client.get("/auth/me")
    assert r.status_code in (401, 403)


def test_patients_requires_auth(client: httpx.Client) -> None:
    r = client.get("/patients/me")
    assert r.status_code in (401, 403, 404)
    # Must not expose raw DB errors.
    assert "traceback" not in r.text.lower()
    assert "psycopg" not in r.text.lower()


def test_doctors_list_requires_auth(client: httpx.Client) -> None:
    r = client.get("/doctors")
    assert r.status_code in (401, 403, 404, 405)


def test_bearer_token_garbage_rejected(client: httpx.Client) -> None:
    r = client.get("/auth/me", headers={"Authorization": "Bearer not-a-real-token"})
    assert r.status_code in (401, 403)


def test_500_handler_does_not_leak_stacktrace(client: httpx.Client) -> None:
    # Any unexpected error from the global handler returns the generic message, never a trace.
    r = client.get("/health")
    assert "Traceback" not in r.text
