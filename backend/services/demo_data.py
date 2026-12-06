"""Deterministic SYNTHETIC demo data for dashboard features whose real modules don't exist yet.

Nothing here is a real person or a clinical recommendation; no dosages are included.
Replace each builder with real queries as the patient / genetics / prescription modules land.
"""
import random
from datetime import date, datetime, time, timedelta, timezone

from schemas.dashboard import (
    ActivityItem,
    ActivitySummaryItem,
    ClinicalAlert,
    DoctorOverview,
    GeneticMarker,
    GeneticReportSummary,
    Kpi,
    MedicineDose,
    PatientOverview,
    PatientPrescription,
    PatientRow,
    ProfileCompletion,
    Reminder,
    SectionColumn,
    SectionResponse,
    SeriesPoint,
)

DEMO_NOTICE = "Synthetic demo data — not real patients and not clinical guidance."

_FIRST = ["Amara", "Liam", "Sofia", "Noah", "Priya", "Mateo", "Hana", "Elijah", "Zara", "Kenji", "Leila", "Owen",
          "Ines", "Rafael", "Mei", "Tobias", "Aisha", "Lucas", "Nadia", "Felix", "Yara", "Oscar", "Selin", "Arjun"]
_LAST = ["Okafor", "Bennett", "Rossi", "Kim", "Sharma", "Alvarez", "Sato", "Brooks", "Haddad", "Mori", "Nasser",
         "Clarke", "Duarte", "Costa", "Lin", "Weber", "Rahman", "Silva", "Petrov", "Novak", "Farah", "Lund", "Aydin", "Mehta"]
_CONDITIONS = ["Hypertension", "Type 2 diabetes", "Hyperlipidaemia", "Asthma", "Atrial fibrillation", "Depression",
               "Hypothyroidism", "GERD"]
_GENETIC = ["Complete", "Pending review", "In progress", "Not tested"]
_RISK = ["High", "Moderate", "Low"]
_GENES = ["CYP2C19", "CYP2D6", "SLCO1B1", "VKORC1", "CYP2C9", "TPMT"]
_PHENOTYPES = ["Normal metabolizer", "Intermediate metabolizer", "Poor metabolizer", "Rapid metabolizer",
               "Decreased function", "Normal function"]
_MEDS = ["Atorvastatin", "Metformin", "Lisinopril", "Levothyroxine", "Amlodipine", "Clopidogrel", "Sertraline",
         "Omeprazole", "Vitamin D3"]
_DOCTORS = ["Dr. Elena Varga", "Dr. Samuel Osei", "Dr. Ritu Kapoor"]


def _today() -> date:
    return datetime.now(timezone.utc).date()


def _iso_ago(hours: float) -> str:
    return (datetime.now(timezone.utc) - timedelta(hours=hours)).replace(microsecond=0).isoformat()


def demo_patients() -> list[PatientRow]:
    rng = random.Random(2024)
    today = _today()
    rows = []
    for i in range(24):
        rows.append(
            PatientRow(
                patient_id=f"QHS-P-{1001 + i}",
                name=f"{_FIRST[i]} {_LAST[(i * 7) % len(_LAST)]}",
                age=rng.randint(19, 84),
                sex=rng.choice(["F", "M"]),
                last_visit=(today - timedelta(days=i * 2 + rng.randint(0, 2))).isoformat(),
                genetic_status=_GENETIC[rng.randint(0, 3)],
                risk_status=_RISK[0 if i % 7 == 0 else rng.randint(1, 2) if i % 3 else 1],
                conditions=rng.sample(_CONDITIONS, k=rng.randint(1, 2)),
            )
        )
    return rows


_RANGE_DAYS = {"7d": 7, "30d": 30, "90d": 90}


