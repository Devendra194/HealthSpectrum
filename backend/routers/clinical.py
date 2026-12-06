"""Clinical endpoints: patient profiles, genetic markers, allergies, medications, OCR, compatibility."""
from __future__ import annotations

import io
import logging
import re
import uuid
from datetime import date, datetime, timedelta, timezone
from random import Random
from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import get_db
from deps import require_doctor
from models import Patient, User
from models.clinical import PatientAllergy, PatientGeneticMarker, PatientMedication, PgxRule
from schemas.clinical import (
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

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/clinical", tags=["clinical"])

# ---------------------------------------------------------------------------
# Demo patient synthetic data (keeps backward-compat with dashboard demo rows)
# ---------------------------------------------------------------------------
_FIRST = ["Amara", "Liam", "Sofia", "Noah", "Priya", "Mateo", "Hana", "Elijah",
          "Zara", "Kenji", "Leila", "Owen", "Ines", "Rafael", "Mei", "Tobias",
          "Aisha", "Lucas", "Nadia", "Felix", "Yara", "Oscar", "Selin", "Arjun"]
_LAST  = ["Okafor", "Bennett", "Rossi", "Kim", "Sharma", "Alvarez", "Sato",
          "Brooks", "Haddad", "Mori", "Nasser", "Clarke", "Duarte", "Costa",
          "Lin", "Weber", "Rahman", "Silva", "Petrov", "Novak", "Farah", "Lund",
          "Aydin", "Mehta"]
_CONDITIONS = [["Hypertension", "Type 2 diabetes"], ["Hyperlipidaemia"], ["Asthma"],
               ["Atrial fibrillation"], ["Depression", "Anxiety"], ["Hypothyroidism"],
               ["GERD"], ["Hypertension"], ["Type 2 diabetes", "Hyperlipidaemia"]]
_GENES = ["CYP2C19", "CYP2D6", "SLCO1B1", "VKORC1", "CYP2C9", "TPMT", "DPYD", "HLA-B"]
_VARIANTS = ["*2/*2", "*4/*4", "*1/*1xN (Ultrarapid)", "*3/*3 (Poor)", "*5/*5", "*17/*17"]
_PHENOTYPES = ["Poor metabolizer", "Intermediate metabolizer", "Normal metabolizer",
               "Rapid metabolizer", "Decreased function"]
_ALLERGIES_POOL = [
    ("Penicillin", "severe", "Anaphylaxis"), ("Sulfa drugs", "moderate", "Rash"),
    ("NSAIDs", "mild", "GI upset"), ("Latex", "moderate", "Contact dermatitis"),
    ("Aspirin", "mild", "Urticaria"),
]
_MEDS = ["Atorvastatin 20mg", "Metformin 500mg", "Lisinopril 10mg", "Levothyroxine 50mcg",
         "Clopidogrel 75mg", "Sertraline 50mg", "Omeprazole 20mg", "Warfarin 5mg"]
_BLOOD = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]
_G_STATUS = ["Complete", "Pending review", "In progress", "Not tested"]
_RISK     = ["High", "Moderate", "Low"]


