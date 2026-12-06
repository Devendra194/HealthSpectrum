"""Transactional email over configurable SMTP. Never raises; returns whether the message was accepted."""
import asyncio
import logging
import smtplib
import ssl
from email.message import EmailMessage
from html import escape

from core.config import settings

logger = logging.getLogger(__name__)


def _send_sync(to: str, subject: str, text: str, html: str) -> None:
    msg = EmailMessage()
    msg["From"] = settings.SMTP_FROM_EMAIL
    msg["To"] = to
    msg["Subject"] = subject
    msg.set_content(text)
    msg.add_alternative(html, subtype="html")
    ctx = ssl.create_default_context()
    if settings.SMTP_PORT == 465:
        server = smtplib.SMTP_SSL(settings.SMTP_HOST, settings.SMTP_PORT, context=ctx, timeout=20)
    else:
        server = smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=20)
        if settings.SMTP_USE_TLS:
            server.starttls(context=ctx)
    with server:
        if settings.SMTP_USERNAME:
            server.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
        server.send_message(msg)


async def send_email(to: str, subject: str, text: str, html: str) -> bool:
    if not settings.smtp_configured:
        logger.warning("SMTP is not configured (SMTP_HOST/SMTP_PORT/SMTP_FROM_EMAIL); email NOT sent")
        return False
    try:
        await asyncio.to_thread(_send_sync, to, subject, text, html)
        logger.info("Transactional email sent")
        return True
    except Exception as e:  # noqa: BLE001
        logger.error("SMTP send failed: %s", type(e).__name__)
        return False


async def send_password_reset(to: str, full_name: str, url: str, minutes: int) -> bool:
    subject = "Reset your Quick Health Spectrum password"
    text = (
        f"Hi {full_name},\n\nUse this link to reset your QHS password. It expires in {minutes} minutes "
        f"and works once:\n{url}\n\nIf you did not request this, ignore this email."
    )
    html = (
        '<div style="font-family:Arial,sans-serif;color:#102A43;max-width:560px">'
        '<h2 style="color:#0B1F33">Quick Health Spectrum</h2>'
        f"<p>Hi {escape(full_name)},</p>"
        f"<p>We received a request to reset your password. This link expires in {minutes} minutes and can be used once.</p>"
        f'<p><a href="{escape(url, quote=True)}" style="background:#087E8B;color:#fff;padding:12px 22px;'
        'border-radius:8px;text-decoration:none;font-weight:bold">Reset password</a></p>'
        '<p style="font-size:12px;color:#627D98">If you did not request this, you can ignore this email.</p></div>'
    )
    return await send_email(to, subject, text, html)
