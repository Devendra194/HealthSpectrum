"""Clinical endpoints: patient profiles, genetic markers, allergies, medications, OCR, compatibility."""
from __future__ import annotations

import io
import logging
import re
from datetime import date, datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, Field

from core.database import get_db
from deps import require_doctor
from models import Patient, User
from models.care_link import CareLink
from models.clinical import PatientAllergy, PatientGeneticMarker, PatientMedication, PgxRule
from schemas.clinical import (
    AllergyAlert,
    AllergyOut,
    CompatibilityAlert,
    CompatibilityRequest,
    CompatibilityResult,
    GeneticMarkerOut,
    MedicationOut,
    OcrMarker,
    OcrResult,
    PatientListRow,
    PatientProfileOut,
    SaveAllergiesRequest,
    SaveGeneticsRequest,
    SaveMedicationsRequest,
)

from routers.alerts import _sync_alerts  # noqa: E402
from services.audit_service import record_audit  # noqa: E402
from services.care_access import genetic_counts, get_patient_user, is_linked, linked_patient_ids  # noqa: E402

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/clinical", tags=["clinical"])


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _age(dob: date | None) -> int:
    if not dob:
        return 0
    today = date.today()
    return today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))


async def _get_patient_user(db, patient_id: str, doctor: User | None = None) -> User | None:
    if doctor is not None and not await is_linked(db, doctor.id, patient_id):
        return None
    return await get_patient_user(db, patient_id)


async def _get_real_patient(db, patient_id: str, doctor: User | None = None) -> Patient | None:
    usr = await _get_patient_user(db, patient_id, doctor)
    return usr.patient if usr else None


async def _build_profile(db, pat: Patient, user: User) -> PatientProfileOut:
    markers = await PatientGeneticMarker.find(db, {"patient_id": pat.id})
    allergies = await PatientAllergy.find(db, {"patient_id": pat.id})
    meds = await PatientMedication.find(db, {"patient_id": pat.id})

    gender_raw = (pat.gender or "").lower()
    return PatientProfileOut(
        patient_id=pat.id,
        health_id=pat.health_id,
        name=user.full_name,
        age=_age(pat.date_of_birth),
        sex="F" if gender_raw.startswith("f") else "M",
        email=user.email,
        phone=user.phone_number,
        blood_group=pat.blood_group,
        date_of_birth=pat.date_of_birth.isoformat() if pat.date_of_birth else None,
        city=pat.city,
        state=pat.state,
        conditions=[],
        genetic_status="Complete" if markers else "Not tested",
        risk_status="Low",
        is_demo=False,
        genetic_markers=[GeneticMarkerOut.model_validate(m) for m in markers],
        allergies=[AllergyOut.model_validate(a) for a in allergies],
        medications=[MedicationOut.model_validate(m) for m in meds],
    )


async def _replace(db, model, patient_id: str, docs: list) -> None:
    # Insert the new set first so a failed write never leaves the patient with no records.
    if docs:
        await model.col(db).insert_many([d.to_mongo() for d in docs])
    await model.col(db).delete_many({"patient_id": patient_id, "_id": {"$nin": [d.id for d in docs]}})


# ---------------------------------------------------------------------------
# Patient list / profile
# ---------------------------------------------------------------------------

@router.get("/patients", response_model=list[PatientListRow])
async def list_patients(db=Depends(get_db), doctor: User = Depends(require_doctor)):
    """Return the doctor's linked patients."""
    users = await User.find(db, {"patient.id": {"$in": await linked_patient_ids(db, doctor.id)}}, sort=[("full_name", 1)])
    g_counts = await genetic_counts(db, [u.patient.id for u in users])
    return [
        PatientListRow(
            patient_id=u.patient.id,
            health_id=u.patient.health_id,
            name=u.full_name,
            age=_age(u.patient.date_of_birth),
            sex="F" if (u.patient.gender or "").lower().startswith("f") else "M",
            last_visit=u.patient.updated_at.date().isoformat() if u.patient.updated_at else date.today().isoformat(),
            genetic_status="Complete" if g_counts.get(u.patient.id, 0) > 0 else "Not tested",
            risk_status="Low",
            conditions=[],
            is_demo=False,
        )
        for u in users
    ]


