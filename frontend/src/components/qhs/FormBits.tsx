import { useState, type ReactNode } from "react";
import { AlertCircle, Check, Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PASSWORD_RULES } from "@/lib/auth";
import { cn } from "@/lib/utils";

export const inputCls =
  "h-11 rounded-lg border-soft-border bg-white px-3.5 text-base text-navy placeholder:text-[#9FB3C8] transition-[border-color,box-shadow] duration-150 focus-visible:border-teal focus-visible:ring-2 focus-visible:ring-teal/20";
export const inputErrCls = "border-destructive focus-visible:border-destructive focus-visible:ring-destructive/20";

export function FieldError({ id, message }: { id: string; message?: string | null }) {
  if (!message) return null;
  return (
    <p id={id} data-testid={id} className="mt-1.5 flex items-center gap-1.5 text-sm text-destructive" role="alert" aria-live="polite">
      <AlertCircle aria-hidden="true" className="size-3.5 shrink-0" /> {message}
    </p>
  );
}

interface FieldProps {
  id: string;
  label: string;
  error?: string | null;
  children: ReactNode;
  aside?: ReactNode;
}

export function Field({ id, label, error, children, aside }: FieldProps) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <Label htmlFor={id} className="text-sm font-medium text-navy">
          {label}
        </Label>
        {aside}
      </div>
      {children}
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}

interface PasswordInputProps {
  id: string;
  value: string;
  onChange: (v: string) => void;
  onBlur?: () => void;
  invalid?: boolean;
  placeholder?: string;
  autoComplete: string;
  testId: string;
}

export function PasswordInput({ id, value, onChange, onBlur, invalid, placeholder, autoComplete, testId }: PasswordInputProps) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input
        id={id}
        type={show ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        placeholder={placeholder ?? "••••••••"}
        autoComplete={autoComplete}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? `${id}-error` : undefined}
        data-testid={testId}
        className={cn(inputCls, "pr-11", invalid && inputErrCls)}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? "Hide password" : "Show password"}
        data-testid={`${testId}-toggle-visibility`}
        className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-md text-[#829AB1] transition-colors duration-150 hover:bg-light-teal hover:text-teal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/30"
      >
        {show ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}
      </button>
    </div>
  );
}

export function PasswordStrength({ value, testId }: { value: string; testId: string }) {
  const passed = PASSWORD_RULES.filter((r) => r.test(value)).length;
  const colors = ["bg-soft-border", "bg-[#E12D39]", "bg-[#E12D39]", "bg-[#D97706]", "bg-[#D97706]", "bg-teal"];
  const labels = ["empty", "very weak", "weak", "fair", "good", "strong"];
  return (
    <div className="mt-2.5" data-testid={testId}>
      <div
        role="progressbar"
        aria-label="Password strength"
        aria-valuemin={0}
        aria-valuemax={PASSWORD_RULES.length}
        aria-valuenow={passed}
        aria-valuetext={labels[passed]}
        className="flex gap-1"
      >
        {PASSWORD_RULES.map((_, i) => (
          <span
            key={i}
            aria-hidden="true"
            className={cn("h-1 flex-1 rounded-full transition-colors duration-300", i < passed ? colors[passed] : "bg-soft-border")}
          />
        ))}
      </div>
      <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-3">
        {PASSWORD_RULES.map((r) => {
          const ok = r.test(value);
          return (
            <li key={r.label} className={cn("flex items-center gap-1 text-xs transition-colors", ok ? "text-teal" : "text-[#829AB1]")}>
              <Check aria-hidden="true" className={cn("size-3", ok ? "opacity-100" : "opacity-30")} />
              <span className="sr-only">{ok ? "Met: " : "Not met: "}</span>
              {r.label}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