def _demo_profile(idx: int) -> PatientProfileOut:
    rng = Random(idx + 7919)  # stable seed per index
    name = f"{_FIRST[idx % len(_FIRST)]} {_LAST[idx % len(_LAST)]}"
    age = rng.randint(28, 72)
    dob_year = datetime.now(timezone.utc).year - age
    dob = date(dob_year, rng.randint(1, 12), rng.randint(1, 28)).isoformat()
    num_markers = rng.randint(1, 3)
    markers = []
    for _ in range(num_markers):
        g = rng.choice(_GENES)
        v = rng.choice(_VARIANTS)
        markers.append(GeneticMarkerOut(
            id=uuid.UUID(int=rng.getrandbits(128)), gene=g, variant=v,
            phenotype=rng.choice(_PHENOTYPES), notes=None,
            confirmed_by=None,
            created_at=datetime.now(timezone.utc) - timedelta(days=rng.randint(10, 300)),
            updated_at=datetime.now(timezone.utc) - timedelta(days=rng.randint(0, 10)),
        ))
    num_allerg = rng.randint(0, 2)
    allergies = []
    for ap in rng.sample(_ALLERGIES_POOL, num_allerg):
        allergies.append(AllergyOut(
            id=uuid.UUID(int=rng.getrandbits(128)),
            allergen=ap[0], severity=ap[1], reaction=ap[2],
            confirmed_by=None,
            created_at=datetime.now(timezone.utc) - timedelta(days=rng.randint(30, 500)),
        ))
    num_meds = rng.randint(1, 3)
    medications = [
        MedicationOut(
            id=uuid.UUID(int=rng.getrandbits(128)),
            medication_name=m.split()[0], dosage=" ".join(m.split()[1:]),
            status="active", prescribing_doctor_id=None, notes=None,
            created_at=datetime.now(timezone.utc) - timedelta(days=rng.randint(5, 180)),
        )
        for m in rng.sample(_MEDS, num_meds)
    ]
    return PatientProfileOut(
        patient_id=f"DEMO-{idx}",
        health_id=f"QHS-{10001 + idx:05d}",
        name=name, age=age, sex=rng.choice(["F", "M"]),
        email=None, phone=None,
        blood_group=rng.choice(_BLOOD), date_of_birth=dob,
        city=rng.choice(["Mumbai", "Delhi", "Bangalore", "Chennai", "Pune"]),
        state=rng.choice(["Maharashtra", "Delhi", "Karnataka", "Tamil Nadu"]),
        conditions=rng.choice(_CONDITIONS),
        genetic_status=rng.choice(_G_STATUS),
        risk_status=rng.choice(_RISK),
        is_demo=True,
        genetic_markers=markers, allergies=allergies, medications=medications,
    )


def _demo_list_row(idx: int) -> PatientListRow:
    p = _demo_profile(idx)
    base = datetime.now(timezone.utc) - timedelta(days=Random(idx * 3).randint(1, 180))
    return PatientListRow(
        patient_id=p.patient_id, health_id=p.health_id, name=p.name, age=p.age, sex=p.sex,
        last_visit=base.date().isoformat(),
        genetic_status=p.genetic_status, risk_status=p.risk_status,
        conditions=p.conditions, is_demo=True,
    )


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _age(dob: date | None) -> int:
    if not dob:
        return 0
    today = date.today()
    return today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))


async def _get_real_patient(db: AsyncSession, patient_id: str) -> Patient | None:
    try:
        pid = uuid.UUID(patient_id)
    except ValueError:
        return None
    return await db.scalar(select(Patient).where(Patient.id == pid))


