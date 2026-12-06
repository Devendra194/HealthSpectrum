import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, KeyRound, Loader2, MailCheck, MailWarning } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { QhsLogo } from "@/components/qhs/Logo";
import { Field, PasswordInput, PasswordStrength, inputCls, inputErrCls } from "@/components/qhs/FormBits";
import { apiPost } from "@/lib/api";
import { parseApiError, validateEmail, validatePassword } from "@/lib/auth";
import type { ForgotPasswordRequest, ForgotPasswordResponse, MessageResponse, ResetPasswordRequest } from "@/lib/types";
import { cn } from "@/lib/utils";

const btn =
  "flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-teal px-6 font-semibold text-white shadow-sm transition-[background-color,box-shadow] duration-150 hover:bg-teal-hover hover:shadow-md disabled:opacity-60";

function CardShell({ children }: { children: ReactNode }) {
  return (
    <div className="relative grid min-h-screen place-items-center overflow-hidden bg-page p-6">
      <div className="pointer-events-none absolute -left-32 -top-32 size-96 rounded-full bg-light-teal blur-3xl" />
      <div className="relative w-full max-w-[460px] animate-rise">
        <div className="mb-8">
          <QhsLogo />
        </div>
        <div className="rounded-2xl border border-soft-border bg-white p-8 shadow-xl shadow-navy/5 sm:p-10">{children}</div>
        <Link to="/login" className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-muted-ink transition-colors hover:text-teal" data-testid="back-to-login-link">
          <ArrowLeft className="size-4" /> Back to sign in
        </Link>
      </div>
    </div>
  );
}

export function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<ForgotPasswordResponse | null>(null);

  const forgot = useMutation({
    mutationFn: (body: ForgotPasswordRequest) => apiPost<ForgotPasswordResponse>("/auth/forgot-password", body),
    onSuccess: (res) => setSent(res),
    onError: (err) => setError(parseApiError(err).fields.email ?? parseApiError(err).message),
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const v = validateEmail(email);
    setError(v);
    if (!v && !forgot.isPending) forgot.mutate({ email: email.trim() });
  };

  return (
    <CardShell>
      {sent && !sent.email_delivery_configured ? (
        <div data-testid="forgot-password-unavailable" className="text-center">
          <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-[#FEF3C7] text-[#B45309]">
            <MailWarning className="size-7" />
          </span>
          <h1 className="mt-5 font-heading text-2xl font-bold text-navy">Email recovery unavailable</h1>
          <p className="mt-3 text-muted-ink" data-testid="forgot-password-unavailable-message">{sent.message}</p>
        </div>
      ) : sent ? (
        <div data-testid="forgot-password-success" className="text-center">
          <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-light-teal text-teal">
            <MailCheck className="size-7" />
          </span>
          <h1 className="mt-5 font-heading text-2xl font-bold text-navy">Check your inbox</h1>
          <p className="mt-3 text-muted-ink" data-testid="forgot-password-success-message">{sent.message}</p>
          <p className="mt-2 text-sm text-[#829AB1]">The link expires in 30 minutes and works once.</p>
        </div>
      ) : (
        <>
          <span className="grid size-12 place-items-center rounded-xl bg-light-teal text-teal">
            <KeyRound className="size-6" />
          </span>
          <h1 className="mt-5 font-heading text-2xl font-bold text-navy" data-testid="forgot-password-heading">Forgot your password?</h1>
          <p className="mt-2 text-muted-ink">Enter your account email and we'll send you a secure reset link.</p>
          <form className="mt-7 space-y-5" onSubmit={onSubmit} noValidate data-testid="forgot-password-form">
            <Field id="forgot-email" label="Email address" error={error}>
              <Input
                id="forgot-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                aria-invalid={!!error || undefined}
                data-testid="forgot-password-email-input"
                className={cn(inputCls, error && inputErrCls)}
              />
            </Field>
            <button type="submit" className={btn} disabled={forgot.isPending} data-testid="forgot-password-submit-button">
              {forgot.isPending && <Loader2 className="size-4 animate-spin" />} Send reset link
            </button>
          </form>
        </>
      )}
    </CardShell>
  );
}

export function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ password?: string | null; confirm?: string | null; general?: string | null }>({});
  const [done, setDone] = useState(false);

  const reset = useMutation({
    mutationFn: (body: ResetPasswordRequest) => apiPost<MessageResponse>("/auth/reset-password", body),
    onSuccess: (res) => {
      setDone(true);
      toast.success(res.message);
    },
    onError: (err) => {
      const p = parseApiError(err);
      setErrors({ password: p.fields.password, confirm: p.fields.confirm_password, general: p.message });
    },
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const next = {
      password: validatePassword(password),
      confirm: !confirm ? "Please confirm your password" : confirm !== password ? "Passwords do not match" : null,
      general: null,
    };
    setErrors(next);
    if (!next.password && !next.confirm && !reset.isPending) reset.mutate({ token, password, confirm_password: confirm });
  };

  if (!token) {
    return (
      <CardShell>
        <h1 className="font-heading text-2xl font-bold text-navy" data-testid="reset-password-invalid">Reset link missing</h1>
        <p className="mt-3 text-muted-ink">This page needs the link from your reset email.</p>
        <Link to="/forgot-password" className={cn(btn, "mt-6")} data-testid="reset-password-request-new-link">Request a new link</Link>
      </CardShell>
    );
  }

  return (
    <CardShell>
      {done ? (
        <div className="text-center" data-testid="reset-password-success">
          <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-light-teal text-teal">
            <CheckCircle2 className="size-7" />
          </span>
          <h1 className="mt-5 font-heading text-2xl font-bold text-navy">Password updated</h1>
          <p className="mt-3 text-muted-ink">You can now sign in with your new password. Other sessions were signed out.</p>
          <Link to="/login" className={cn(btn, "mt-6")} data-testid="reset-password-go-login">Go to sign in</Link>
        </div>
      ) : (
        <>
          <h1 className="font-heading text-2xl font-bold text-navy" data-testid="reset-password-heading">Set a new password</h1>
          <p className="mt-2 text-muted-ink">Choose a strong password you haven't used before.</p>
          {errors.general && (
            <div role="alert" data-testid="reset-password-error-alert" className="mt-5 rounded-xl border border-destructive/20 bg-[#FEE2E2] p-3.5 text-sm text-[#9B1C1C]">
              {errors.general}{" "}
              <Link to="/forgot-password" className="font-semibold underline">Request a new link</Link>
            </div>
          )}
          <form className="mt-7 space-y-5" onSubmit={onSubmit} noValidate data-testid="reset-password-form">
            <Field id="reset-password" label="New password" error={errors.password}>
              <PasswordInput id="reset-password" value={password} onChange={setPassword} invalid={!!errors.password} autoComplete="new-password" testId="reset-password-input" />
              <PasswordStrength value={password} testId="reset-password-strength" />
            </Field>
            <Field id="reset-confirm" label="Confirm new password" error={errors.confirm}>
              <PasswordInput id="reset-confirm" value={confirm} onChange={setConfirm} invalid={!!errors.confirm} autoComplete="new-password" testId="reset-confirm-password-input" />
            </Field>
            <button type="submit" className={btn} disabled={reset.isPending} data-testid="reset-password-submit-button">
              {reset.isPending && <Loader2 className="size-4 animate-spin" />} Update password
            </button>
          </form>
        </>
      )}
    </CardShell>
  );
}