def doctor_overview(range_key: str) -> DoctorOverview:
    days = _RANGE_DAYS[range_key]
    today = _today()
    patients = demo_patients()

    registrations = []
    for d in range(days - 1, -1, -1):
        day = today - timedelta(days=d)
        r = random.Random(day.toordinal())
        registrations.append(SeriesPoint(date=day.isoformat(), count=r.randint(0, 6) + (2 if day.weekday() < 5 else 0)))
    new_in_range = sum(p.count for p in registrations)

    scale = days / 30
    activity_summary = [
        ActivitySummaryItem(label="Consultations", value=round(64 * scale)),
        ActivitySummaryItem(label="Follow-ups", value=round(41 * scale)),
        ActivitySummaryItem(label="Prescriptions", value=round(52 * scale)),
        ActivitySummaryItem(label="Genetic reviews", value=round(18 * scale)),
        ActivitySummaryItem(label="Tele-visits", value=round(27 * scale)),
    ]

    high = [p for p in patients if p.risk_status == "High"]
    pending = [p for p in patients if p.genetic_status == "Pending review"]
    kpis = [
        Kpi(key="total_patients", label="Total Patients", value=248, delta=f"+{new_in_range} in {range_key}", trend="up"),
        Kpi(key="active_prescriptions", label="Active Prescriptions", value=176, delta="+6% vs prior", trend="up"),
        Kpi(key="pending_genetic_reviews", label="Pending Genetic Reviews", value=len(pending) + 9, delta="3 due today", trend="flat"),
        Kpi(key="high_priority_alerts", label="High-Priority Alerts", value=len(high) + 1, delta="-2 since yesterday", trend="down"),
    ]

    alerts = [
        ClinicalAlert(id="AL-01", severity="critical", title="Possible drug–gene interaction flagged",
                      detail=f"CYP2C19 result on file for {patients[0].name} conflicts with an active prescription. Clinician review required.",
                      patient_id=patients[0].patient_id, time=_iso_ago(1.2)),
        ClinicalAlert(id="AL-02", severity="critical", title="Abnormal lab value received",
                      detail=f"New out-of-range lab result for {patients[7].name}. Review needed.",
                      patient_id=patients[7].patient_id, time=_iso_ago(3.5)),
        ClinicalAlert(id="AL-03", severity="warning", title="Missed medication doses",
                      detail=f"{patients[3].name} logged 3 skipped doses this week.",
                      patient_id=patients[3].patient_id, time=_iso_ago(6)),
        ClinicalAlert(id="AL-04", severity="warning", title="Genetic report awaiting sign-off",
                      detail=f"PGx panel for {patients[5].name} has been pending for 4 days.",
                      patient_id=patients[5].patient_id, time=_iso_ago(20)),
        ClinicalAlert(id="AL-05", severity="info", title="New patient registered",
                      detail=f"{patients[1].name} completed registration and intake.",
                      patient_id=patients[1].patient_id, time=_iso_ago(26)),
        ClinicalAlert(id="AL-06", severity="info", title="Lab results uploaded",
                      detail=f"Lipid panel uploaded for {patients[9].name}.",
                      patient_id=patients[9].patient_id, time=_iso_ago(30)),
    ]

    recent_activity = [
        ActivityItem(id="AC-1", kind="patient_added", title="Patient added", detail=f"{patients[1].name} ({patients[1].patient_id})", time=_iso_ago(0.8)),
        ActivityItem(id="AC-2", kind="prescription", title="Prescription issued", detail=f"Atorvastatin for {patients[2].name}", time=_iso_ago(2.1)),
        ActivityItem(id="AC-3", kind="genetic_update", title="Genetic profile updated", detail=f"SLCO1B1 result added for {patients[4].name}", time=_iso_ago(4.4)),
        ActivityItem(id="AC-4", kind="prescription", title="Prescription renewed", detail=f"Metformin for {patients[6].name}", time=_iso_ago(9)),
        ActivityItem(id="AC-5", kind="patient_added", title="Patient added", detail=f"{patients[8].name} ({patients[8].patient_id})", time=_iso_ago(22)),
        ActivityItem(id="AC-6", kind="genetic_update", title="Genetic profile updated", detail=f"CYP2D6 panel completed for {patients[10].name}", time=_iso_ago(28)),
    ]

    return DoctorOverview(
        is_demo=True,
        range=range_key,  # type: ignore[arg-type]
        today=today.isoformat(),
        kpis=kpis,
        registrations=registrations,
        activity_summary=activity_summary,
        recent_patients=patients[:8],
        alerts=alerts,
        recent_activity=recent_activity,
    )


def _status_for(slot: time, now: datetime, idx: int) -> str:
    slot_dt = datetime.combine(now.date(), slot, tzinfo=timezone.utc)
    if slot_dt > now:
        return "pending"
    return "skipped" if idx == 1 else "taken"


def patient_schedule() -> list[MedicineDose]:
    now = datetime.now(timezone.utc)
    plan = [
        (time(7, 30), "Levothyroxine", "Take as directed on your prescription"),
        (time(8, 30), "Metformin", "Take as directed on your prescription"),
        (time(13, 0), "Vitamin D3", "Take as directed on your prescription"),
        (time(19, 0), "Metformin", "Take as directed on your prescription"),
        (time(21, 30), "Atorvastatin", "Take as directed on your prescription"),
    ]
    return [
        MedicineDose(id=f"MD-{i + 1}", time=t.strftime("%H:%M"), medicine=m, instructions=ins, status=_status_for(t, now, i))  # type: ignore[arg-type]
        for i, (t, m, ins) in enumerate(plan)
    ]


