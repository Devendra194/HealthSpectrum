import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, Hourglass, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import AuthBrandPanel from "@/components/qhs/AuthBrandPanel";
import { QhsLogo } from "@/components/qhs/Logo";
import RoleToggle from "@/components/qhs/RoleToggle";
import { Field, FieldError, PasswordInput, PasswordStrength, inputCls, inputErrCls } from "@/components/qhs/FormBits";
import { apiPost } from "@/lib/api";
import { parseApiError, validateEmail, validateName, validatePassword, validatePhone, validateRequired } from "@/lib/auth";
import type { DoctorRegisterRequest, RegisterResponse, Role } from "@/lib/types";
import { cn } from "@/lib/utils";

const DOCTOR_FIELDS = [
  ["medical_registration_number", "Medical registration number", "e.g. MC-123456"],
  ["medical_council", "Medical council", "e.g. State Medical Council"],
  ["qualification", "Qualification", "e.g. MBBS, MD"],
  ["specialization", "Specialization", "e.g. Cardiology"],
  ["hospital_name", "Hospital or clinic", "e.g. City General Hospital"],
  ["years_of_experience", "Years of experience", "e.g. 8"],
  ["city", "City", "e.g. Pune"],
  ["state", "State", "e.g. Maharashtra"],
] as const;
type DoctorKey = (typeof DOCTOR_FIELDS)[number][0];
type Form = { full_name: string; email: string; phone: string; password: string; confirm_password: string; role: Role; accept_terms: boolean } & Record<DoctorKey, string>;
type Errors = Partial<Record<keyof Form, string | null>>;

function validate(f: Form): Errors {
  const e: Errors = {
    full_name: validateName(f.full_name),
    email: validateEmail(f.email),
    phone: validatePhone(f.phone),
    password: validatePassword(f.password),
    confirm_password: !f.confirm_password ? "Please confirm your password" : f.confirm_password !== f.password ? "Passwords do not match" : null,
    accept_terms: f.accept_terms ? null : "You must accept the terms and conditions",
  };
  if (f.role === "doctor") {
    for (const [k, label] of DOCTOR_FIELDS) {
      if (k === "years_of_experience") {
        const n = Number(f[k]);
        e[k] = f[k].trim() === "" || !Number.isInteger(n) || n < 0 || n > 70 ? "Enter a whole number between 0 and 70" : null;
      } else {
        e[k] = validateRequired(f[k], label);
      }
    }
  }
  return e;
}

const EMPTY: Form = {
  full_name: "", email: "", phone: "", password: "", confirm_password: "", role: "patient", accept_terms: false,
  medical_registration_number: "", medical_council: "", qualification: "", specialization: "", hospital_name: "",
  years_of_experience: "", city: "", state: "",
};

