import { useState } from "react";
import { BadgeCheck, Bell, Building2, CalendarDays, IdCard, KeyRound, Mail, Phone, ShieldCheck, Stethoscope, UserRound } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { DemoBadge, Panel, SkeletonRows, formatDate } from "@/components/qhs/DashBits";
import { useMe } from "@/lib/auth";
import type { Role } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Real account details from GET /api/auth/me (PostgreSQL). Used for My Profile and Settings. */
export default function AccountPage({ role, mode }: { role: Role; mode: "profile" | "settings" }) {
  const { data: user, isPending } = useMe();
  const [prefs, setPrefs] = useState({ email: true, reminders: true, digest: false });

  const rows = user
    ? [
        { label: "Full name", value: role === "doctor" ? `Dr. ${user.full_name}` : user.full_name, Icon: UserRound, testId: "account-full-name" },
        ...(user.patient ? [{ label: "QHS Health ID", value: user.patient.health_id, Icon: IdCard, testId: "account-health-id" }] : []),
        { label: "Email", value: user.email, Icon: Mail, testId: "account-email" },
        { label: "Phone", value: user.phone_number, Icon: Phone, testId: "account-phone" },
        { label: "Role", value: role === "doctor" ? "Doctor" : "Patient", Icon: BadgeCheck, testId: "account-role" },
        { label: "Account status", value: user.account_status === "active" ? "Active" : "Suspended", Icon: ShieldCheck, testId: "account-status" },
        { label: "Member since", value: formatDate(user.created_at), Icon: CalendarDays, testId: "account-created" },
        ...(user.doctor
          ? [
              { label: "Specialization", value: user.doctor.specialization, Icon: Stethoscope, testId: "account-specialization" },
              { label: "Hospital", value: user.doctor.hospital_name, Icon: Building2, testId: "account-hospital" },
              { label: "Registration no.", value: `${user.doctor.medical_registration_number} · ${user.doctor.medical_council}`, Icon: IdCard, testId: "account-registration" },
              { label: "Verification", value: user.doctor.verification_status === "verified" ? "Verified by QHS admin" : user.doctor.verification_status, Icon: BadgeCheck, testId: "account-verification" },
            ]
          : []),
        ...(user.patient
          ? [
              { label: "Date of birth", value: user.patient.date_of_birth ? formatDate(user.patient.date_of_birth) : "Not provided", Icon: CalendarDays, testId: "account-dob" },
              { label: "Blood group", value: user.patient.blood_group ?? "Not provided", Icon: ShieldCheck, testId: "account-blood-group" },
              { label: "Emergency contact", value: user.patient.emergency_contact ?? "Not provided", Icon: Phone, testId: "account-emergency-contact" },
              { label: "City / State", value: [user.patient.city, user.patient.state].filter(Boolean).join(", ") || "Not provided", Icon: Building2, testId: "account-location" },
            ]
          : []),
      ]
    : [];

  return (
    <div className="space-y-6 animate-rise">
      <div>
        <h1 className="font-heading text-2xl font-bold tracking-tight text-navy sm:text-3xl" data-testid="account-page-title">
          {mode === "profile" ? "My Profile" : "Settings"}
        </h1>
        <p className="mt-1 text-muted-ink">Account details stored securely in QHS.</p>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Panel title="Account details" className="xl:col-span-2" testId="account-details-panel"
          action={<span className="rounded-full bg-light-teal px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-teal">Live data</span>}
        >
          {isPending ? (
            <SkeletonRows rows={4} />
          ) : (
            <dl className="grid gap-3 sm:grid-cols-2">
              {rows.map(({ label, value, Icon, testId }) => (
                <div key={label} className="flex items-center gap-3 rounded-xl bg-page p-3.5">
                  <span className="grid size-9 place-items-center rounded-lg bg-white text-teal shadow-sm"><Icon className="size-4" /></span>
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-ink">{label}</dt>
                    <dd className="truncate text-sm font-semibold text-navy" data-testid={testId}>{value}</dd>
                  </div>
                </div>
              ))}
            </dl>
          )}
          {mode === "profile" && role === "patient" && (
            <p className="mt-4 text-xs text-muted-ink">Date of birth, blood group and emergency contact will be editable when the profile module is added.</p>
          )}
        </Panel>

        <div className="space-y-6">
          <Panel title="Security" testId="security-panel">
            <p className="text-sm text-muted-ink">Change your password using a secure, time-limited email link.</p>
            <Link to="/forgot-password" data-testid="security-reset-password-link" className="mt-4 inline-flex h-10 items-center gap-2 rounded-lg border border-soft-border px-4 text-sm font-semibold text-navy transition-colors hover:border-teal hover:text-teal">
              <KeyRound className="size-4" /> Reset password
            </Link>
          </Panel>

          {mode === "settings" && (
            <Panel title="Notifications" demo testId="notification-prefs-panel">
              <ul className="space-y-3">
                {([
                  ["email", "Email notifications"],
                  ["reminders", role === "doctor" ? "Critical alert notifications" : "Medicine reminders"],
                  ["digest", "Weekly summary"],
                ] as const).map(([k, label]) => (
                  <li key={k} className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-sm text-navy"><Bell className="size-4 text-teal" /> {label}</span>
                    <button
                      role="switch"
                      aria-checked={prefs[k]}
                      data-testid={`pref-toggle-${k}`}
                      onClick={() => {
                        setPrefs((p) => ({ ...p, [k]: !p[k] }));
                        toast.success("Preference updated (demo — not saved)");
                      }}
                      className={cn("relative h-6 w-11 rounded-full transition-colors", prefs[k] ? "bg-teal" : "bg-soft-border")}
                    >
                      <span className={cn("absolute left-0 top-0.5 size-5 rounded-full bg-white shadow transition-transform", prefs[k] ? "translate-x-5.5" : "translate-x-0.5")} />
                    </button>
                  </li>
                ))}
              </ul>
              <div className="mt-3"><DemoBadge label="Not saved yet" /></div>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
