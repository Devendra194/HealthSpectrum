import { Dna, ShieldCheck, Stethoscope } from "lucide-react";
import { QhsLogo } from "./Logo";

const HERO_IMG =
  "https://images.unsplash.com/photo-1637929476734-bd7f5f78e40a?crop=entropy&cs=srgb&fm=jpg&q=80&w=1400";

interface Props {
  eyebrow: string;
  title: string;
  subtitle: string;
}

export default function AuthBrandPanel({ eyebrow, title, subtitle }: Props) {
  return (
    <aside
      className="relative hidden overflow-hidden bg-deep-navy p-10 text-white lg:col-span-5 lg:flex lg:flex-col lg:justify-between xl:p-14"
      data-testid="auth-brand-panel"
    >
      <img src={HERO_IMG} alt="" className="absolute inset-0 h-full w-full object-cover opacity-40" />
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(11,31,51,0.88)_0%,rgba(16,42,67,0.94)_100%)]" />
      <div className="absolute -right-24 top-1/3 size-80 rounded-full bg-teal/30 blur-3xl" />

      <div className="relative z-10">
        <QhsLogo inverse />
      </div>

      <div className="relative z-10 max-w-md animate-rise">
        <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-[#4FD1C5] backdrop-blur">
          <Dna className="size-3.5" /> {eyebrow}
        </span>
        <h2 className="mt-5 font-heading text-4xl font-extrabold leading-[1.1] tracking-tight xl:text-[44px]">{title}</h2>
        <p className="mt-4 text-base leading-relaxed text-[#BCCCDC]">{subtitle}</p>

        {/* Floating glass "report" cards — genetics illustration accent */}
        <div className="relative mt-10 h-44">
          <div className="absolute left-0 top-0 w-64 animate-float-slow rounded-2xl border border-white/10 bg-white/10 p-4 shadow-2xl backdrop-blur-md">
            <div className="flex items-center gap-3">
              <span className="grid size-9 place-items-center rounded-lg bg-[#4FD1C5]/20 text-[#4FD1C5]">
                <Dna className="size-5" />
              </span>
              <div>
                <div className="text-sm font-semibold">Genomic panel</div>
                <div className="text-xs text-[#9FB3C8]">Synthetic sample · 24 markers</div>
              </div>
            </div>
            <div className="mt-4 flex h-10 items-end gap-1">
              {[40, 70, 55, 90, 35, 65, 80, 45, 60, 75, 50, 85].map((h, i) => (
                <span key={i} className="flex-1 rounded-sm bg-[#4FD1C5]/70" style={{ height: `${h}%` }} />
              ))}
            </div>
          </div>
          <div className="absolute left-48 top-24 w-56 rounded-2xl border border-white/10 bg-[#102A43]/80 p-4 shadow-2xl backdrop-blur-md [animation-delay:1.5s] animate-float-slow">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <span className="size-2 animate-pulse-ring rounded-full bg-[#4FD1C5]" /> Care team connected
            </div>
            <div className="mt-1 text-xs text-[#9FB3C8]">Doctor & patient workspaces</div>
          </div>
        </div>
      </div>

      <div className="relative z-10 flex flex-wrap gap-6 text-sm text-[#BCCCDC]">
        <span className="flex items-center gap-2"><ShieldCheck className="size-4 text-[#4FD1C5]" /> Encrypted sessions</span>
        <span className="flex items-center gap-2"><Stethoscope className="size-4 text-[#4FD1C5]" /> Verified clinicians</span>
      </div>
    </aside>
  );
}
