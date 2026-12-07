import { motion } from "motion/react";
import { Stethoscope, UserRound } from "lucide-react";
import type { Role } from "@/lib/types";
import { cn } from "@/lib/utils";

const OPTIONS: { value: Role; label: string; hint: string; Icon: typeof Stethoscope }[] = [
  { value: "doctor", label: "Doctor", hint: "Healthcare provider", Icon: Stethoscope },
  { value: "patient", label: "Patient", hint: "Individual", Icon: UserRound },
];

export default function RoleToggle({
  value,
  onChange,
  idPrefix,
}: {
  value: Role;
  onChange: (r: Role) => void;
  idPrefix: string;
}) {
  return (
    <div role="tablist" aria-label="Select your role" className="grid grid-cols-2 gap-1.5 rounded-xl bg-page p-1.5">
      {OPTIONS.map(({ value: v, label, hint, Icon }) => {
        const active = v === value;
        return (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={active}
            data-testid={`${idPrefix}-role-${v}`}
            onClick={() => onChange(v)}
            className={cn(
              "relative flex items-center justify-center gap-2.5 rounded-lg px-3 py-2.5 text-sm transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40",
              active ? "font-semibold text-white" : "font-medium text-muted-ink hover:bg-light-teal/70 hover:text-navy",
            )}
          >
            {active && (
              <motion.span
                layoutId={`${idPrefix}-role-pill`}
                className="absolute inset-0 rounded-lg bg-teal shadow-md shadow-teal/20"
                transition={{ type: "spring", stiffness: 400, damping: 30 }}
              />
            )}
            <Icon aria-hidden="true" className="relative size-4" />
            <span className="relative text-left leading-tight">
              {label}
              <span className={cn("block text-[11px] font-normal", active ? "text-white/80" : "text-[#829AB1]")}>{hint}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
