import { useState } from "react";
import { Bot, Brain, Heart, Send, Sparkles, Wind, Bone, Activity, type LucideIcon } from "lucide-react";
import { DemoBadge, Panel } from "@/components/qhs/DashBits";
import { cn } from "@/lib/utils";

export function AiAssistantPage() {
  const [text, setText] = useState("");
  return (
    <div className="space-y-6 animate-rise">
      <div className="flex items-center gap-2.5">
        <h1 className="font-heading text-2xl font-bold tracking-tight text-navy sm:text-3xl" data-testid="ai-assistant-title">QHS AI Assistant</h1>
        <DemoBadge label="Coming soon" />
      </div>
      <div className="rounded-xl border border-[#F59E0B]/30 bg-[#FEF3C7] px-4 py-3 text-sm text-[#92400E]" data-testid="ai-assistant-notice">
        The assistant isn't connected yet. When it launches it will help you understand your QHS records — it will not diagnose or replace your doctor.
      </div>
      <Panel title="Conversation preview" testId="ai-assistant-panel">
        <div className="space-y-4">
          <div className="flex gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-teal text-white"><Bot className="size-4" /></span>
            <div className="max-w-lg rounded-2xl rounded-tl-sm bg-page p-4 text-sm text-navy">
              Hi! I'm the QHS assistant. Soon I'll be able to explain terms in your genetic report and help you keep track of your medicine schedule.
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pl-12">
            {["What does 'intermediate metabolizer' mean?", "When is my next medicine?", "How do I share my report?"].map((s) => (
              <span key={s} className="inline-flex items-center gap-1.5 rounded-full border border-soft-border px-3 py-1.5 text-xs text-muted-ink">
                <Sparkles className="size-3 text-teal" /> {s}
              </span>
            ))}
          </div>
        </div>
        <div className="mt-6 flex gap-2">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled
            placeholder="The assistant will be available in a future release"
            data-testid="ai-assistant-input"
            className="h-11 flex-1 rounded-lg border border-soft-border bg-page px-3.5 text-sm text-navy placeholder:text-[#9FB3C8] disabled:cursor-not-allowed"
          />
          <button disabled data-testid="ai-assistant-send" className="grid size-11 place-items-center rounded-lg bg-teal text-white opacity-50">
            <Send className="size-4" />
          </button>
        </div>
      </Panel>
    </div>
  );
}

const SYSTEMS: { key: string; label: string; Icon: LucideIcon; x: number; y: number; note: string }[] = [
  { key: "brain", label: "Nervous system", Icon: Brain, x: 50, y: 9, note: "No records linked yet." },
  { key: "lungs", label: "Respiratory", Icon: Wind, x: 40, y: 30, note: "Allergy: dust mites (demo)." },
  { key: "heart", label: "Cardiovascular", Icon: Heart, x: 57, y: 31, note: "Lipid panel scheduled (demo)." },
  { key: "metabolic", label: "Metabolic & endocrine", Icon: Activity, x: 50, y: 45, note: "Linked prescriptions: Metformin, Levothyroxine (demo)." },
  { key: "musculoskeletal", label: "Musculoskeletal", Icon: Bone, x: 38, y: 72, note: "No records linked yet." },
];

export function HumanBodyPage() {
  const [active, setActive] = useState(SYSTEMS[2].key);
  const current = SYSTEMS.find((s) => s.key === active) ?? SYSTEMS[0];
  return (
    <div className="space-y-6 animate-rise">
      <div className="flex items-center gap-2.5">
        <h1 className="font-heading text-2xl font-bold tracking-tight text-navy sm:text-3xl" data-testid="human-body-title">Human Body</h1>
        <DemoBadge />
      </div>
      <p className="text-muted-ink">Explore body systems linked to your QHS records. Select a hotspot to see linked items.</p>
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="relative rounded-2xl border border-soft-border bg-white p-6 shadow-sm lg:col-span-3" data-testid="human-body-figure">
          <svg viewBox="0 0 100 100" className="mx-auto h-[440px] w-full max-w-xs" aria-hidden="true">
            <defs>
              <linearGradient id="bodyFill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="#E6F4F4" />
                <stop offset="1" stopColor="#D9E2EC" />
              </linearGradient>
            </defs>
            <g fill="url(#bodyFill)" stroke="#9FB3C8" strokeWidth="0.4">
              <circle cx="50" cy="9" r="6.5" />
              <rect x="38" y="17" width="24" height="34" rx="8" />
              <rect x="29" y="19" width="7" height="30" rx="3.5" />
              <rect x="64" y="19" width="7" height="30" rx="3.5" />
              <rect x="39.5" y="50" width="9.5" height="42" rx="4.5" />
              <rect x="51" y="50" width="9.5" height="42" rx="4.5" />
            </g>
          </svg>
          {SYSTEMS.map((s) => (
            <button
              key={s.key}
              onClick={() => setActive(s.key)}
              data-testid={`body-hotspot-${s.key}`}
              aria-label={s.label}
              style={{ left: `${s.x}%`, top: `${s.y}%` }}
              className={cn(
                "absolute grid size-9 -translate-x-1/2 place-items-center rounded-full border-2 border-white shadow-md transition-[transform,background-color] duration-200 hover:scale-110",
                active === s.key ? "animate-pulse-ring bg-teal text-white" : "bg-navy text-white",
              )}
            >
              <s.Icon className="size-4" />
            </button>
          ))}
        </div>
        <Panel title={current.label} className="lg:col-span-2" testId="human-body-detail">
          <p className="text-sm text-muted-ink" data-testid="human-body-note">{current.note}</p>
          <ul className="mt-5 space-y-2">
            {SYSTEMS.map((s) => (
              <li key={s.key}>
                <button
                  onClick={() => setActive(s.key)}
                  data-testid={`body-system-${s.key}`}
                  className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors", active === s.key ? "bg-light-teal font-semibold text-teal" : "text-navy hover:bg-page")}
                >
                  <s.Icon className="size-4" /> {s.label}
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-5 text-xs text-[#829AB1]">Synthetic demo content — not a diagnosis.</p>
        </Panel>
      </div>
    </div>
  );
}