@router.get("/patients/{patient_id}", response_model=PatientProfileOut)
async def get_patient_profile(patient_id: str, db=Depends(get_db), doctor: User = Depends(require_doctor)):
    usr = await _get_patient_user(db, patient_id, doctor)
    if not usr:
        raise HTTPException(status_code=404, detail="Patient not found")
    return await _build_profile(db, usr.patient, usr)


@router.patch("/patients/{patient_id}/genetics")
async def save_genetics(patient_id: str, body: SaveGeneticsRequest, db=Depends(get_db),
                        doctor: User = Depends(require_doctor)):
    pat = await _get_real_patient(db, patient_id, doctor)
    if not pat:
        raise HTTPException(status_code=404, detail="Patient not found")
    await _replace(db, PatientGeneticMarker, pat.id, [
        PatientGeneticMarker(patient_id=pat.id, gene=m.gene, variant=m.variant, phenotype=m.phenotype,
                             notes=m.notes, confirmed_by=doctor.id)
        for m in body.markers
    ])
    await _sync_alerts(db, doctor.id)
    return {"saved": len(body.markers)}


@router.patch("/patients/{patient_id}/allergies")
async def save_allergies(patient_id: str, body: SaveAllergiesRequest, db=Depends(get_db),
                         doctor: User = Depends(require_doctor)):
    pat = await _get_real_patient(db, patient_id, doctor)
    if not pat:
        raise HTTPException(status_code=404, detail="Patient not found")
    await _replace(db, PatientAllergy, pat.id, [
        PatientAllergy(patient_id=pat.id, allergen=a.allergen, severity=a.severity, reaction=a.reaction,
                       confirmed_by=doctor.id)
        for a in body.allergies
    ])
    await _sync_alerts(db, doctor.id)
    return {"saved": len(body.allergies)}


@router.patch("/patients/{patient_id}/medications")
async def save_medications(patient_id: str, body: SaveMedicationsRequest, db=Depends(get_db),
                           doctor: User = Depends(require_doctor)):
    pat = await _get_real_patient(db, patient_id, doctor)
    if not pat:
        raise HTTPException(status_code=404, detail="Patient not found")
    await _replace(db, PatientMedication, pat.id, [
        PatientMedication(patient_id=pat.id, medication_name=m.medication_name, dosage=m.dosage,
                          status=m.status, prescribing_doctor_id=doctor.id, notes=m.notes)
        for m in body.medications
    ])
    await _sync_alerts(db, doctor.id)
    return {"saved": len(body.medications)}


# ---------------------------------------------------------------------------
# OCR endpoint
# ---------------------------------------------------------------------------

_KNOWN_GENES = {
    "CYP2C19", "CYP2D6", "CYP2C9", "CYP2B6", "CYP3A4", "CYP3A5", "CYP2C8",
    "SLCO1B1", "VKORC1", "TPMT", "NUDT15", "DPYD", "UGT1A1", "MTHFR",
    "HLA-B", "HLA-A", "G6PD", "MT-RNR1", "RYR1", "CACNA1S", "BCHE",
    "IFNL3", "CFTR", "ABCB1",
}

_VARIANT_RE = re.compile(
    r"(\*\d+[A-Za-z]?/\*\d+[A-Za-z]?"
    r"|\*\d+[A-Za-z]?"
    r"|c\.\d+[A-Z]>[A-Z]"
    r"|m\.\d+[A-Z]>[A-Z]"
    r"|-\d+\s*[A-Z]>[A-Z]"
    r"|\d+[A-Z]>[A-Z]"
    r"|[A-Z]\d+[A-Z]"
    r"|rs\d+)",
    re.IGNORECASE,
)

_PHENOTYPE_RE = re.compile(
    r"(poor\s+metaboli[zs]er?|intermediate\s+metaboli[zs]er?|normal\s+metaboli[zs]er?"
    r"|rapid\s+metaboli[zs]er?|ultrarapid\s+metaboli[zs]er?|decreased\s+function"
    r"|increased\s+function|non.expressor|expressor)",
    re.IGNORECASE,
)


