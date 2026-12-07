"""Clinical alerts: generate, sync, review, dismiss."""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from pymongo.errors import BulkWriteError

from core.database import get_db
from deps import require_doctor
from models import AuditLog, User
from models.alert import ClinicalAlert
from models.clinical import PatientAllergy, PatientGeneticMarker, PatientMedication, PgxRule
from models.prescription import Prescription
from schemas.alert import AlertOut, ReviewRequest, SyncResult
from services.drug_utils import same_family, variants_overlap
from services.care_access import get_patient_user, linked_patient_ids

router = APIRouter(prefix="/alerts", tags=["alerts"])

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


async def _to_out(alert: ClinicalAlert, db, patient_cache: dict) -> AlertOut:
    if alert.patient_id not in patient_cache:
        patient_cache[alert.patient_id] = await get_patient_user(db, alert.patient_id)
    usr = patient_cache[alert.patient_id]

    reviewer_name: str | None = None
    if alert.reviewed_by:
        rv = await User.get(db, alert.reviewed_by)
        reviewer_name = rv.full_name if rv else None

    return AlertOut(
        id=alert.id,
        patient_id=alert.patient_id,
        patient_name=usr.full_name if usr else "Unknown",
        patient_health_id=usr.patient.health_id if usr else "—",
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


async def _sync_alerts(db, actor_id: str) -> int:
    """Generate new alerts from current patient data. Existing dedup_keys are never duplicated."""
    rules_by_med: dict[str, list[PgxRule]] = defaultdict(list)
    for r in await PgxRule.find(db):
        rules_by_med[r.medication.lower().strip()].append(r)

    patient_ids = [d["patient"]["id"] async for d in User.col(db).find({"patient.id": {"$exists": True}}, {"patient.id": 1})]
    if not patient_ids:
        return 0

    markers_by_pat: dict[str, list[PatientGeneticMarker]] = defaultdict(list)
    for m in await PatientGeneticMarker.find(db):
        markers_by_pat[m.patient_id].append(m)
    allergies_by_pat: dict[str, list[PatientAllergy]] = defaultdict(list)
    for a in await PatientAllergy.find(db):
        allergies_by_pat[a.patient_id].append(a)
    # Active medications: PatientMedication + active Prescriptions
    meds_by_pat: dict[str, list[str]] = defaultdict(list)
    for m in await PatientMedication.find(db, {"status": "active"}):
        meds_by_pat[m.patient_id].append(m.medication_name)
    for rx in await Prescription.find(db, {"status": "active"}):
        meds_by_pat[rx.patient_id].append(rx.medication_name)

    existing_alerts = {a.dedup_key: a for a in await ClinicalAlert.find(db)}
    existing_keys: set[str] = set(existing_alerts)
    current_keys: set[str] = set()
    new_alerts: list[ClinicalAlert] = []

    for pid in patient_ids:
        markers = {m.gene.upper(): m.variant for m in markers_by_pat[pid]}
        allergies = allergies_by_pat[pid]
        for med_name in dict.fromkeys(meds_by_pat[pid]):
            med_lower = med_name.lower().strip()

            for allergy in allergies:
                if same_family(med_name, allergy.allergen):
                    key = f"allergy|{pid}|{allergy.allergen.lower().strip()}|{med_lower}"
                    current_keys.add(key)
                    if key not in existing_keys:
                        detail = f"Patient has a documented {allergy.severity} allergy to {allergy.allergen}."
                        if allergy.reaction:
                            detail += f" Documented reaction: {allergy.reaction}."
                        new_alerts.append(ClinicalAlert(
                            patient_id=pid, alert_type="allergy_drug",
                            severity=_ALLERGY_SEVERITY.get(allergy.severity, "warning"),
                            title=f"Allergy conflict: {allergy.allergen} \u2715 {med_name}",
                            detail=detail, medication=med_name, allergen=allergy.allergen,
                            source="Allergy record", dedup_key=key,
                        ))
                        existing_keys.add(key)

            for rule in rules_by_med.get(med_lower, []):
                gene_key = rule.gene.upper()
                if gene_key not in markers or not variants_overlap(markers[gene_key], rule.high_risk_marker):
                    continue
                key = f"pgx|{pid}|{rule.id}"
                current_keys.add(key)
                if key not in existing_keys:
                    new_alerts.append(ClinicalAlert(
                        patient_id=pid, alert_type="pgx_gene_drug",
                        severity=_PGX_SEVERITY.get(rule.risk_level, "warning"),
                        title=f"{rule.gene} \u00d7 {med_name}: {rule.risk_level.upper()}",
                        detail=rule.alert_action, medication=med_name, gene=rule.gene,
                        high_risk_marker=rule.high_risk_marker, source=rule.source, dedup_key=key,
                    ))
                    existing_keys.add(key)

    # Resolve active alerts whose trigger no longer exists; re-open resolved ones that match again.
    for key, alert in existing_alerts.items():
        if alert.status == "active" and key not in current_keys:
            await ClinicalAlert.col(db).update_one({"_id": alert.id}, {"$set": {"status": "resolved"}})
        elif alert.status == "resolved" and key in current_keys:
            await ClinicalAlert.col(db).update_one({"_id": alert.id}, {"$set": {"status": "active"}})

    if new_alerts:
        try:
            await ClinicalAlert.col(db).insert_many([a.to_mongo() for a in new_alerts], ordered=False)
        except BulkWriteError:
            pass  # a concurrent sync inserted the same dedup_key
    return len(new_alerts)


def _sorted(alerts: list[ClinicalAlert]) -> list[ClinicalAlert]:
    alerts = sorted(alerts, key=lambda a: a.created_at, reverse=True)
    return sorted(alerts, key=lambda a: a.severity != "critical")


def _status_filter(status: str | None):
    return status if status else {"$nin": ["dismissed", "resolved"]}


@router.post("/sync", response_model=SyncResult)
async def sync_alerts(db=Depends(get_db), doctor: User = Depends(require_doctor)):
    new_count = await _sync_alerts(db, doctor.id)
    total_active = await ClinicalAlert.count(db, {"status": "active"})
    return SyncResult(new_alerts=new_count, total_active=total_active,
                      message=f"Sync complete. {new_count} new alert(s) generated.")


@router.get("", response_model=list[AlertOut])
async def list_alerts(
    severity: str | None = Query(None),
    status: str | None = Query(None),
    alert_type: str | None = Query(None),
    patient_id: str | None = Query(None),
    db=Depends(get_db),
    doctor: User = Depends(require_doctor),
):
    await _sync_alerts(db, doctor.id)
    scope = await linked_patient_ids(db, doctor.id)
    pids = scope if not patient_id else ([patient_id] if patient_id in scope else [])
    q: dict = {"patient_id": {"$in": pids}, "status": _status_filter(status)}
    if severity:
        q["severity"] = severity
    if alert_type:
        q["alert_type"] = alert_type
    alerts = _sorted(await ClinicalAlert.find(db, q))
    cache: dict = {}
    return [await _to_out(a, db, cache) for a in alerts]


@router.get("/pgx-queue", response_model=list[AlertOut])
async def pgx_queue(
    severity: str | None = Query(None),
    status: str | None = Query(None),
    db=Depends(get_db),
    doctor: User = Depends(require_doctor),
):
    await _sync_alerts(db, doctor.id)
    q: dict = {"alert_type": "pgx_gene_drug", "patient_id": {"$in": await linked_patient_ids(db, doctor.id)},
               "status": _status_filter(status)}
    if severity:
        q["severity"] = severity
    alerts = _sorted(await ClinicalAlert.find(db, q))
    cache: dict = {}
    return [await _to_out(a, db, cache) for a in alerts]


async def _decide(db, alert_id: str, body: ReviewRequest, doctor: User, new_status: str, verb: str) -> AlertOut:
    alert = await ClinicalAlert.get(db, alert_id)
    if not alert or alert.patient_id not in await linked_patient_ids(db, doctor.id):
        raise HTTPException(status_code=404, detail="Alert not found")
    alert.status = new_status
    alert.review_notes = body.notes
    alert.reviewed_by = doctor.id
    alert.reviewed_at = datetime.now(timezone.utc)
    await alert.save(db)
    await AuditLog(
        user_id=doctor.id,
        event_type=f"alert_{new_status}",
        event_description=f"Doctor {verb} alert {alert_id}: {alert.title}",
        actor_email=doctor.email,
        actor_role="doctor",
        reason=body.notes or "",
    ).insert(db)
    return await _to_out(alert, db, {})


@router.patch("/{alert_id}/review", response_model=AlertOut)
async def review_alert(alert_id: str, body: ReviewRequest, db=Depends(get_db), doctor: User = Depends(require_doctor)):
    return await _decide(db, alert_id, body, doctor, "reviewed", "reviewed")


@router.patch("/{alert_id}/dismiss", response_model=AlertOut)
async def dismiss_alert(alert_id: str, body: ReviewRequest, db=Depends(get_db), doctor: User = Depends(require_doctor)):
    return await _decide(db, alert_id, body, doctor, "dismissed", "dismissed")
