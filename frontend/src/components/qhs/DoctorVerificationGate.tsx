import { Hourglass, LogOut, ShieldX } from "lucide-react";
import { QhsLogo } from "@/components/qhs/Logo";
import { endSession } from "@/lib/session";
import type { User } from "@/lib/types";

/** Shown instead of the doctor workspace until an administrator verifies the account. No clinical data is loaded. */
export default function DoctorVerificationGate({ user }: { user: User }) {
  const rejected = user.doctor?.verification_status === "rejected";
  return (
    <div className="relative grid min-h-screen place-items-center overflow-hidden bg-page p-6">
      <div className="pointer-events-none absolute -left-32 -top-32 size-96 rounded-full bg-light-teal blur-3xl" />
      <div className="relative w-full max-w-[520px] animate-rise">
        <div className="mb-8"><QhsLogo /></div>
        <div className="rounded-2xl border border-soft-border bg-white p-8 text-center shadow-xl shadow-navy/5 sm:p-10" data-testid="doctor-verification-gate">
          <span className={`mx-auto grid size-14 place-items-center rounded-2xl ${rejected ? "bg-[#FEE2E2] text-[#9B1C1C]" : "bg-[#FEF3C7] text-[#B45309]"}`}>
            {rejected ? <ShieldX className="size-7" /> : <Hourglass className="size-7" />}
          </span>
          <h1 className="mt-5 font-heading text-2xl font-bold text-navy" data-testid="doctor-verification-gate-title">
            {rejected ? "Verification not approved" : "Verification pending"}
          </h1>
          <p className="mt-3 text-muted-ink" data-testid="doctor-verification-gate-message">
            {rejected
              ? `Dr. ${user.full_name}, your registration could not be approved. Please contact QHS support for details.`
              : `Thanks, Dr. ${user.full_name}. A QHS administrator is reviewing your professional details. Clinical features and patient records unlock once your account is verified.`}
          </p>
          <dl className="mt-6 grid gap-3 rounded-xl bg-page p-4 text-left text-sm sm:grid-cols-2">
            <div><dt className="text-xs text-muted-ink">Registration no.</dt><dd className="font-semibold text-navy">{user.doctor?.medical_registration_number}</dd></div>
            <div><dt className="text-xs text-muted-ink">Specialization</dt><dd className="font-semibold text-navy">{user.doctor?.specialization}</dd></div>
            <div><dt className="text-xs text-muted-ink">Hospital</dt><dd className="font-semibold text-navy">{user.doctor?.hospital_name}</dd></div>
            <div><dt className="text-xs text-muted-ink">Status</dt><dd className="font-semibold capitalize text-navy" data-testid="doctor-verification-gate-status">{user.doctor?.verification_status}</dd></div>
          </dl>
          <button
            onClick={() => void endSession("/login")}
            data-testid="doctor-verification-gate-logout"
            className="mt-7 inline-flex h-11 items-center gap-2 rounded-lg border border-soft-border px-6 font-semibold text-navy transition-colors hover:border-teal hover:text-teal"
          >
            <LogOut className="size-4" /> Sign out
          </button>
        </div>
      </div>
    </div>
  );
}