def _extract_text_from_bytes(data: bytes, content_type: str) -> str:
    if "pdf" in content_type:
        import pymupdf  # type: ignore
        doc = pymupdf.open(stream=data, filetype="pdf")
        return "\n".join(doc[i].get_text() for i in range(doc.page_count))
    else:
        import pytesseract
        from PIL import Image
        img = Image.open(io.BytesIO(data))
        return pytesseract.image_to_string(img)


def _parse_markers(text: str, known_genes: set[str]) -> tuple[list[OcrMarker], list[str]]:
    markers: list[OcrMarker] = []
    warnings: list[str] = []
    for line in text.split("\n"):
        line = line.strip()
        if not line:
            continue
        found_gene = next(
            (g for g in known_genes if re.search(r"\b" + re.escape(g) + r"\b", line, re.IGNORECASE)),
            None,
        )
        if not found_gene:
            continue
        variants = _VARIANT_RE.findall(line)
        phenotype_m = _PHENOTYPE_RE.search(line)
        phenotype = phenotype_m.group(0) if phenotype_m else None
        if variants:
            for v in variants:
                markers.append(OcrMarker(
                    gene=found_gene, variant=v.strip(),
                    phenotype=phenotype,
                    source_text=line[:120],
                    matched_rule=False,
                ))
        else:
            warnings.append(f"Gene '{found_gene}' found but no variant extracted from: {line[:80]}")
    return markers, warnings


@router.post("/ocr", response_model=OcrResult)
async def ocr_upload(
    file: UploadFile = File(...),
    doctor: User = Depends(require_doctor),
):
    ct = (file.content_type or "").lower()
    if not any(x in ct for x in ("pdf", "image", "png", "jpg", "jpeg", "tiff", "webp")):
        raise HTTPException(status_code=400, detail="Upload a PDF or image file.")
    data = await file.read()
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="File too large (max 10 MB).")
    try:
        text = _extract_text_from_bytes(data, ct)
    except Exception as exc:
        logger.warning("OCR extraction failed: %s", exc)
        raise HTTPException(status_code=422, detail=f"Could not read file: {exc}")
    markers, warnings = _parse_markers(text, _KNOWN_GENES)
    if not markers:
        warnings.append("No known gene/variant pairs found. Confirm the document is a genetic panel report.")
    return OcrResult(markers=markers, raw_text_preview=text[:800], parse_warnings=warnings)



# ---------------------------------------------------------------------------
# Compatibility check (gene-drug + allergy-drug)
# ---------------------------------------------------------------------------

from services.drug_utils import same_family as _same_family  # noqa: E402


@router.post("/check", response_model=CompatibilityResult)
async def check_compatibility(body: CompatibilityRequest, db=Depends(get_db), doctor: User = Depends(require_doctor)):
    pat = await _get_real_patient(db, body.patient_id, doctor)
    if not pat:
        raise HTTPException(status_code=404, detail="Patient not found")

    patient_markers = {m.gene.upper(): m.variant for m in await PatientGeneticMarker.find(db, {"patient_id": pat.id})}
    db_allergies = await PatientAllergy.find(db, {"patient_id": pat.id})
    all_rules = await PgxRule.find(db)

    alerts: list[CompatibilityAlert] = []
    allergy_alerts: list[AllergyAlert] = []
    no_data: list[str] = []

    for med_input in body.medications:
        # 1. Allergy check
        for allergy in db_allergies:
            if _same_family(med_input, allergy.allergen):
                allergy_alerts.append(AllergyAlert(
                    medication=med_input,
                    allergen=allergy.allergen,
                    severity=allergy.severity,
                    reaction=allergy.reaction,
                ))

        # 2. Gene-drug (PGx) check
        med_lower = med_input.strip().lower()
        rules = [r for r in all_rules if r.medication.lower() == med_lower]
        if not rules:
            no_data.append(med_input)
            continue

        for rule in rules:
            patient_variant = patient_markers.get(rule.gene.upper())
            common = dict(medication=med_input, gene=rule.gene, high_risk_marker=rule.high_risk_marker,
                          alert_action=rule.alert_action, clinical_impact=rule.clinical_impact,
                          risk_level=rule.risk_level, source=rule.source)
            if patient_variant is None:
                alerts.append(CompatibilityAlert(**common, variant_in_patient=None, matched=False, insufficient_data=True))
            else:
                patient_alleles = set(re.findall(r'\*\d+[A-Za-z]?', patient_variant))
                rule_alleles = set(re.findall(r'\*\d+[A-Za-z]?', rule.high_risk_marker))
                if bool(patient_alleles & rule_alleles) if patient_alleles else True:
                    alerts.append(CompatibilityAlert(**common, variant_in_patient=patient_variant,
                                                     matched=True, insufficient_data=False))

    _order = {"contraindicated": 0, "high": 1, "moderate": 2, "low": 3, "informational": 4}
    alerts.sort(key=lambda a: (_order.get(a.risk_level, 5), not a.matched))

    return CompatibilityResult(
        patient_id=body.patient_id,
        medications_checked=body.medications,
        alerts=alerts,
        allergy_alerts=allergy_alerts,
        no_data_medications=no_data,
    )


