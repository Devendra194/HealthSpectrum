"""Clinical alerts: generate, sync, review, dismiss."""
from __future__ import annotations

import uuid
from collections import defaultdict
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import get_db
from deps import require_doctor
from models import AuditLog, Patient, User
from models.alert import ClinicalAlert
from models.clinical import PatientAllergy, PatientGeneticMarker, PatientMedication, PgxRule
from models.prescription import Prescription
from schemas.alert import AlertOut, ReviewRequest, SyncResult
from services.drug_utils import same_family, variants_overlap
from services.care_access import linked_patient_ids

router = APIRouter(prefix="/alerts", tags=["alerts"])

# ── Severity mappings ─────────────────────────────────────────────────────────

_PGX_SEVERITY: dict[str, str] = {
    "contraindicated": "critical",
    "high": "critical",
    "moderate": "warning",
    "low": "info",
    "informational": "info",
}

_ALLERGY_SEVERITY: dict[str, str] = {
    "life_threatening": "critical",
    "severe": "critical",
    "moderate": "warning",
    "mild": "info",
    "unknown": "warning",
}


# ── Helper: build AlertOut ────────────────────────────────────────────────────

async def _to_out(alert: ClinicalAlert, db: AsyncSession, patient_cache: dict) -> AlertOut:
    if alert.patient_id not in patient_cache:
        pat = await db.scalar(select(Patient).where(Patient.id == alert.patient_id))
        usr = await db.scalar(select(User).where(User.id == pat.user_id)) if pat else None
        patient_cache[alert.patient_id] = (pat, usr)
    pat, usr = patient_cache[alert.patient_id]

    reviewer_name: str | None = None
    if alert.reviewed_by:
        rv = await db.scalar(select(User).where(User.id == alert.reviewed_by))
        reviewer_name = rv.full_name if rv else None

    return AlertOut(
        id=str(alert.id),
        patient_id=str(alert.patient_id),
        patient_name=usr.full_name if usr else "Unknown",
        patient_health_id=pat.health_id if pat else "—",
        alert_type=alert.alert_type,
        severity=alert.severity,
        title=alert.title,
        detail=alert.detail,
        medication=alert.medication,
        gene=alert.gene,
        allergen=alert.allergen,
        high_risk_marker=alert.high_risk_marker,
        source=alert.source,
        status=alert.status,
        review_notes=alert.review_notes,
        reviewed_by_name=reviewer_name,
        reviewed_at=alert.reviewed_at.isoformat() if alert.reviewed_at else None,
        created_at=alert.created_at.isoformat(),
    )


# ── Sync logic ─────────────────────────────────────────────────────────────────

