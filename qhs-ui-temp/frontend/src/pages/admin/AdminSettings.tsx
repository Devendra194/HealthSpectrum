import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Loader2, LogOut, Save, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { ErrorState, LiveBadge, Panel, SkeletonRows, formatDateTime } from "@/components/qhs/DashBits";
import { Field, PasswordInput, PasswordStrength, inputCls, inputErrCls } from "@/components/qhs/FormBits";
import { apiGet, apiPatch, apiPost, apiPut } from "@/lib/api";
import { ME_KEY, parseApiError, validateName, validatePassword, validatePhone } from "@/lib/auth";
import type { AdminPreferences, AdminSettingsResponse, AdminUser, ChangePasswordRequest, MessageResponse } from "@/lib/types";
import { cn } from "@/lib/utils";

const btn = "inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors disabled:opacity-60";
const KEY = ["admin", "settings"];

function ProfileCard({ profile }: { profile: AdminUser }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ full_name: profile.full_name, phone: profile.phone });
  const [errors, setErrors] = useState<{ full_name?: string | null; phone?: string | null }>({});
  useEffect(() => setF({ full_name: profile.full_name, phone: profile.phone }), [profile.full_name, profile.phone]);
  const save = useMutation({
    mutationFn: () => apiPatch<AdminUser>("/admin/settings/profile", f),
    onSuccess: () => {
      toast.success("Profile updated");
      qc.invalidateQueries({ queryKey: KEY });
      qc.invalidateQueries({ queryKey: ME_KEY });
    },
    onError: (err) => setErrors(parseApiError(err).fields),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next = { full_name: validateName(f.full_name), phone: validatePhone(f.phone) };
    setErrors(next);
    if (!next.full_name && !next.phone) save.mutate();
  };
  return (
    <Panel title="Admin profile" testId="admin-profile-panel" action={<LiveBadge />}>
      <form onSubmit={submit} className="space-y-4" noValidate data-testid="admin-profile-form">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="admin-profile-name" label="Full name" error={errors.full_name}>
            <Input id="admin-profile-name" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} data-testid="admin-profile-name-input" className={cn(inputCls, errors.full_name && inputErrCls)} />
          </Field>
          <Field id="admin-profile-phone" label="Phone" error={errors.phone}>
            <Input id="admin-profile-phone" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} data-testid="admin-profile-phone-input" className={cn(inputCls, errors.phone && inputErrCls)} />
          </Field>
        </div>
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          {[["Email", profile.email], ["Role", "Admin"], ["Last sign-in", profile.last_login_at ? formatDateTime(profile.last_login_at) : "—"]].map(([k, v]) => (
            <div key={k} className="rounded-xl bg-page p-3"><dt className="text-xs text-muted-ink">{k}</dt><dd className="truncate font-medium text-navy" data-testid={`admin-profile-${k.toLowerCase().replace(/\s+/g, "-")}`}>{v}</dd></div>
          ))}
        </dl>
        <p className="text-xs text-muted-ink">Email and role changes for admin accounts are made from the server for security.</p>
        <button type="submit" disabled={save.isPending} className={cn(btn, "bg-teal text-white hover:bg-teal-hover")} data-testid="admin-profile-save">
          {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save profile
        </button>
      </form>
    </Panel>
  );
}