async def _build_real_profile(db: AsyncSession, pat: Patient, user: User) -> PatientProfileOut:
    markers = (await db.scalars(
        select(PatientGeneticMarker).where(PatientGeneticMarker.patient_id == pat.id)
    )).all()
    allergies = (await db.scalars(
        select(PatientAllergy).where(PatientAllergy.patient_id == pat.id)
    )).all()
    meds = (await db.scalars(
        select(PatientMedication).where(PatientMedication.patient_id == pat.id)
    )).all()

    has_markers = len(markers) > 0
    genetic_status = "Complete" if has_markers else "Not tested"
    # Map gender string → M/F token
    gender_raw = (pat.gender or "").lower()
    sex: str = "F" if gender_raw.startswith("f") else "M"
    return PatientProfileOut(
        patient_id=str(pat.id),
        health_id=pat.health_id,
        name=user.full_name, age=_age(pat.date_of_birth),
        sex=sex,
        email=user.email, phone=user.phone_number,
        blood_group=pat.blood_group,
        date_of_birth=pat.date_of_birth.isoformat() if pat.date_of_birth else None,
        city=pat.city, state=pat.state,
        conditions=[],
        genetic_status=genetic_status,
        risk_status="Low",
        is_demo=False,
        genetic_markers=[GeneticMarkerOut.model_validate(m) for m in markers],
        allergies=[AllergyOut.model_validate(a) for a in allergies],
        medications=[MedicationOut.model_validate(m) for m in meds],
    )


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@router.get("/patients", response_model=list[PatientListRow])
async def list_patients(
    db: AsyncSession = Depends(get_db),
    doctor: User = Depends(require_doctor),
):
    """Return all registered patients (real) + 24 synthetic demo patients."""
    rows: list[PatientListRow] = []

    # Real registered patients
    real_pats = (await db.execute(
        select(Patient, User)
        .join(User, User.id == Patient.user_id)
        .order_by(User.full_name)
    )).all()
    for pat, usr in real_pats:
        has_markers = await db.scalar(
            select(func.count()).select_from(PatientGeneticMarker)
            .where(PatientGeneticMarker.patient_id == pat.id)
        ) or 0
        gender_raw = (pat.gender or "").lower()
        sex: str = "F" if gender_raw.startswith("f") else "M"
        rows.append(PatientListRow(
            patient_id=str(pat.id),
            health_id=pat.health_id,
            name=usr.full_name, age=_age(pat.date_of_birth),
            sex=sex,
            last_visit=pat.updated_at.date().isoformat() if pat.updated_at else date.today().isoformat(),
            genetic_status="Complete" if has_markers > 0 else "Not tested",
            risk_status="Low",
            conditions=[],
            is_demo=False,
        ))

    # 24 synthetic demo patients (always present for demonstration)
    rows.extend(_demo_list_row(i) for i in range(24))
    return rows


def _normalize_patient_id(patient_id: str) -> str:
    """Accept the QHS-P-{n} format used by the dashboard overview demo data,
    converting it to the DEMO-{idx} format used by the clinical profile endpoints."""
    if patient_id.startswith("QHS-P-"):
        try:
            return f"DEMO-{int(patient_id[6:]) - 1001}"
        except ValueError:
            pass
    return patient_id


@router.get("/patients/{patient_id}", response_model=PatientProfileOut)
async def get_patient_profile(
    patient_id: str,
    db: AsyncSession = Depends(get_db),
    doctor: User = Depends(require_doctor),
):
    patient_id = _normalize_patient_id(patient_id)
    if patient_id.startswith("DEMO-"):
        try:
            idx = int(patient_id.split("-", 1)[1])
        except ValueError:
            raise HTTPException(status_code=404, detail="Demo patient not found")
        if not (0 <= idx < 24):
            raise HTTPException(status_code=404, detail="Demo patient not found")
        return _demo_profile(idx)

    pat = await _get_real_patient(db, patient_id)
    if not pat:
        raise HTTPException(status_code=404, detail="Patient not found")
    usr = await db.scalar(select(User).where(User.id == pat.user_id))
    if not usr:
        raise HTTPException(status_code=404, detail="Patient user not found")
    return await _build_real_profile(db, pat, usr)


@router.patch("/patients/{patient_id}/genetics")
async def save_genetics(
    patient_id: str,
    body: SaveGeneticsRequest,
    db: AsyncSession = Depends(get_db),
    doctor: User = Depends(require_doctor),
):
    """Replace all genetic markers for a real patient (doctor must confirm before calling)."""
    if patient_id.startswith("DEMO-"):
        raise HTTPException(status_code=400, detail="Cannot edit demo patients")
    pat = await _get_real_patient(db, patient_id)
    if not pat:
        raise HTTPException(status_code=404, detail="Patient not found")

    await db.execute(delete(PatientGeneticMarker).where(PatientGeneticMarker.patient_id == pat.id))
    for m in body.markers:
        db.add(PatientGeneticMarker(
            id=uuid.uuid4(), patient_id=pat.id,
            gene=m.gene, variant=m.variant, phenotype=m.phenotype, notes=m.notes,
            confirmed_by=doctor.id,
        ))
    await db.commit()
    return {"saved": len(body.markers)}