async def _sync_alerts(db: AsyncSession, actor_id: uuid.UUID) -> int:
    """Generate new alerts from current patient data. Existing dedup_keys are never duplicated."""

    # 1. Load all PGx rules, grouped by medication (lowercase)
    all_rules = (await db.scalars(select(PgxRule))).all()
    rules_by_med: dict[str, list[PgxRule]] = defaultdict(list)
    for r in all_rules:
        rules_by_med[r.medication.lower().strip()].append(r)

    # 2. Load all patients
    all_patients = (await db.scalars(select(Patient))).all()
    if not all_patients:
        return 0

    # 3. Bulk load clinical data
    all_markers = (await db.scalars(select(PatientGeneticMarker))).all()
    all_allergies = (await db.scalars(select(PatientAllergy))).all()
    # Active medications: PatientMedication + active Prescriptions
    active_meds = (await db.scalars(
        select(PatientMedication).where(PatientMedication.status == "active")
    )).all()
    active_rxs = (await db.scalars(
        select(Prescription).where(Prescription.status == "active")
    )).all()

    # Group by patient
    markers_by_pat: dict[uuid.UUID, list[PatientGeneticMarker]] = defaultdict(list)
    for m in all_markers:
        markers_by_pat[m.patient_id].append(m)

    allergies_by_pat: dict[uuid.UUID, list[PatientAllergy]] = defaultdict(list)
    for a in all_allergies:
        allergies_by_pat[a.patient_id].append(a)

    meds_by_pat: dict[uuid.UUID, list[str]] = defaultdict(list)
    for m in active_meds:
        meds_by_pat[m.patient_id].append(m.medication_name)
    for rx in active_rxs:
        meds_by_pat[rx.patient_id].append(rx.medication_name)

    # 4. Load existing dedup_keys to skip duplicates
    existing_alerts = {a.dedup_key: a for a in (await db.scalars(select(ClinicalAlert))).all()}
    existing_keys: set[str] = set(existing_alerts)
    current_keys: set[str] = set()

    new_alerts: list[ClinicalAlert] = []

    for pat in all_patients:
        pid = pat.id
        markers = {m.gene.upper(): m.variant for m in markers_by_pat[pid]}
        allergies = allergies_by_pat[pid]
        med_names = list(dict.fromkeys(meds_by_pat[pid]))  # deduplicated names

        for med_name in med_names:
            med_lower = med_name.lower().strip()

            # ── Allergy–drug screening ─────────────────────────────────────
            for allergy in allergies:
                if same_family(med_name, allergy.allergen):
                    key = f"allergy|{pid}|{allergy.allergen.lower().strip()}|{med_lower}"
                    current_keys.add(key)
                    if key not in existing_keys:
                        severity = _ALLERGY_SEVERITY.get(allergy.severity, "warning")
                        detail = (
                            f"Patient has a documented {allergy.severity} allergy to "
                            f"{allergy.allergen}."
                        )
                        if allergy.reaction:
                            detail += f" Documented reaction: {allergy.reaction}."
                        new_alerts.append(ClinicalAlert(
                            id=uuid.uuid4(),
                            patient_id=pid,
                            alert_type="allergy_drug",
                            severity=severity,
                            title=f"Allergy conflict: {allergy.allergen} \u2715 {med_name}",
                            detail=detail,
                            medication=med_name,
                            allergen=allergy.allergen,
                            source="Allergy record",
                            dedup_key=key,
                        ))
                        existing_keys.add(key)

            # ── PGx gene–drug screening ────────────────────────────────────
            if med_lower in rules_by_med:
                for rule in rules_by_med[med_lower]:
                    gene_key = rule.gene.upper()
                    if gene_key not in markers:
                        continue  # patient doesn't have this gene on record
                    patient_variant = markers[gene_key]
                    if not variants_overlap(patient_variant, rule.high_risk_marker):
                        continue  # variant doesn't match high-risk marker
                    key = f"pgx|{pid}|{rule.id}"
                    current_keys.add(key)
                    if key not in existing_keys:
                        severity = _PGX_SEVERITY.get(rule.risk_level, "warning")
                        new_alerts.append(ClinicalAlert(
                            id=uuid.uuid4(),
                            patient_id=pid,
                            alert_type="pgx_gene_drug",
                            severity=severity,
                            title=f"{rule.gene} \u00d7 {med_name}: {rule.risk_level.upper()}",
                            detail=rule.alert_action,
                            medication=med_name,
                            gene=rule.gene,
                            high_risk_marker=rule.high_risk_marker,
                            source=rule.source,
                            dedup_key=key,
                        ))
                        existing_keys.add(key)

    # Resolve active alerts whose trigger no longer exists; re-open resolved ones that match again.
    changed = False
    for key, alert in existing_alerts.items():
        if alert.status == "active" and key not in current_keys:
            alert.status, changed = "resolved", True
        elif alert.status == "resolved" and key in current_keys:
            alert.status, changed = "active", True

    for alert in new_alerts:
        db.add(alert)
    if new_alerts or changed:
        await db.commit()

    return len(new_alerts)


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.post("/sync", response_model=SyncResult)
async def sync_alerts(
    db: AsyncSession = Depends(get_db),
    doctor: User = Depends(require_doctor),
):
    new_count = await _sync_alerts(db, doctor.id)
    total_active = await db.scalar(
        select(func.count()).select_from(ClinicalAlert).where(ClinicalAlert.status == "active")
    ) or 0
    return SyncResult(
        new_alerts=new_count,
        total_active=total_active,
        message=f"Sync complete. {new_count} new alert(s) generated.",
    )


