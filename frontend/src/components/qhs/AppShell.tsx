import { useState, type FormEvent } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { ReminderBanner } from "@/components/qhs/ReminderBanner";
import { CareRequestBanner } from "@/components/qhs/CareRequestBanner";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  BellRing,
  Bell,
  Bot,
  BadgeCheck,
  ScrollText,
  Stethoscope,
  CalendarClock,
  ChevronDown,
  ClipboardList,
  Dna,
  FileClock,
  LayoutDashboard,
  LogOut,
  Menu,
  Pill,
  Search,
  Settings,
  ShieldAlert,
  TriangleAlert,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { QhsMark } from "@/components/qhs/Logo";
import { DemoBadge, LiveBadge, timeAgo } from "@/components/qhs/DashBits";
import { apiGet } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { endSession } from "@/lib/session";
import type { AdminDoctor, AnyRole, DoctorOverview, Page, PatientOverview } from "@/lib/types";
import { cn } from "@/lib/utils";

interface NavItem { to: string; label: string; Icon: LucideIcon; testId: string }

export const DOCTOR_NAV: NavItem[] = [
  { to: "/doctor/dashboard", label: "Dashboard", Icon: LayoutDashboard, testId: "nav-dashboard" },
  { to: "/doctor/patients", label: "Patients", Icon: Users, testId: "nav-patients" },
  { to: "/doctor/prescriptions", label: "Prescriptions", Icon: ClipboardList, testId: "nav-prescriptions" },
  { to: "/doctor/pgx-risk-queue", label: "PGx Risk Queue", Icon: ShieldAlert, testId: "nav-pgx-risk-queue" },
  { to: "/doctor/clinical-alerts", label: "Clinical Alerts", Icon: TriangleAlert, testId: "nav-clinical-alerts" },
  { to: "/doctor/medicine-schedule", label: "Medicine Schedule", Icon: CalendarClock, testId: "nav-medicine-schedule" },
  { to: "/doctor/audit-logs", label: "Audit Logs", Icon: FileClock, testId: "nav-audit-logs" },
  { to: "/doctor/settings", label: "Settings", Icon: Settings, testId: "nav-settings" },
];

export const PATIENT_NAV: NavItem[] = [
  { to: "/patient/dashboard", label: "Dashboard", Icon: LayoutDashboard, testId: "nav-dashboard" },
  { to: "/patient/profile", label: "My Profile", Icon: UserRound, testId: "nav-profile" },
  { to: "/patient/genetic-report", label: "My Genetic Report", Icon: Dna, testId: "nav-genetic-report" },
  { to: "/patient/allergies", label: "My Allergies", Icon: TriangleAlert, testId: "nav-allergies" },
  { to: "/patient/prescriptions", label: "My Prescriptions", Icon: ClipboardList, testId: "nav-prescriptions" },
  { to: "/patient/medicine-schedule", label: "Medicine Schedule", Icon: Pill, testId: "nav-medicine-schedule" },
  { to: "/patient/ai-assistant", label: "QHS AI Assistant", Icon: Bot, testId: "nav-ai-assistant" },
  { to: "/patient/human-body", label: "Human Body", Icon: Activity, testId: "nav-human-body" },
  { to: "/patient/settings", label: "Settings", Icon: Settings, testId: "nav-settings" },
];

export const ADMIN_NAV: NavItem[] = [
  { to: "/qhs-control/dashboard", label: "Overview", Icon: LayoutDashboard, testId: "nav-overview" },
  { to: "/qhs-control/doctor-verification", label: "Doctor Verification", Icon: BadgeCheck, testId: "nav-doctor-verification" },
  { to: "/qhs-control/doctors", label: "Manage Doctors", Icon: Stethoscope, testId: "nav-manage-doctors" },
  { to: "/qhs-control/patients", label: "Manage Patients", Icon: Users, testId: "nav-manage-patients" },
  { to: "/qhs-control/audit-logs", label: "Audit Logs", Icon: ScrollText, testId: "nav-audit-logs" },
  { to: "/qhs-control/settings", label: "System Settings", Icon: Settings, testId: "nav-settings" },
];

const NAV: Record<AnyRole, NavItem[]> = { doctor: DOCTOR_NAV, patient: PATIENT_NAV, admin: ADMIN_NAV };
const WORKSPACE: Record<AnyRole, string> = { doctor: "Clinician workspace", patient: "Patient workspace", admin: "Admin console" };