@router.patch("/patients/{patient_id}/allergies")
async def save_allergies(
    patient_id: str,
    body: SaveAllergiesRequest,
    db: AsyncSession = Depends(get_db),
    doctor: User = Depends(require_doctor),
):
    if patient_id.startswith("DEMO-"):
        raise HTTPException(status_code=400, detail="Cannot edit demo patients")
    pat = await _get_real_patient(db, patient_id)
    if not pat:
        raise HTTPException(status_code=404, detail="Patient not found")

    await db.execute(delete(PatientAllergy).where(PatientAllergy.patient_id == pat.id))
    for a in body.allergies:
        db.add(PatientAllergy(
            id=uuid.uuid4(), patient_id=pat.id,
            allergen=a.allergen, severity=a.severity, reaction=a.reaction,
            confirmed_by=doctor.id,
        ))
    await db.commit()
    return {"saved": len(body.allergies)}


@router.patch("/patients/{patient_id}/medications")
async def save_medications(
    patient_id: str,
    body: SaveMedicationsRequest,
    db: AsyncSession = Depends(get_db),
    doctor: User = Depends(require_doctor),
):
    if patient_id.startswith("DEMO-"):
        raise HTTPException(status_code=400, detail="Cannot edit demo patients")
    pat = await _get_real_patient(db, patient_id)
    if not pat:
        raise HTTPException(status_code=404, detail="Patient not found")

    await db.execute(delete(PatientMedication).where(PatientMedication.patient_id == pat.id))
    for m in body.medications:
        db.add(PatientMedication(
            id=uuid.uuid4(), patient_id=pat.id,
            medication_name=m.medication_name, dosage=m.dosage,
            status=m.status, prescribing_doctor_id=doctor.id, notes=m.notes,
        ))
    await db.commit()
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
    r"(\*\d+[A-Za-z]?/\*\d+[A-Za-z]?"         # star alleles  *2/*2  *1/*1xN
    r"|\*\d+[A-Za-z]?"                          # single allele *17
    r"|c\.\d+[A-Z]>[A-Z]"                       # cDNA variant  c.415C>T
    r"|m\.\d+[A-Z]>[A-Z]"                       # mito variant  m.1555A>G
    r"|-\d+\s*[A-Z]>[A-Z]"                      # promoter      -1639 G>A
    r"|\d+[A-Z]>[A-Z]"                          # genomic       521T>C
    r"|[A-Z]\d+[A-Z]"                           # protein       R174W
    r"|rs\d+)"                                  # rsID          rs12979860
    , re.IGNORECASE,
)

_PHENOTYPE_RE = re.compile(
    r"(poor\s+metaboli[zs]er?|intermediate\s+metaboli[zs]er?|normal\s+metaboli[zs]er?"
    r"|rapid\s+metaboli[zs]er?|ultrarapid\s+metaboli[zs]er?|decreased\s+function"
    r"|increased\s+function|non.expressor|expressor)", re.IGNORECASE
)


def _extract_text_from_bytes(data: bytes, content_type: str) -> str:
    if "pdf" in content_type:
        import pymupdf  # type: ignore
        doc = pymupdf.open(stream=data, filetype="pdf")
        return "\n".join(doc[i].get_text() for i in range(doc.page_count))
    else:
        # Image — use Tesseract
        import pytesseract
        from PIL import Image
        img = Image.open(io.BytesIO(data))
        return pytesseract.image_to_string(img)


def _parse_markers(text: str, known_genes: set[str]) -> tuple[list[OcrMarker], list[str]]:
    markers: list[OcrMarker] = []
    warnings: list[str] = []
    lines = text.split("\n")
    for line in lines:
        line = line.strip()
        if not line:
            continue
        # Find any known gene name on this line
        found_gene = None
        for g in known_genes:
            if re.search(r"\b" + re.escape(g) + r"\b", line, re.IGNORECASE):
                found_gene = g
                break
        if not found_gene:
            continue
        # Find variants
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
    """Extract gene/variant pairs from an uploaded genetic test report (PDF or image)."""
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

    return OcrResult(
        markers=markers,
        raw_text_preview=text[:800],
        parse_warnings=warnings,
    )


