"""Doctor access scope: only patients with an approved care link."""
import uuid

from sqlalchemy import select

from models.care_link import CareLink


def linked_patient_ids(doctor_id: uuid.UUID):
    return select(CareLink.patient_id).where(CareLink.doctor_id == doctor_id, CareLink.status == "approved")