@router.get("", response_model=list[AlertOut])
async def list_alerts(
    severity: str | None = Query(None),
    status: str | None = Query(None),
    alert_type: str | None = Query(None),
    patient_id: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
    doctor: User = Depends(require_doctor),
):
    # Auto-sync on every list request (fast when no new data)
    await _sync_alerts(db, doctor.id)

    q = select(ClinicalAlert).order_by(
        ClinicalAlert.severity.in_(["critical"]).desc(),
        ClinicalAlert.created_at.desc(),
    )
    q = q.where(ClinicalAlert.patient_id.in_(linked_patient_ids(doctor.id)))
    if severity:
        q = q.where(ClinicalAlert.severity == severity)
    if status:
        q = q.where(ClinicalAlert.status == status)
    else:
        # Default: exclude dismissed
        q = q.where(ClinicalAlert.status.notin_(["dismissed", "resolved"]))
    if alert_type:
        q = q.where(ClinicalAlert.alert_type == alert_type)
    if patient_id:
        try:
            pid = uuid.UUID(patient_id)
            q = q.where(ClinicalAlert.patient_id == pid)
        except ValueError:
            pass

    alerts = (await db.scalars(q)).all()
    patient_cache: dict = {}
    return [await _to_out(a, db, patient_cache) for a in alerts]


@router.get("/pgx-queue", response_model=list[AlertOut])
async def pgx_queue(
    severity: str | None = Query(None),
    status: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
    doctor: User = Depends(require_doctor),
):
    await _sync_alerts(db, doctor.id)

    q = (
        select(ClinicalAlert)
        .where(ClinicalAlert.alert_type == "pgx_gene_drug", ClinicalAlert.patient_id.in_(linked_patient_ids(doctor.id)))
        .order_by(ClinicalAlert.severity.in_(["critical"]).desc(), ClinicalAlert.created_at.desc())
    )
    if severity:
        q = q.where(ClinicalAlert.severity == severity)
    if status:
        q = q.where(ClinicalAlert.status == status)
    else:
        q = q.where(ClinicalAlert.status.notin_(["dismissed", "resolved"]))

    alerts = (await db.scalars(q)).all()
    patient_cache: dict = {}
    return [await _to_out(a, db, patient_cache) for a in alerts]


@router.patch("/{alert_id}/review", response_model=AlertOut)
async def review_alert(
    alert_id: str,
    body: ReviewRequest,
    db: AsyncSession = Depends(get_db),
    doctor: User = Depends(require_doctor),
):
    alert = await db.scalar(select(ClinicalAlert).where(ClinicalAlert.id == uuid.UUID(alert_id)))
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found")

    alert.status = "reviewed"
    alert.review_notes = body.notes
    alert.reviewed_by = doctor.id
    alert.reviewed_at = datetime.now(timezone.utc)
    await db.commit()

    # Audit log
    db.add(AuditLog(
        id=uuid.uuid4(),
        user_id=doctor.id,
        event_type="alert_reviewed",
        event_description=f"Doctor reviewed alert {alert_id}: {alert.title}",
        actor_email=doctor.email,
        actor_role="doctor",
        reason=body.notes or "",
    ))
    await db.commit()

    return await _to_out(alert, db, {})


@router.patch("/{alert_id}/dismiss", response_model=AlertOut)
async def dismiss_alert(
    alert_id: str,
    body: ReviewRequest,
    db: AsyncSession = Depends(get_db),
    doctor: User = Depends(require_doctor),
):
    alert = await db.scalar(select(ClinicalAlert).where(ClinicalAlert.id == uuid.UUID(alert_id)))
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found")

    alert.status = "dismissed"
    alert.review_notes = body.notes
    alert.reviewed_by = doctor.id
    alert.reviewed_at = datetime.now(timezone.utc)
    await db.commit()

    db.add(AuditLog(
        id=uuid.uuid4(),
        user_id=doctor.id,
        event_type="alert_dismissed",
        event_description=f"Doctor dismissed alert {alert_id}: {alert.title}",
        actor_email=doctor.email,
        actor_role="doctor",
        reason=body.notes or "",
    ))
    await db.commit()

    return await _to_out(alert, db, {})
