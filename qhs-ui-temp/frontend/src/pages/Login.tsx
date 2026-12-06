import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, Loader2, Mail, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import AuthBrandPanel from "@/components/qhs/AuthBrandPanel";
import { QhsLogo } from "@/components/qhs/Logo";
import RoleToggle from "@/components/qhs/RoleToggle";
import { Field, PasswordInput, inputCls, inputErrCls } from "@/components/qhs/FormBits";
import { apiPost } from "@/lib/api";
import { dashboardPath, parseApiError, validateEmail } from "@/lib/auth";
import { beginSession } from "@/lib/session";
import type { LoginRequest, LoginResponse, Role } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function Login() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [role, setRole] = useState<Role>(params.get("role") === "doctor" ? "doctor" : "patient");
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [errors, setErrors] = useState<{ email?: string | null; password?: string | null }>({});
  const [banner, setBanner] = useState<{ kind: "error" | "pending"; text: string } | null>(null);

  const login = useMutation({
    mutationFn: (body: LoginRequest) => apiPost<LoginResponse>("/auth/login", body),
    onSuccess: (res) => {
      beginSession();
      toast.success(`Welcome back, ${res.user.full_name.split(" ")[0]}`);
      navigate(dashboardPath(res.user.role), { replace: true });
    },
    onError: (err) => {
      const p = parseApiError(err);
      setBanner({ kind: p.code === "doctor_pending_approval" ? "pending" : "error", text: p.message });
      if (Object.keys(p.fields).length) setErrors({ email: p.fields.email, password: p.fields.password });
    },
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const next = { email: validateEmail(email), password: password ? null : "Password is required" };
    setErrors(next);
    setBanner(null);
    if (next.email || next.password) return;
    login.mutate({ email: email.trim(), password, role, remember_me: remember });
  };

  return (
    <div className="grid min-h-screen grid-cols-1 bg-page lg:grid-cols-12">
      <AuthBrandPanel
        eyebrow="Precision healthcare"
        title="Genomics-informed care, in one secure spectrum."
        subtitle="QHS brings doctors and patients together around genetic insight, prescriptions and everyday care."
      />

      <main className="flex items-center justify-center p-6 sm:p-10 lg:col-span-7 lg:p-16">
        <div className="w-full max-w-[500px] animate-rise">
          <div className="mb-8 lg:hidden">
            <QhsLogo />
          </div>
          <div className="rounded-2xl border border-soft-border bg-white p-8 shadow-xl shadow-navy/5 sm:p-10">
            <h1 className="font-heading text-3xl font-bold tracking-tight text-navy" data-testid="login-heading">
              Welcome back
            </h1>
            <p className="mt-2 text-muted-ink">Sign in to your Quick Health Spectrum workspace.</p>

            <form className="mt-7 space-y-5" onSubmit={onSubmit} noValidate data-testid="login-form">
              <RoleToggle value={role} onChange={setRole} idPrefix="login" />

              {banner && (
                <div
                  data-testid={banner.kind === "pending" ? "login-pending-approval-alert" : "login-error-alert"}
                  role="alert"
                  className={cn(
                    "flex items-start gap-3 rounded-xl border p-3.5 text-sm",
                    banner.kind === "pending"
                      ? "border-[#F59E0B]/30 bg-[#FEF3C7] text-[#92400E]"
                      : "border-destructive/20 bg-[#FEE2E2] text-[#9B1C1C]",
                  )}
                >
                  {banner.kind === "pending" ? <ShieldAlert className="mt-0.5 size-4 shrink-0" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0" />}
                  <span>{banner.text}</span>
                </div>
              )}

              <Field id="login-email" label="Email address" error={errors.email}>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#9FB3C8]" />
                  <Input
                    id="login-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onBlur={() => email && setErrors((s) => ({ ...s, email: validateEmail(email) }))}
                    placeholder="you@example.com"
                    autoComplete="email"
                    aria-invalid={!!errors.email || undefined}
                    data-testid="login-email-input"
                    className={cn(inputCls, "pl-10", errors.email && inputErrCls)}
                  />
                </div>
              </Field>

              <Field
                id="login-password"
                label="Password"
                error={errors.password}
                aside={
                  <Link to="/forgot-password" className="text-sm font-medium text-teal hover:text-teal-hover hover:underline" data-testid="login-forgot-password-link">
                    Forgot password?
                  </Link>
                }
              >
                <PasswordInput
                  id="login-password"
                  value={password}
                  onChange={setPassword}
                  invalid={!!errors.password}
                  autoComplete="current-password"
                  testId="login-password-input"
                />
              </Field>

              <div className="flex items-center gap-2.5">
                <Checkbox
                  id="login-remember"
                  checked={remember}
                  onCheckedChange={(c) => setRemember(c === true)}
                  data-testid="login-remember-me-checkbox"
                />
                <Label htmlFor="login-remember" className="cursor-pointer text-sm font-normal text-muted-ink">
                  Remember me for 7 days
                </Label>
              </div>

              <button
                type="submit"
                disabled={login.isPending}
                data-testid="login-submit-button"
                className="group flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-teal px-6 font-semibold text-white shadow-sm transition-[background-color,box-shadow,transform] duration-150 hover:bg-teal-hover hover:shadow-md active:scale-[0.99] disabled:opacity-60"
              >
                {login.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
                Sign in as {role === "doctor" ? "Doctor" : "Patient"}
                {!login.isPending && <ArrowRight className="size-4 transition-transform duration-150 group-hover:translate-x-0.5" />}
              </button>
            </form>

            <p className="mt-7 text-center text-sm text-muted-ink">
              New to QHS?{" "}
              <Link to="/register" className="font-semibold text-teal hover:text-teal-hover hover:underline" data-testid="login-register-link">
                Create an account
              </Link>
            </p>
          </div>
          <p className="mt-6 text-center text-xs text-[#829AB1]">Prototype environment · use synthetic test data only</p>
        </div>
      </main>
    </div>
  );
}
