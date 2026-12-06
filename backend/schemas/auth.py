"""Auth request/response schemas. Mirrored by hand in frontend/src/lib/types.ts."""
import re
import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from schemas.doctor import DoctorOut
from schemas.patient import PatientOut

NAME_RE = re.compile(r"^[A-Za-z][A-Za-z .'\-]*$")
PHONE_RE = re.compile(r"^\+?[0-9 ()\-]{7,20}$")
TEXT_RE = re.compile(r"^[\w .,'()&/\-]+$", re.UNICODE)


def clean_name(v: str) -> str:
    v = " ".join(v.split())
    if len(v) < 2 or len(v) > 100 or not NAME_RE.match(v):
        raise ValueError("Full name may contain only letters, spaces, apostrophes, dots and hyphens")
    return v


def clean_phone(v: str) -> str:
    v = v.strip()
    digits = re.sub(r"\D", "", v)
    if not PHONE_RE.match(v) or not 7 <= len(digits) <= 15:
        raise ValueError("Enter a valid phone number (7-15 digits, optional leading +)")
    return v


def clean_text(v: str, label: str = "This field") -> str:
    v = " ".join(v.split())
    if len(v) < 2:
        raise ValueError(f"{label} is required")
    if not TEXT_RE.match(v):
        raise ValueError(f"{label} contains unsupported characters")
    return v


def validate_password_strength(v: str) -> str:
    if len(v) < 8:
        raise ValueError("Password must be at least 8 characters")
    if len(v) > 128:
        raise ValueError("Password must be at most 128 characters")
    for pattern, msg in ((r"[a-z]", "a lowercase letter"), (r"[A-Z]", "an uppercase letter"),
                         (r"\d", "a number"), (r"[^A-Za-z0-9]", "a special character")):
        if not re.search(pattern, v):
            raise ValueError(f"Password must contain {msg}")
    return v


class _RegisterBase(BaseModel):
    full_name: str
    email: EmailStr
    phone_number: str
    password: str
    confirm_password: str
    accept_terms: bool

    _n = field_validator("full_name")(lambda cls, v: clean_name(v))
    _p = field_validator("phone_number")(lambda cls, v: clean_phone(v))
    _e = field_validator("email")(lambda cls, v: v.strip().lower())
    _pw = field_validator("password")(lambda cls, v: validate_password_strength(v))

    @field_validator("accept_terms")
    @classmethod
    def _terms(cls, v: bool) -> bool:
        if not v:
            raise ValueError("You must accept the terms and conditions")
        return v

    @model_validator(mode="after")
    def _match(self):
        if self.password != self.confirm_password:
            raise ValueError("Passwords do not match")
        return self


class PatientRegisterRequest(_RegisterBase):
    date_of_birth: date | None = None
    gender: Literal["female", "male", "other", "prefer_not_to_say"] | None = None
    blood_group: Literal["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] | None = None
    emergency_contact: str | None = Field(default=None, max_length=100)
    city: str | None = Field(default=None, max_length=100)
    state: str | None = Field(default=None, max_length=100)

    @field_validator("date_of_birth")
    @classmethod
    def _dob(cls, v: date | None) -> date | None:
        if v and (v > date.today() or v.year < 1900):
            raise ValueError("Enter a valid date of birth")
        return v


class DoctorRegisterRequest(_RegisterBase):
    medical_registration_number: str = Field(max_length=50)
    medical_council: str = Field(max_length=150)
    qualification: str = Field(max_length=150)
    specialization: str = Field(max_length=150)
    hospital_name: str = Field(max_length=200)
    years_of_experience: int = Field(ge=0, le=70)
    city: str = Field(max_length=100)
    state: str = Field(max_length=100)

    @field_validator("medical_registration_number")
    @classmethod
    def _reg(cls, v: str) -> str:
        v = v.strip().upper()
        if not re.fullmatch(r"[A-Z0-9/\-]{3,50}", v):
            raise ValueError("Use 3-50 letters, digits, '/' or '-'")
        return v

    @field_validator("medical_council", "qualification", "specialization", "hospital_name", "city", "state")
    @classmethod
    def _txt(cls, v: str, info) -> str:
        return clean_text(v, info.field_name.replace("_", " ").capitalize())


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)
    role: Literal["doctor", "patient"]
    remember_me: bool = False

    _e = field_validator("email")(lambda cls, v: v.strip().lower())


class AdminLoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)
    otp_code: str | None = Field(default=None, pattern=r"^\d{6}$")

    _e = field_validator("email")(lambda cls, v: v.strip().lower())


class ForgotPasswordRequest(BaseModel):
    email: EmailStr

    _e = field_validator("email")(lambda cls, v: v.strip().lower())


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=20, max_length=200)
    password: str
    confirm_password: str

    _pw = field_validator("password")(lambda cls, v: validate_password_strength(v))

    @model_validator(mode="after")
    def _match(self):
        if self.password != self.confirm_password:
            raise ValueError("Passwords do not match")
        return self


class UserOut(BaseModel):
    """Public user shape. Never includes password_hash or MFA secret."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    full_name: str
    email: str
    phone_number: str
    role: Literal["doctor", "patient", "admin"]
    account_status: Literal["active", "suspended", "deactivated"]
    email_verified: bool
    created_at: datetime
    updated_at: datetime
    last_login: datetime | None
    doctor: DoctorOut | None = None
    patient: PatientOut | None = None


class AuthResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int
    user: UserOut


class RegisterResponse(BaseModel):
    user: UserOut
    message: str
    requires_verification: bool


class MessageResponse(BaseModel):
    message: str


class ForgotPasswordResponse(BaseModel):
    message: str
    email_delivery_configured: bool