function PasswordCard() {
  const [f, setF] = useState<ChangePasswordRequest>({ current_password: "", new_password: "", confirm_password: "" });
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const change = useMutation({
    mutationFn: () => apiPost<MessageResponse>("/admin/settings/password", f),
    onSuccess: (r) => {
      toast.success(r.message);
      setF({ current_password: "", new_password: "", confirm_password: "" });
      setErrors({});
    },
    onError: (err) => {
      const p = parseApiError(err);
      setErrors({ ...p.fields, current_password: p.fields.current_password ?? (p.message.includes("Current password") ? p.message : null), general: Object.keys(p.fields).length ? null : p.message });
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next = {
      current_password: f.current_password ? null : "Enter your current password",
      new_password: validatePassword(f.new_password) ?? (f.new_password === f.current_password ? "New password must be different" : null),
      confirm_password: f.confirm_password !== f.new_password ? "Passwords do not match" : null,
    };
    setErrors(next);
    if (!Object.values(next).some(Boolean)) change.mutate();
  };
  return (
    <Panel title="Change password" testId="admin-password-panel">
      <form onSubmit={submit} className="space-y-4" noValidate data-testid="admin-password-form">
        {errors.general && <div role="alert" className="rounded-lg border border-destructive/20 bg-[#FEE2E2] p-3 text-sm text-[#9B1C1C]" data-testid="admin-password-error">{errors.general}</div>}
        <Field id="admin-current-password" label="Current password" error={errors.current_password}>
          <PasswordInput id="admin-current-password" value={f.current_password} onChange={(v) => setF({ ...f, current_password: v })} invalid={!!errors.current_password} autoComplete="current-password" testId="admin-current-password-input" />
        </Field>
        <Field id="admin-new-password" label="New password" error={errors.new_password}>
          <PasswordInput id="admin-new-password" value={f.new_password} onChange={(v) => setF({ ...f, new_password: v })} invalid={!!errors.new_password} autoComplete="new-password" testId="admin-new-password-input" />
          <PasswordStrength value={f.new_password} testId="admin-new-password-strength" />
        </Field>
        <Field id="admin-confirm-password" label="Confirm new password" error={errors.confirm_password}>
          <PasswordInput id="admin-confirm-password" value={f.confirm_password} onChange={(v) => setF({ ...f, confirm_password: v })} invalid={!!errors.confirm_password} autoComplete="new-password" testId="admin-confirm-password-input" />
        </Field>
        <button type="submit" disabled={change.isPending} className={cn(btn, "bg-navy text-white hover:bg-deep-navy")} data-testid="admin-password-submit">
          {change.isPending ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />} Update password
        </button>
      </form>
    </Panel>
  );
}

function PreferencesCard({ prefs }: { prefs: AdminPreferences }) {
  const qc = useQueryClient();
  const [p, setP] = useState(prefs);
  useEffect(() => setP(prefs), [prefs]);
  const save = useMutation({
    mutationFn: (next: AdminPreferences) => apiPut<AdminPreferences>("/admin/settings/preferences", next),
    onSuccess: () => { toast.success("Settings saved"); qc.invalidateQueries({ queryKey: KEY }); },
    onError: (err) => toast.error(parseApiError(err).message),
  });
  const revoke = useMutation({
    mutationFn: () => apiPost<MessageResponse>("/admin/settings/revoke-sessions"),
    onSuccess: (r) => toast.success(r.message),
    onError: (err) => toast.error(parseApiError(err).message),
  });
  const dirty = JSON.stringify(p) !== JSON.stringify(prefs);
  const toggles = [
    ["notify_new_doctor", "New doctor verification requests"],
    ["notify_security", "Security alerts (failed sign-ins, deactivations)"],
    ["notify_weekly_digest", "Weekly platform summary"],
  ] as const;
  return (
    <>
      <Panel title="Session & security" testId="admin-session-panel">
        <div className="space-y-4">
          <div>
            <label htmlFor="session-timeout" className="mb-1.5 block text-sm font-medium text-navy">Admin session timeout</label>
            <select id="session-timeout" value={p.session_timeout_minutes} onChange={(e) => setP({ ...p, session_timeout_minutes: Number(e.target.value) })} data-testid="session-timeout-select"
              className="h-10 w-full rounded-lg border border-soft-border bg-white px-3 text-sm text-navy focus:border-teal focus:outline-none">
              {[15, 30, 60, 120, 240, 480].map((m) => <option key={m} value={m}>{m < 60 ? `${m} minutes` : `${m / 60} hour${m > 60 ? "s" : ""}`}</option>)}
            </select>
            <p className="mt-1.5 text-xs text-muted-ink">Applies from your next sign-in. Admin sessions never use "remember me".</p>
          </div>
          <div className="flex items-start gap-3 rounded-xl bg-page p-4">
            <ShieldCheck className="mt-0.5 size-5 text-teal" />
            <div className="flex-1">
              <div className="text-sm font-semibold text-navy">Sign out other sessions</div>
              <p className="text-xs text-muted-ink">Ends every admin session except this browser.</p>
            </div>
            <button onClick={() => revoke.mutate()} disabled={revoke.isPending} className={cn(btn, "border border-soft-border bg-white text-navy hover:border-teal hover:text-teal")} data-testid="revoke-sessions-button">
              {revoke.isPending ? <Loader2 className="size-4 animate-spin" /> : <LogOut className="size-4" />} Sign out others
            </button>
          </div>
        </div>
      </Panel>
      <Panel title="Notification preferences" testId="admin-notifications-panel">
        <ul className="space-y-3">
          {toggles.map(([k, label]) => (
            <li key={k} className="flex items-center justify-between gap-4">
              <span className="text-sm text-navy">{label}</span>
              <button role="switch" aria-checked={p[k]} onClick={() => setP({ ...p, [k]: !p[k] })} data-testid={`pref-${k}`}
                className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors", p[k] ? "bg-teal" : "bg-soft-border")}>
                <span className={cn("absolute left-0 top-0.5 size-5 rounded-full bg-white shadow transition-transform", p[k] ? "translate-x-5.5" : "translate-x-0.5")} />
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted-ink">Preferences are saved to your account. Email delivery for these notifications is not switched on yet.</p>
      </Panel>
      <div className="flex justify-end">
        <button onClick={() => save.mutate(p)} disabled={!dirty || save.isPending} className={cn(btn, "bg-teal text-white hover:bg-teal-hover")} data-testid="save-preferences-button">
          {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save settings
        </button>
      </div>
    </>
  );
}

export default function AdminSettings({ view }: { view: "settings" | "profile" }) {
  const q = useQuery({ queryKey: KEY, queryFn: () => apiGet<AdminSettingsResponse>("/admin/settings") });
  const data = q.isError ? undefined : q.data;
  return (
    <div className="space-y-6 animate-rise">
      <div>
        <h1 className="font-heading text-2xl font-bold tracking-tight text-navy sm:text-3xl" data-testid="admin-settings-title">{view === "profile" ? "My Profile" : "System Settings"}</h1>
        <p className="mt-1 text-muted-ink">{view === "profile" ? "Your admin account details and password." : "Profile, password, session security and notifications."}</p>
      </div>
      {q.isPending ? <SkeletonRows rows={6} /> : q.isError ? <ErrorState onRetry={() => q.refetch()} /> : data && (
        <div className="grid gap-6 xl:grid-cols-2">
          <div className="space-y-6">
            <ProfileCard profile={data.profile} />
            {view === "profile" && <PasswordCard />}
          </div>
          <div className="space-y-6">
            {view === "settings" ? (
              <>
                <PasswordCard />
                <PreferencesCard prefs={data.preferences} />
              </>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