def patient_prescriptions() -> list[PatientPrescription]:
    today = _today()
    return [
        PatientPrescription(id="RX-2201", medication="Metformin", doctor=_DOCTORS[0], date=(today - timedelta(days=12)).isoformat(), status="Active", notes="Follow the dosage on your prescription label."),
        PatientPrescription(id="RX-2188", medication="Atorvastatin", doctor=_DOCTORS[1], date=(today - timedelta(days=34)).isoformat(), status="Active", notes="Follow the dosage on your prescription label."),
        PatientPrescription(id="RX-2150", medication="Levothyroxine", doctor=_DOCTORS[0], date=(today - timedelta(days=61)).isoformat(), status="Active", notes="Follow the dosage on your prescription label."),
        PatientPrescription(id="RX-2093", medication="Amoxicillin", doctor=_DOCTORS[2], date=(today - timedelta(days=120)).isoformat(), status="Completed", notes="Course completed."),
    ]


def patient_overview(user) -> PatientOverview:
    """Real profile completion; clinical modules are not built yet, so every clinical list is EMPTY (no fictional records)."""
    p = user.patient
    fields = {"Full name": bool(user.full_name), "Email": bool(user.email), "Phone": bool(user.phone_number),
              "Date of birth": bool(p and p.date_of_birth), "Blood group": bool(p and p.blood_group),
              "Emergency contact": bool(p and p.emergency_contact)}
    completed = [k for k, v in fields.items() if v]
    missing = [k for k, v in fields.items() if not v]
    return PatientOverview(
        is_demo=False,
        today=_today().isoformat(),
        profile_completion=ProfileCompletion(percent=round(100 * len(completed) / len(fields)), completed=completed, missing=missing),
        genetic_status="Not tested",
        active_prescriptions=0,
        upcoming_medicines=0,
        allergies=[],
        schedule_today=[],
        genetic_report=GeneticReportSummary(available=False, title="", lab="", last_updated=_today().isoformat(), markers=[]),
        prescriptions=[],
        reminders=[],
        recent_activity=[],
    )


# ---------------- Demo list pages ----------------
def _c(key: str, label: str, kind: str = "text") -> SectionColumn:
    return SectionColumn(key=key, label=label, kind=kind)  # type: ignore[arg-type]