@router.get("/pgx-rules", response_model=list[dict[str, Any]])
async def list_pgx_rules(db=Depends(get_db), doctor: User = Depends(require_doctor)):
    rules = await PgxRule.find(db, sort=[("pair_number", 1)])
    return [
        {"pair_number": r.pair_number, "gene": r.gene, "medication": r.medication,
         "high_risk_marker": r.high_risk_marker, "alert_action": r.alert_action,
         "risk_level": r.risk_level, "is_verified": r.is_verified}
        for r in rules
    ]


# ---------------------------------------------------------------------------
# Add patient: Health ID lookup + consent-based care link
# ---------------------------------------------------------------------------

class LinkRequestIn(BaseModel):
    health_id: str = Field(min_length=3, max_length=40)


async def _patient_by_health_id(db, health_id: str) -> User | None:
    return await User.find_one(db, {"patient.health_id": {"$regex": f"^{re.escape(health_id.strip())}$", "$options": "i"}})


async def _link_status(db, doctor: User, patient_id: str) -> str | None:
    link = await CareLink.col(db).find_one({"doctor_id": doctor.id, "patient_id": patient_id}, {"status": 1})
    return link["status"] if link else None


@router.get("/link-lookup")
async def lookup_patient(health_id: str, db=Depends(get_db), doctor: User = Depends(require_doctor)):
    usr = await _patient_by_health_id(db, health_id)
    if not usr:
        raise HTTPException(status_code=404, detail="No registered patient with this Health ID")
    return {"health_id": usr.patient.health_id, "name": usr.full_name,
            "link_status": await _link_status(db, doctor, usr.patient.id)}


@router.get("/link-requests")
async def list_link_requests(db=Depends(get_db), doctor: User = Depends(require_doctor)):
    links = await CareLink.find(db, {"doctor_id": doctor.id, "status": {"$ne": "approved"}}, sort=[("requested_at", -1)])
    users = {u.patient.id: u for u in await User.find(db, {"patient.id": {"$in": [l.patient_id for l in links]}})}
    return [{"id": l.id, "health_id": users[l.patient_id].patient.health_id, "name": users[l.patient_id].full_name,
             "status": l.status, "requested_at": l.requested_at.isoformat() if l.requested_at else None}
            for l in links if l.patient_id in users]


@router.post("/link-requests")
async def create_link_request(body: LinkRequestIn, db=Depends(get_db), doctor: User = Depends(require_doctor)):
    usr = await _patient_by_health_id(db, body.health_id)
    if not usr:
        raise HTTPException(status_code=404, detail="No registered patient with this Health ID")
    pat = usr.patient
    link = await CareLink.find_one(db, {"doctor_id": doctor.id, "patient_id": pat.id})
    if link and link.status == "approved":
        raise HTTPException(status_code=409, detail="This patient is already in your patient list")
    if link and link.status == "pending":
        return {"id": link.id, "status": "pending", "name": usr.full_name, "health_id": pat.health_id}
    if link is None:
        link = CareLink(doctor_id=doctor.id, patient_id=pat.id)
    link.status, link.requested_at, link.responded_at = "pending", datetime.now(timezone.utc), None
    await link.save(db)
    await record_audit(db, event_type="care_link.requested", description=f"Doctor requested access to patient {pat.health_id}", actor=doctor)
    return {"id": link.id, "status": "pending", "name": usr.full_name, "health_id": pat.health_id}