export default function Register() {
  const navigate = useNavigate();
  const [form, setForm] = useState<Form>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [pending, setPending] = useState<RegisterResponse | null>(null);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const blur = (k: keyof Errors) => () => {
    const v = form[k];
    if (v === "" || v === false) return;
    setErrors((e) => ({ ...e, [k]: validate(form)[k] }));
  };

  const register = useMutation({
    mutationFn: (f: Form) => {
      const base = { full_name: f.full_name.trim(), email: f.email.trim(), phone_number: f.phone.trim(), password: f.password, confirm_password: f.confirm_password, accept_terms: f.accept_terms };
      if (f.role === "patient") return apiPost<RegisterResponse>("/auth/register/patient", base);
      const body: DoctorRegisterRequest = {
        ...base,
        medical_registration_number: f.medical_registration_number.trim(), medical_council: f.medical_council.trim(),
        qualification: f.qualification.trim(), specialization: f.specialization.trim(), hospital_name: f.hospital_name.trim(),
        years_of_experience: Number(f.years_of_experience), city: f.city.trim(), state: f.state.trim(),
      };
      return apiPost<RegisterResponse>("/auth/register/doctor", body);
    },
    onSuccess: (res) => {
      if (res.requires_verification) {
        setPending(res);
        return;
      }
      toast.success(res.message);
      navigate(`/login?role=${res.user.role}&email=${encodeURIComponent(res.user.email)}`);
    },
    onError: (err) => {
      const p = parseApiError(err);
      if ((err as { status?: number }).status === 409) {
        setErrors((e) => ({ ...e, email: p.message }));
        return;
      }
      const { phone_number, ...rest } = p.fields;
      setErrors((e) => ({ ...e, ...rest, ...(phone_number ? { phone: phone_number } : {}) }));
      setBanner(p.message);
    },
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (register.isPending) return;
    setBanner(null);
    const next = validate(form);
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;
    register.mutate(form);
  };

  const text = (key: "full_name" | "email" | "phone" | DoctorKey, label: string, type: string, placeholder: string, autoComplete: string) => (
    <Field key={key} id={`register-${key}`} label={label} error={errors[key]}>
      <Input
        id={`register-${key}`}
        type={type}
        value={form[key]}
        onChange={(e) => set(key, e.target.value)}
        onBlur={blur(key)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        aria-invalid={!!errors[key] || undefined}
        data-testid={`register-${key.replaceAll("_", "-")}-input`}
        className={cn(inputCls, errors[key] && inputErrCls)}
      />
    </Field>
  );

  return (
    <div className="grid min-h-screen grid-cols-1 bg-page lg:grid-cols-12">
      <AuthBrandPanel
        eyebrow="Join the spectrum"
        title="One account. A clearer picture of health."
        subtitle="Patients get instant access. Doctor accounts are verified by our team before activation to keep the care network trusted."
      />

      <main className="flex items-center justify-center p-6 sm:p-10 lg:col-span-7 lg:p-14">
        <div className="w-full max-w-[560px] animate-rise">
          <div className="mb-8 lg:hidden">
            <QhsLogo />
          </div>
          <div className="rounded-2xl border border-soft-border bg-white p-8 shadow-xl shadow-navy/5 sm:p-10">
            {pending ? (
              <div data-testid="register-pending-approval" className="text-center">
                <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-[#FEF3C7] text-[#B45309]">
                  <Hourglass className="size-7" />
                </span>
                <h1 className="mt-5 font-heading text-2xl font-bold text-navy">Registration received</h1>
                <p className="mt-3 text-muted-ink" data-testid="register-pending-message">
                  Thanks, {pending.user.full_name.split(" ")[0]}. {pending.message}
                </p>
                <div className="mt-6 rounded-xl border border-[#F59E0B]/30 bg-[#FEF3C7] p-4 text-left text-sm text-[#92400E]">
                  Doctor accounts are reviewed for clinical verification. Sign in with{" "}
                  <strong>{pending.user.email}</strong> to check your verification status.
                </div>
                <Link
                  to={`/login?role=doctor&email=${encodeURIComponent(pending.user.email)}`}
                  className="mt-7 inline-flex h-11 items-center gap-2 rounded-lg bg-teal px-6 font-semibold text-white transition-colors hover:bg-teal-hover"
                  data-testid="register-pending-go-login"
                >
                  Back to sign in <ArrowRight className="size-4" />
                </Link>
              </div>
            ) : (
              <>
                <h1 className="font-heading text-3xl font-bold tracking-tight text-navy" data-testid="register-heading">
                  Create your account
                </h1>
                <p className="mt-2 text-muted-ink">Choose your role and tell us a little about yourself.</p>

                <form className="mt-7 space-y-5" onSubmit={onSubmit} noValidate data-testid="register-form">
                  <RoleToggle value={form.role} onChange={(r: Role) => set("role", r)} idPrefix="register" />
                  {form.role === "doctor" && (
                    <p className="rounded-lg bg-light-teal px-3.5 py-2.5 text-sm text-navy" data-testid="register-doctor-note">
                      Doctor accounts require verification by a QHS administrator before clinical features unlock.
                    </p>
                  )}

                  {banner && (
                    <div role="alert" data-testid="register-error-alert" className="flex items-start gap-3 rounded-xl border border-destructive/20 bg-[#FEE2E2] p-3.5 text-sm text-[#9B1C1C]">
                      <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {banner}
                    </div>
                  )}

                  {text("full_name", "Full name", "text", "Alex Morgan", "name")}
                  <div className="grid gap-5 sm:grid-cols-2">
                    {text("email", "Email address", "email", "you@example.com", "email")}
                    {text("phone", "Phone number", "tel", "+1 555 010 0000", "tel")}
                  </div>

                  {form.role === "doctor" && (
                    <div className="grid gap-5 sm:grid-cols-2" data-testid="register-doctor-fields">
                      {DOCTOR_FIELDS.map(([k, label, ph]) => text(k, label, k === "years_of_experience" ? "number" : "text", ph, "off"))}
                    </div>
                  )}

                  <Field id="register-password" label="Password" error={errors.password}>
                    <PasswordInput
                      id="register-password"
                      value={form.password}
                      onChange={(v) => set("password", v)}
                      onBlur={blur("password")}
                      invalid={!!errors.password}
                      autoComplete="new-password"
                      testId="register-password-input"
                    />
                    <PasswordStrength value={form.password} testId="register-password-strength" />
                  </Field>

                  <Field id="register-confirm_password" label="Confirm password" error={errors.confirm_password}>
                    <PasswordInput
                      id="register-confirm_password"
                      value={form.confirm_password}
                      onChange={(v) => set("confirm_password", v)}
                      onBlur={blur("confirm_password")}
                      invalid={!!errors.confirm_password}
                      autoComplete="new-password"
                      testId="register-confirm-password-input"
                    />
                  </Field>

                  <div>
                    <div className="flex items-start gap-2.5">
                      <Checkbox
                        id="register-terms"
                        checked={form.accept_terms}
                        onCheckedChange={(c) => {
                          set("accept_terms", c === true);
                          if (c === true) setErrors((e) => ({ ...e, accept_terms: null }));
                        }}
                        data-testid="register-terms-checkbox"
                        className="mt-0.5"
                      />
                      <Label htmlFor="register-terms" className="cursor-pointer text-sm font-normal leading-snug text-muted-ink">
                        I agree to the QHS Terms of Service and Privacy Policy, and confirm I'm using synthetic test data in this prototype.
                      </Label>
                    </div>
                    <FieldError id="register-accept_terms-error" message={errors.accept_terms} />
                  </div>

                  <button
                    type="submit"
                    disabled={register.isPending}
                    data-testid="register-submit-button"
                    className="group flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-teal px-6 font-semibold text-white shadow-sm transition-[background-color,box-shadow,transform] duration-150 hover:bg-teal-hover hover:shadow-md active:scale-[0.99] disabled:opacity-60"
                  >
                    {register.isPending && <Loader2 className="size-4 animate-spin" />}
                    Create {form.role === "doctor" ? "Doctor" : "Patient"} account
                    {!register.isPending && <ArrowRight className="size-4 transition-transform duration-150 group-hover:translate-x-0.5" />}
                  </button>
                </form>

                <p className="mt-7 text-center text-sm text-muted-ink">
                  Already have an account?{" "}
                  <Link to="/login" className="font-semibold text-teal hover:text-teal-hover hover:underline" data-testid="register-login-link">
                    Sign in
                  </Link>
                </p>
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
