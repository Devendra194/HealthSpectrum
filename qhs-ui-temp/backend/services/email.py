"""Transactional email via Emergent managed email (Resend). Server-side templates only."""
import ipaddress
import logging
import re
from html import escape
from html.parser import HTMLParser
from urllib.parse import urlparse

import httpx

from core.config import settings

logger = logging.getLogger(__name__)

# Emergent managed email proxy — a constant so it survives deployment.
EMAIL_BASE_URL = "https://integrations.emergentagent.com"

_SHORTENERS = ("bit.ly", "tinyurl.com", "t.co", "is.gd", "cutt.ly", "goo.gl", "rebrand.ly")
_CRED_ASK = ("reply with your password", "reply with the code", "send your password", "cvv",
             "send us your password", "enter your password below", "confirm your card number",
             "your full card number", "seed phrase", "recovery phrase", "verify your card",
             "social security number", "confirm your bank details")
_HOSTISH = re.compile(r"\b(?:https?://)?((?:[a-z0-9-]+\.)+[a-z]{2,})", re.I)


def _host_ok(host: str) -> bool:
    if not host or "xn--" in host:
        return False
    try:
        ipaddress.ip_address(host)
        return False
    except ValueError:
        pass
    return not any(host == s or host.endswith("." + s) for s in _SHORTENERS)


def _same_site(shown: str, real: str) -> bool:
    return shown == real or real.endswith("." + shown) or shown.endswith("." + real)


class _EmailScan(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags, self.urls, self.anchors = set(), [], []
        self._href, self._text = None, []

    def handle_starttag(self, tag, attrs):
        self.tags.add(tag.lower())
        self.urls += [v for k, v in attrs if k.lower() in ("href", "src") and v]
        if tag.lower() == "a":
            self._href = dict((k.lower(), v) for k, v in attrs).get("href")
            self._text = []

    def handle_data(self, data):
        if self._href is not None:
            self._text.append(data)

    def handle_endtag(self, tag):
        if tag.lower() == "a" and self._href is not None:
            self.anchors.append((self._href, "".join(self._text)))
            self._href, self._text = None, []


def _assert_safe_email(subject: str, html: str) -> None:
    scan = _EmailScan()
    scan.feed(html)
    if scan.tags & {"form", "input", "textarea", "select"}:
        raise ValueError("No forms or input fields in email (G2)")
    body = f"{subject}\n{html}".lower()
    for p in _CRED_ASK:
        if p in body:
            raise ValueError(f"Email asks the recipient for credentials: {p!r} (G2)")
    for url in scan.urls:
        low = url.strip().lower()
        if low.startswith(("mailto:", "tel:", "cid:", "#")):
            continue
        if not low.startswith("https://"):
            raise ValueError(f"Email links/assets must be absolute https: {url!r} (G3)")
        host = urlparse(low).hostname or ""
        if not _host_ok(host) or urlparse(low).username is not None:
            raise ValueError(f"Shortened, numeric-host or credential-bearing URL: {url!r} (G3)")
    for href, text in scan.anchors:
        real = urlparse(href.strip().lower()).hostname or ""
        if not real:
            continue
        for m in _HOSTISH.finditer(text):
            if not _same_site(m.group(1).lower(), real):
                raise ValueError(f"Anchor text {m.group(1)!r} != real link host {real!r} (G3)")


async def send_email(*, to: str, subject: str, html: str) -> str | None:
    """Best-effort send. Returns the provider id, or None on failure (logged, never raised)."""
    _assert_safe_email(subject, html)
    if not settings.EMERGENT_EMAIL_KEY:
        logger.warning("EMERGENT_EMAIL_KEY not configured; email not sent")
        return None
    payload = {"to": [to], "subject": subject, "html": html, "from_name": settings.EMAIL_FROM_NAME}
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(
                f"{EMAIL_BASE_URL}/api/v1/email/send",
                headers={"X-Email-Key": settings.EMERGENT_EMAIL_KEY},
                json=payload,
            )
        resp.raise_for_status()
        return resp.json().get("id")
    except httpx.HTTPStatusError as e:
        try:
            body = e.response.json()
        except ValueError:
            body = {}
        if body.get("code") in ("insufficient_credits", "integration_disabled", "daily_limit_reached"):
            logger.warning("Email paused: %s (%s): %s", body.get("code"), e.response.status_code, body.get("message", ""))
        else:
            logger.error("Email send failed: %s %s", e.response.status_code, e.response.text)
    except Exception as e:  # noqa: BLE001
        logger.error("Email send error: %s", e)
    return None


def password_reset_email(full_name: str, reset_url: str, expires_minutes: int) -> tuple[str, str]:
    brand = escape(settings.EMAIL_FROM_NAME)
    subject = f"Reset your {settings.EMAIL_FROM_NAME} password"
    html = (
        '<table role="presentation" width="100%" style="background:#F4F7FA;padding:24px 0">'
        '<tr><td align="center">'
        '<table role="presentation" width="560" style="background:#FFFFFF;border-radius:12px;'
        'border:1px solid #D9E2EC;font-family:Arial,sans-serif;color:#102A43">'
        f'<tr><td style="padding:28px 32px 8px;font-size:20px;font-weight:bold;color:#0B1F33">{brand}</td></tr>'
        f'<tr><td style="padding:8px 32px;font-size:15px;line-height:1.6">Hi {escape(full_name)},</td></tr>'
        '<tr><td style="padding:8px 32px;font-size:15px;line-height:1.6">We received a request to reset '
        f'the password for your account. This link expires in {expires_minutes} minutes and can be used once.</td></tr>'
        '<tr><td style="padding:16px 32px">'
        f'<a href="{escape(reset_url, quote=True)}" style="display:inline-block;background:#087E8B;color:#FFFFFF;'
        'text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:bold">Reset password</a></td></tr>'
        '<tr><td style="padding:8px 32px 28px;font-size:12px;color:#627D98;line-height:1.5">'
        "If you did not request this, you can ignore this email; your password will not change. "
        f"Sent by {brand}. We never ask for your password or card details by email.</td></tr>"
        "</table></td></tr></table>"
    )
    return subject, html
