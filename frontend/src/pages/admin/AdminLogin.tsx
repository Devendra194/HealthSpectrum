import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, Loader2, Lock, Mail, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { QhsLogo } from "@/components/qhs/Logo";
import { Field, PasswordInput, inputCls, inputErrCls } from "@/components/qhs/FormBits";
import { apiPost } from "@/lib/api";
import { dashboardPath, parseApiError, validateEmail } from "@/lib/auth";
import { beginSession } from "@/lib/session";
import type { AdminLoginRequest, AuthResponse } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Separate admin sign-in. Uses the same /api/auth/login with role "admin"; the backend enforces the role. */
export default function AdminLogin() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string | null; password?: string | null }>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [otp, setOtp] = useState("");
  const [needOtp, setNeedOtp] = useState(false);

  const login = useMutation({
    mutationFn: (body: AdminLoginRequest) => apiPost<AuthResponse>("/admin/login", body),
    onSuccess: (res) => {
      beginSession(res);
      toast.success(`Welcome back, ${res.user.full_name.split(" ")[0]}`);
      navigate(dashboardPath(res.user.role), { replace: true });
    },
    onError: (err) => {
      const p = parseApiError(err);
      if (p.code === "mfa_required" || p.code === "mfa_invalid") setNeedOtp(true);
      setBanner(p.message);
    },
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const next = { email: validateEmail(email), password: password ? null : "Password is required" };
    setErrors(next);
    setBanner(null);
    if (!next.email && !next.password) login.mutate({ email: email.trim(), password, ...(needOtp && otp ? { otp_code: otp.trim() } : {}) });
  };

  return (
    <div className="relative grid min-h-screen place-items-center overflow-hidden bg-deep-navy p-6">
      <div className="pointer-events-none absolute -left-40 -top-40 size-[28rem] rounded-full bg-teal/30 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 -right-40 size-[28rem] rounded-full bg-[#102A43] blur-3xl" />
      <div className="relative w-full max-w-[460px] animate-rise">
        <div className="mb-8 flex items-center justify-between">
          <QhsLogo inverse to="/qhs-control/login" />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-[#4FD1C5]">
            <ShieldCheck className="size-3.5" /> Admin console
          </span>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white p-8 shadow-2xl sm:p-10">
          <span className="grid size-12 place-items-center rounded-xl bg-navy text-white"><Lock className="size-5" /></span>
          <h1 className="mt-5 font-heading text-3xl font-bold tracking-tight text-navy" data-testid="admin-login-heading">Admin sign in</h1>
          <p className="mt-2 text-muted-ink">Restricted to authorised QHS administrators. All activity is audited.</p>

          <form className="mt-7 space-y-5" onSubmit={onSubmit} noValidate data-testid="admin-login-form">
            {banner && (
              <div role="alert" data-testid="admin-login-error" className="flex items-start gap-3 rounded-xl border border-destructive/20 bg-[#FEE2E2] p-3.5 text-sm text-[#9B1C1C]">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {banner}
              </div>
            )}
            <Field id="admin-email" label="Admin email" error={errors.email}>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#9FB3C8]" />
                <Input
                  id="admin-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@example.com"
                  autoComplete="username"
                  data-testid="admin-login-email-input"
                  className={cn(inputCls, "pl-10", errors.email && inputErrCls)}
                />
              </div>
            </Field>
            <Field
              id="admin-password"
              label="Password"
              error={errors.password}
              aside={<Link to="/forgot-password" className="text-sm font-medium text-teal hover:underline" data-testid="admin-login-forgot-link">Forgot password?</Link>}
            >
              <PasswordInput id="admin-password" value={password} onChange={setPassword} invalid={!!errors.password} autoComplete="current-password" testId="admin-login-password-input" />
            </Field>
            {needOtp && (
              <Field id="admin-otp" label="Authenticator code">
                <Input
                  id="admin-otp"
                  inputMode="numeric"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                  placeholder="6-digit code"
                  autoComplete="one-time-code"
                  data-testid="admin-login-otp-input"
                  className={inputCls}
                />
              </Field>
            )}
            <button
              type="submit"
              disabled={login.isPending}
              data-testid="admin-login-submit-button"
              className="group flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-navy px-6 font-semibold text-white transition-[background-color,box-shadow] hover:bg-deep-navy hover:shadow-md disabled:opacity-60"
            >
              {login.isPending ? <Loader2 className="size-4 animate-spin" /> : null} Sign in to admin console
              {!login.isPending && <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />}
            </button>
          </form>
          <p className="mt-6 text-center text-sm text-muted-ink">
            Doctor or patient?{" "}
            <Link to="/login" className="font-semibold text-teal hover:underline" data-testid="admin-login-user-login-link">Go to the main sign in</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
