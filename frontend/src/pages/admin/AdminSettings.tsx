import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, CircleAlert, Terminal } from "lucide-react";
import { ErrorState, LiveBadge, Panel, SkeletonRows } from "@/components/qhs/DashBits";
import { apiGet } from "@/lib/api";
import { useMe } from "@/lib/auth";
import type { SystemSettings } from "@/lib/types";

function Flag({ ok, yes, no, testId }: { ok: boolean; yes: string; no: string; testId: string }) {
  return (
    <span data-testid={testId} className={`inline-flex items-center gap-1.5 text-sm font-semibold ${ok ? "text-teal" : "text-[#B45309]"}`}>
      {ok ? <CheckCircle2 className="size-4" /> : <CircleAlert className="size-4" />} {ok ? yes : no}
    </span>
  );
}

/** Read-only view of security configuration. Values come from backend environment variables, not the UI. */
export default function AdminSettings() {
  const { data: me } = useMe();
  const q = useQuery({ queryKey: ["admin", "settings"], queryFn: () => apiGet<SystemSettings>("/admin/settings") });
  const s = q.data;
  const rows: [string, string][] = s ? [
    ["Environment", s.app_env], ["Access token lifetime", `${s.access_token_minutes} minutes`],
    ["Session without “Remember me”", `${s.session_hours} hours (browser-session cookie)`], ["“Remember me” maximum", `${s.remember_me_days} days`],
    ["Admin session", `${s.admin_session_hours} hours`], ["Password reset link", `${s.password_reset_minutes} minutes, single use`],
  ] : [];

  return (
    <div className="space-y-6 animate-rise">
      <div>
        <div className="flex items-center gap-2.5">
          <h1 className="font-heading text-2xl font-bold tracking-tight text-navy sm:text-3xl" data-testid="settings-page-title">System Settings</h1>
          <LiveBadge />
        </div>
        <p className="mt-1 text-muted-ink">Read-only. Change these through the backend environment configuration and restart the API.</p>
      </div>
      {q.isPending ? <SkeletonRows rows={5} /> : q.isError || !s ? <ErrorState onRetry={() => q.refetch()} /> : (
        <div className="grid gap-6 xl:grid-cols-3">
          <Panel title="Sessions & tokens" className="xl:col-span-2" testId="settings-sessions-panel">
            <dl className="grid gap-3 sm:grid-cols-2">
              {rows.map(([k, v]) => (
                <div key={k} className="rounded-xl bg-page p-3.5"><dt className="text-xs text-muted-ink">{k}</dt><dd className="text-sm font-semibold text-navy">{v}</dd></div>
              ))}
            </dl>
          </Panel>
          <div className="space-y-6">
            <Panel title="Integrations & security" testId="settings-security-panel">
              <ul className="space-y-3">
                <li className="flex items-center justify-between gap-2"><span className="text-sm text-navy">Email (SMTP)</span><Flag ok={s.smtp_configured} yes="Configured" no="Not configured" testId="settings-smtp-status" /></li>
                <li className="flex items-center justify-between gap-2"><span className="text-sm text-navy">Admin MFA required</span><Flag ok={s.admin_mfa_required} yes="Required" no="Optional (dev)" testId="settings-mfa-required" /></li>
                <li className="flex items-center justify-between gap-2"><span className="text-sm text-navy">Your MFA</span><Flag ok={s.my_mfa_enabled} yes="Enabled" no="Not enabled" testId="settings-my-mfa" /></li>
              </ul>
            </Panel>
            <Panel title="Server-side commands" testId="settings-cli-panel">
              <p className="text-xs text-muted-ink">Admin accounts and MFA are managed only from the server:</p>
              <pre className="mt-3 overflow-x-auto rounded-lg bg-deep-navy p-3 text-[11px] leading-relaxed text-[#E6FFFA]"><Terminal className="mb-1 size-3.5 text-[#4FD1C5]" />{`python manage.py create-admin <email> --name ".." --phone ".."
python manage.py enable-admin-mfa ${me?.email ?? "<email>"}`}</pre>
            </Panel>
          </div>
        </div>
      )}
    </div>
  );
}