def doctor_section(key: str) -> SectionResponse | None:
    patients = demo_patients()
    today = _today()
    rng = random.Random(7)
    if key == "patients":
        return SectionResponse(
            key=key, title="Patients", description="Your synthetic patient panel.", is_demo=True, notice=DEMO_NOTICE,
            columns=[_c("patient_id", "Patient ID"), _c("name", "Name"), _c("age", "Age"), _c("sex", "Sex"),
                     _c("conditions", "Conditions"), _c("last_visit", "Last visit", "date"),
                     _c("genetic_status", "Genetic profile", "badge"), _c("risk_status", "Risk", "badge")],
            rows=[{"patient_id": p.patient_id, "name": p.name, "age": str(p.age), "sex": p.sex,
                   "conditions": ", ".join(p.conditions), "last_visit": p.last_visit,
                   "genetic_status": p.genetic_status, "risk_status": p.risk_status} for p in patients],
        )
    if key == "genetic-analysis":
        return SectionResponse(
            key=key, title="Genetic Analysis", description="Genomic test results across your panel.", is_demo=True, notice=DEMO_NOTICE,
            columns=[_c("test_id", "Test ID"), _c("patient", "Patient"), _c("panel", "Panel"), _c("gene", "Key gene"),
                     _c("result", "Result"), _c("received", "Received", "date"), _c("status", "Status", "badge")],
            rows=[{"test_id": f"GX-{5101 + i}", "patient": f"{p.name} ({p.patient_id})",
                   "panel": rng.choice(["PGx Core Panel", "Cardiogenomics", "Whole Exome (subset)"]),
                   "gene": _GENES[i % len(_GENES)], "result": _PHENOTYPES[(i * 5) % len(_PHENOTYPES)],
                   "received": (today - timedelta(days=i * 3 + 1)).isoformat(),
                   "status": "Pending review" if i % 3 == 0 else "Complete" if i % 3 == 1 else "In progress"}
                  for i, p in enumerate(patients[:14])],
        )
    if key == "prescriptions":
        return SectionResponse(
            key=key, title="Prescriptions", description="Recently issued prescriptions (dosages intentionally omitted in demo).", is_demo=True, notice=DEMO_NOTICE,
            columns=[_c("rx_id", "Rx ID"), _c("patient", "Patient"), _c("medication", "Medication"),
                     _c("issued", "Issued", "date"), _c("refills", "Refills"), _c("status", "Status", "badge")],
            rows=[{"rx_id": f"RX-{3001 + i}", "patient": f"{p.name} ({p.patient_id})", "medication": _MEDS[i % len(_MEDS)],
                   "issued": (today - timedelta(days=i * 2)).isoformat(), "refills": str(rng.randint(0, 3)),
                   "status": "Active" if i % 4 else "Completed"} for i, p in enumerate(patients[:16])],
        )
    if key == "pgx-risk-queue":
        return SectionResponse(
            key=key, title="PGx Risk Queue", description="Pharmacogenomic flags awaiting clinician review. Flags are informational only.", is_demo=True, notice=DEMO_NOTICE,
            columns=[_c("flag_id", "Flag ID"), _c("patient", "Patient"), _c("gene", "Gene"), _c("phenotype", "Phenotype"),
                     _c("medication", "Related medication"), _c("priority", "Priority", "badge"), _c("flagged", "Flagged", "date")],
            rows=[{"flag_id": f"PGX-{701 + i}", "patient": f"{p.name} ({p.patient_id})", "gene": _GENES[i % 4],
                   "phenotype": ["Poor metabolizer", "Intermediate metabolizer", "Decreased function", "Rapid metabolizer"][i % 4],
                   "medication": ["Clopidogrel", "Sertraline", "Atorvastatin", "Omeprazole"][i % 4],
                   "priority": ["High", "Moderate", "Moderate", "Low"][i % 4],
                   "flagged": (today - timedelta(days=i)).isoformat()} for i, p in enumerate(patients[:9])],
        )
    if key == "clinical-alerts":
        ov = doctor_overview("30d")
        return SectionResponse(
            key=key, title="Clinical Alerts", description="All alerts across your patient panel.", is_demo=True, notice=DEMO_NOTICE,
            columns=[_c("id", "Alert ID"), _c("severity", "Severity", "badge"), _c("title", "Alert"), _c("detail", "Detail"), _c("patient_id", "Patient ID")],
            rows=[{"id": a.id, "severity": a.severity.capitalize() if a.severity != "info" else "Informational",
                   "title": a.title, "detail": a.detail, "patient_id": a.patient_id} for a in ov.alerts],
        )
    if key == "medicine-schedule":
        return SectionResponse(
            key=key, title="Medicine Schedule", description="Medication adherence across your panel this week.", is_demo=True, notice=DEMO_NOTICE,
            columns=[_c("patient", "Patient"), _c("medication", "Medication"), _c("times", "Scheduled times"),
                     _c("adherence", "7-day adherence"), _c("status", "Status", "badge")],
            rows=[{"patient": f"{p.name} ({p.patient_id})", "medication": _MEDS[(i * 2) % len(_MEDS)],
                   "times": ["08:00", "08:00 · 20:00", "21:30", "07:30 · 13:00"][i % 4],
                   "adherence": f"{[96, 71, 88, 54, 100, 83][i % 6]}%",
                   "status": "On track" if [96, 71, 88, 54, 100, 83][i % 6] >= 80 else "Needs attention"}
                  for i, p in enumerate(patients[:12])],
        )
    if key == "audit-logs":
        actions = ["Viewed patient record", "Updated prescription", "Signed genetic report", "Exported summary", "Signed in", "Acknowledged alert"]
        return SectionResponse(
            key=key, title="Audit Logs", description="Access and change history for your workspace.", is_demo=True, notice=DEMO_NOTICE,
            columns=[_c("time", "Timestamp", "date"), _c("actor", "User"), _c("action", "Action"), _c("target", "Target"), _c("ip", "IP address")],
            rows=[{"time": _iso_ago(i * 2.7), "actor": "You", "action": actions[i % len(actions)],
                   "target": patients[i % len(patients)].patient_id, "ip": f"10.0.{i % 4}.{20 + i}"} for i in range(18)],
        )
    return None


PATIENT_SECTIONS = {
    "genetic-report": ("My Genetic Report", [_c("gene", "Gene"), _c("result", "Result"), _c("status", "Status", "badge")]),
    "allergies": ("My Allergies", [_c("allergen", "Allergen"), _c("reaction", "Reported reaction"), _c("severity", "Severity", "badge")]),
    "prescriptions": ("My Prescriptions", [_c("medication", "Medication"), _c("doctor", "Doctor"), _c("date", "Prescribed", "date")]),
    "medicine-schedule": ("Medicine Schedule", [_c("time", "Time"), _c("medicine", "Medicine"), _c("status", "Status", "badge")]),
}


def patient_section(key: str) -> SectionResponse | None:
    if key not in PATIENT_SECTIONS:
        return None
    title, cols = PATIENT_SECTIONS[key]
    return SectionResponse(key=key, title=title, description="No records yet.", is_demo=False,
                           notice="This module is not available yet. Your records will appear here once it launches.",
                           columns=cols, rows=[])