# ---------------------------------------------------------------------------
# Compatibility check
# ---------------------------------------------------------------------------

@router.post("/check", response_model=CompatibilityResult)
async def check_compatibility(
    body: CompatibilityRequest,
    db: AsyncSession = Depends(get_db),
    doctor: User = Depends(require_doctor),
):
    """Cross-reference selected medications against patient genetic markers and pgx_rules."""
    patient_id = _normalize_patient_id(body.patient_id)

    # Retrieve patient markers
    if patient_id.startswith("DEMO-"):
        try:
            idx = int(patient_id.split("-", 1)[1])
        except ValueError:
            raise HTTPException(status_code=404)
        demo = _demo_profile(idx)
        patient_markers = {m.gene.upper(): m.variant for m in demo.genetic_markers}
    else:
        pat = await _get_real_patient(db, patient_id)
        if not pat:
            raise HTTPException(status_code=404, detail="Patient not found")
        db_markers = (await db.scalars(
            select(PatientGeneticMarker).where(PatientGeneticMarker.patient_id == pat.id)
        )).all()
        patient_markers = {m.gene.upper(): m.variant for m in db_markers}

    alerts: list[CompatibilityAlert] = []
    no_data: list[str] = []

    for med_input in body.medications:
        # Case-insensitive medication lookup
        rules = (await db.scalars(
            select(PgxRule).where(func.lower(PgxRule.medication) == med_input.strip().lower())
        )).all()

        if not rules:
            no_data.append(med_input)
            continue

        for rule in rules:
            gene_key = rule.gene.upper()
            patient_variant = patient_markers.get(gene_key)

            if patient_variant is None:
                # Gene not on record — insufficient data
                alerts.append(CompatibilityAlert(
                    medication=med_input, gene=rule.gene,
                    variant_in_patient=None,
                    high_risk_marker=rule.high_risk_marker,
                    alert_action=rule.alert_action,
                    clinical_impact=rule.clinical_impact,
                    risk_level=rule.risk_level,
                    source=rule.source,
                    matched=False, insufficient_data=True,
                ))
            else:
                # Gene found — check if variant overlaps with the high-risk marker
                # We do a loose string match; exact variant interpretation requires a clinician
                patient_alleles = set(re.findall(r'\*\d+[A-Za-z]?', patient_variant))
                rule_alleles    = set(re.findall(r'\*\d+[A-Za-z]?', rule.high_risk_marker))
                variant_match = bool(patient_alleles & rule_alleles) if patient_alleles else True

                if variant_match:
                    alerts.append(CompatibilityAlert(
                        medication=med_input, gene=rule.gene,
                        variant_in_patient=patient_variant,
                        high_risk_marker=rule.high_risk_marker,
                        alert_action=rule.alert_action,
                        clinical_impact=rule.clinical_impact,
                        risk_level=rule.risk_level,
                        source=rule.source,
                        matched=True, insufficient_data=False,
                    ))

    # Sort: contraindicated → high → moderate → low → informational
    _order = {"contraindicated": 0, "high": 1, "moderate": 2, "low": 3, "informational": 4}
    alerts.sort(key=lambda a: (_order.get(a.risk_level, 5), not a.matched))

    return CompatibilityResult(
        patient_id=patient_id,
        medications_checked=body.medications,
        alerts=alerts,
        no_data_medications=no_data,
    )


@router.get("/pgx-rules", response_model=list[dict[str, Any]])
async def list_pgx_rules(
    db: AsyncSession = Depends(get_db),
    doctor: User = Depends(require_doctor),
):
    rules = (await db.scalars(select(PgxRule).order_by(PgxRule.pair_number))).all()
    return [
        {"pair_number": r.pair_number, "gene": r.gene, "medication": r.medication,
         "high_risk_marker": r.high_risk_marker, "alert_action": r.alert_action,
         "risk_level": r.risk_level, "is_verified": r.is_verified}
        for r in rules
    ]