function SidebarNav({ role, onNavigate }: { role: AnyRole; onNavigate?: () => void }) {
  const items = NAV[role];
  return (
    <div className="flex h-full flex-col bg-navy text-white">
      <div className="flex items-center gap-3 px-5 py-5">
        <QhsMark className="size-9" />
        <div className="leading-tight">
          <div className="font-heading text-base font-extrabold tracking-tight">QHS</div>
          <div className="text-[10px] font-medium uppercase tracking-[0.18em] text-[#9FB3C8]">
            {WORKSPACE[role]}
          </div>
        </div>
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2" data-testid="sidebar-nav" aria-label={`${WORKSPACE[role]} navigation`}>
        {items.map(({ to, label, Icon, testId }) => (
          <NavLink
            key={to}
            to={to}
            onClick={onNavigate}
            data-testid={testId}
            aria-label={label}
            className={({ isActive }) =>
              cn(
                "group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-[background-color,color] duration-150",
                isActive ? "bg-white/10 font-semibold text-white" : "text-[#BCCCDC] hover:bg-white/5 hover:text-white",
              )
            }
          >
            {({ isActive }) => (
              <>
                <span aria-hidden="true" className={cn("absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-[#4FD1C5] transition-opacity", isActive ? "opacity-100" : "opacity-0")} />
                <Icon aria-hidden="true" className={cn("size-[18px] shrink-0", isActive ? "text-[#4FD1C5]" : "text-[#829AB1] group-hover:text-[#4FD1C5]")} />
                {label}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      {role === "admin" ? (
        <div className="m-3 space-y-2">
          <button
            onClick={() => void endSession("/qhs-control/login")}
            data-testid="sidebar-logout-button"
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-[#BCCCDC] transition-colors hover:bg-white/5 hover:text-white"
          >
            <LogOut className="size-[18px] text-[#829AB1]" /> Logout
          </button>
          <p className="rounded-xl border border-white/10 bg-white/5 px-3.5 py-3 text-xs text-[#BCCCDC]">
            Admins manage accounts only. Clinical records, genetic results and prescriptions are not accessible here.
          </p>
        </div>
      ) : (
        <div className="m-3 rounded-xl border border-white/10 bg-white/5 p-3.5 text-xs text-[#BCCCDC]">
          <p>Patient data is stored securely in PostgreSQL. Not for prescribing decisions.</p>
        </div>
      )}
    </div>
  );
}

function Notifications({ role }: { role: AnyRole }) {
  const navigate = useNavigate();
  const doctor = useQuery({
    queryKey: ["doctor", "overview", "30d"],
    queryFn: () => apiGet<DoctorOverview>("/doctor/overview?range=30d"),
    enabled: role === "doctor",
  });
  const patient = useQuery({
    queryKey: ["patient", "overview"],
    queryFn: () => apiGet<PatientOverview>("/patient/overview"),
    enabled: role === "patient",
  });
  const admin = useQuery({
    queryKey: ["admin", "doctors", "pending"],
    queryFn: () => apiGet<Page<AdminDoctor>>("/admin/doctors/pending"),
    enabled: role === "admin",
  });
  const items =
    role === "admin"
      ? (admin.data?.items ?? []).slice(0, 5).map((u) => ({ id: u.id, title: `Verify Dr. ${u.full_name}`, sub: timeAgo(u.created_at), critical: false }))
      : role === "doctor"
      ? (doctor.data?.alerts ?? []).slice(0, 5).map((a) => ({ id: a.id, title: a.title, sub: timeAgo(a.time), critical: a.severity === "critical" }))
      : (patient.data?.reminders ?? []).slice(0, 5).map((r) => ({ id: r.id, title: r.title, sub: timeAgo(r.when), critical: false }));
  const count =
    role === "admin" ? (admin.data?.total ?? 0) : role === "doctor" ? (doctor.data?.alerts.filter((a) => a.severity !== "info").length ?? 0) : items.length;
  const target = role === "admin" ? "/qhs-control/doctor-verification" : role === "doctor" ? "/doctor/clinical-alerts" : "/patient/medicine-schedule";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        data-testid="notifications-button"
        aria-label={`Notifications${count > 0 ? ` (${count} unread)` : ""}`}
        className="relative grid size-10 place-items-center rounded-lg border border-soft-border bg-white text-navy transition-colors hover:border-teal hover:text-teal"
      >
        <Bell aria-hidden="true" className="size-[18px]" />
        {count > 0 && (
          <span data-testid="notifications-count" aria-hidden="true" className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-[#E12D39] px-1 text-[10px] font-bold text-white">
            {count}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-1.5">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center justify-between">
            {role === "admin" ? "Pending verifications" : role === "doctor" ? "Clinical alerts" : "Reminders"}{" "}
            {role === "admin" && <LiveBadge />}
          </DropdownMenuLabel>
          {items.length === 0 && <div className="px-2 py-4 text-center text-sm text-muted-ink">You're all caught up.</div>}
          {items.map((n) => (
            <DropdownMenuItem
              key={n.id}
              data-testid={`notification-item-${n.id}`}
              onClick={() => navigate(target)}
              className="flex items-start gap-2.5 py-2"
            >
              {role === "admin" ? (
                <BadgeCheck className="mt-0.5 size-4 shrink-0 text-[#D97706]" />
              ) : role === "doctor" ? (
                <TriangleAlert className={cn("mt-0.5 size-4 shrink-0", n.critical ? "text-[#E12D39]" : "text-[#D97706]")} />
              ) : (
                <BellRing className="mt-0.5 size-4 shrink-0 text-teal" />
              )}
              <span className="flex-1">
                <span className="block text-sm font-medium text-navy">{n.title}</span>
                <span className="block text-xs text-muted-ink">{n.sub}</span>
              </span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default function AppShell({ role }: { role: AnyRole }) {
  const { data: user } = useMe();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [q, setQ] = useState("");

  const initials = (user?.full_name ?? "")
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const displayName = role === "doctor" ? `Dr. ${user?.full_name ?? ""}` : (user?.full_name ?? "");

  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    const base = role === "admin" ? "/qhs-control/doctors" : "/doctor/patients";
    navigate(`${base}${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`);
  };

  return (
    <div className="flex min-h-screen bg-page">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-navy focus:px-3 focus:py-2 focus:text-white"
        data-testid="skip-to-main"
      >
        Skip to main content
      </a>
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 lg:block" data-testid="sidebar" aria-label="Primary">
        <SidebarNav role={role} />
      </aside>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-72 border-0 p-0" showCloseButton={false}>
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SidebarNav role={role} onNavigate={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-soft-border bg-white/85 px-4 py-3 backdrop-blur-md sm:px-6" role="banner">
          <button
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
            aria-expanded={mobileOpen}
            data-testid="mobile-nav-button"
            className="grid size-10 place-items-center rounded-lg border border-soft-border text-navy lg:hidden"
          >
            <Menu aria-hidden="true" className="size-5" />
          </button>
          <div className="flex items-center gap-2 lg:hidden">
            <QhsMark className="size-8" />
            <span className="font-heading font-extrabold text-navy">QHS</span>
          </div>

          {role !== "patient" ? (
            <form onSubmit={onSearch} className="relative hidden max-w-md flex-1 md:block" role="search" aria-label={role === "admin" ? "Search doctors" : "Search patients"}>
              <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#9FB3C8]" />
              <label htmlFor="topbar-search" className="sr-only">
                {role === "admin" ? "Search doctors by name, email or registration number" : "Search patients by name or ID"}
              </label>
              <input
                id="topbar-search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={role === "admin" ? "Search doctors by name, email or registration no.…" : "Search patients by name or ID…"}
                data-testid="topbar-search-input"
                aria-label={role === "admin" ? "Search doctors" : "Search patients"}
                className="h-10 w-full rounded-lg border border-soft-border bg-page pl-10 pr-3 text-sm text-navy placeholder:text-[#9FB3C8] transition-[border-color,box-shadow] focus:border-teal focus:outline-none focus:ring-2 focus:ring-teal/20"
              />
            </form>
          ) : (
            <div className="hidden flex-1 md:block" />
          )}
          <div className="flex-1 md:hidden" />

          <Notifications role={role} />

          <DropdownMenu>
            <DropdownMenuTrigger
              data-testid="profile-menu-button"
              className="flex items-center gap-2.5 rounded-lg py-1 pl-1 pr-2 transition-colors hover:bg-page"
            >
              <span className="grid size-9 place-items-center rounded-full bg-navy font-heading text-sm font-bold text-white" data-testid="header-user-avatar">
                {initials}
              </span>
              <span className="hidden text-left leading-tight sm:block">
                <span className="block text-sm font-semibold text-navy" data-testid="header-user-name">{displayName}</span>
                <span className="block text-xs capitalize text-muted-ink" data-testid="header-user-role">{role}</span>
              </span>
              <ChevronDown className="hidden size-4 text-muted-ink sm:block" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60 p-1.5">
              <DropdownMenuGroup>
                <DropdownMenuLabel>
                  <span className="block text-sm font-semibold text-navy">{displayName}</span>
                  <span className="block truncate text-xs font-normal text-muted-ink">{user?.email}</span>
                </DropdownMenuLabel>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem data-testid="profile-menu-profile" onClick={() => navigate(role === "admin" ? "/qhs-control/settings" : role === "doctor" ? "/doctor/settings" : `/${role}/profile`)}>
                <UserRound className="size-4" /> My profile
              </DropdownMenuItem>
              <DropdownMenuItem data-testid="profile-menu-settings" onClick={() => navigate(role === "admin" ? "/qhs-control/settings" : `/${role}/settings`)}>
                <Settings className="size-4" /> Settings
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem data-testid="logout-button" variant="destructive" onClick={() => void endSession(role === "admin" ? "/qhs-control/login" : "/login")}>
                <LogOut className="size-4" /> Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>

        <main id="main-content" tabIndex={-1} role="main" className="mx-auto w-full max-w-[1400px] flex-1 p-4 sm:p-6 lg:p-8">
          {role === "patient" && <CareRequestBanner />}
          {role === "patient" && <ReminderBanner />}
          <Outlet />
        </main>
      </div>
    </div>
  );
}
