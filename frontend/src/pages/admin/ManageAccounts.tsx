import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState, ErrorState, LiveBadge, SkeletonRows, StatusBadge, formatDate } from "@/components/qhs/DashBits";
import { DOCTOR_ACTIONS, DoctorProfileDialog, StatusDialog, btn, doctorActions, type Decision } from "@/components/qhs/AdminBits";
import { apiGet } from "@/lib/api";
import { VERIFICATION_LABEL } from "@/lib/admin";
import type { AdminDoctor, AdminPatient, Page } from "@/lib/types";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 20;
const ctl = "h-10 rounded-lg border border-soft-border bg-white px-3 text-sm text-navy focus:border-teal focus:outline-none focus:ring-2 focus:ring-teal/20";
const th = "text-xs font-semibold uppercase tracking-wider text-muted-ink";

function useListState(filterKey: string) {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const filter = params.get(filterKey) ?? "all";
  const page = Number(params.get("page") ?? "1");
  const update = (next: Record<string, string>) => {
    const merged = { q, [filterKey]: filter, page: "1", ...next };
    setParams(Object.fromEntries(Object.entries(merged).filter(([, v]) => v && v !== "all")));
  };
  return { q, filter, page, update };
}

function Header({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div>
      <div className="flex items-center gap-2.5">
        <h1 className="font-heading text-2xl font-bold tracking-tight text-navy sm:text-3xl" data-testid="accounts-page-title">{title}</h1>
        <LiveBadge />
      </div>
      <p className="mt-1 text-muted-ink">{subtitle}</p>
    </div>
  );
}

function Toolbar({ q, filter, options, placeholder, onApply }: { q: string; filter: string; options: string[]; placeholder: string; onApply: (n: Record<string, string>) => void }) {
  const [text, setText] = useState(q);
  const submit = (e: FormEvent) => { e.preventDefault(); onApply({ q: text.trim() }); };
  return (
    <form onSubmit={submit} className="mb-5 flex flex-wrap gap-3" data-testid="accounts-toolbar">
      <div className="relative min-w-[260px] flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#9FB3C8]" />
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} className={cn(ctl, "w-full pl-9")} data-testid="accounts-search-input" />
      </div>
      <select value={filter} onChange={(e) => onApply({ filter: e.target.value })} className={ctl} data-testid="accounts-filter-select">
        {options.map((o) => <option key={o} value={o}>{o === "all" ? "All statuses" : o[0].toUpperCase() + o.slice(1)}</option>)}
      </select>
      <button type="submit" className="h-10 rounded-lg bg-teal px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-hover" data-testid="accounts-search-button">Search</button>
    </form>
  );
}

function Pager({ total, page, onPage }: { total: number; page: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  return (
    <div className="mt-4 flex items-center justify-between" data-testid="accounts-pagination">
      <span className="text-xs text-muted-ink" data-testid="accounts-total">{total} accounts</span>
      <div className="flex items-center gap-2">
        <span className="text-xs text-muted-ink">Page {page} of {pages}</span>
        <button disabled={page <= 1} onClick={() => onPage(page - 1)} data-testid="accounts-prev-page" className="grid size-8 place-items-center rounded-lg border border-soft-border disabled:opacity-40"><ChevronLeft className="size-4" /></button>
        <button disabled={page >= pages} onClick={() => onPage(page + 1)} data-testid="accounts-next-page" className="grid size-8 place-items-center rounded-lg border border-soft-border disabled:opacity-40"><ChevronRight className="size-4" /></button>
      </div>
    </div>
  );
}

export function ManageDoctors() {
  const { q, filter, page, update } = useListState("verification");
  const [decision, setDecision] = useState<Decision | null>(null);
  const [profile, setProfile] = useState<AdminDoctor | null>(null);
  const qs = new URLSearchParams({ q, verification: filter, page: String(page), page_size: String(PAGE_SIZE) });
  const list = useQuery({ queryKey: ["admin", "doctors", q, filter, page], queryFn: () => apiGet<Page<AdminDoctor>>(`/admin/doctors?${qs}`), placeholderData: keepPreviousData });
  const data = list.isError ? undefined : list.data;

  return (
    <div className="space-y-6 animate-rise">
      <Header title="Manage Doctors" subtitle="Account and professional details only. Clinical records are not accessible from the admin console." />
      <div className="rounded-2xl border border-soft-border bg-white p-4 shadow-sm sm:p-6">
        <Toolbar q={q} filter={filter} options={["all", "pending", "verified", "rejected", "suspended"]} placeholder="Search name, email, phone, registration no. or hospital"
          onApply={(n) => update(n.filter !== undefined ? { verification: n.filter } : n)} />
        {list.isPending ? <SkeletonRows rows={6} /> : list.isError ? <ErrorState onRetry={() => list.refetch()} /> : data?.items.length === 0 ? (
          <EmptyState message="No doctors match." testId="doctors-empty" />
        ) : (
          <Table data-testid="doctors-table">
            <TableHeader><TableRow className="hover:bg-transparent">
              {["Doctor", "Registration", "Specialization", "Hospital", "Verification", "Registered", ""].map((h) => <TableHead key={h} className={th}>{h}</TableHead>)}
            </TableRow></TableHeader>
            <TableBody>
              {data?.items.map((u) => (
                <TableRow key={u.id} data-testid={`doctor-row-${u.email}`} className="hover:bg-page/70">
                  <TableCell><div className="font-medium text-navy">Dr. {u.full_name}</div><div className="text-xs text-muted-ink">{u.email}</div></TableCell>
                  <TableCell className="font-mono text-xs text-muted-ink">{u.doctor.medical_registration_number}</TableCell>
                  <TableCell>{u.doctor.specialization}</TableCell>
                  <TableCell className="text-muted-ink">{u.doctor.hospital_name}</TableCell>
                  <TableCell><StatusBadge value={VERIFICATION_LABEL[u.doctor.verification_status]} testId={`doctor-status-${u.email}`} /></TableCell>
                  <TableCell className="text-muted-ink">{formatDate(u.created_at)}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1.5">
                      <button onClick={() => setProfile(u)} data-testid={`doctor-view-${u.email}`} className={cn(btn, "border border-soft-border text-navy hover:bg-page")}>View</button>
                      {doctorActions(u).map((a) => (
                        <button key={a.status} onClick={() => setDecision({ kind: "doctor", user: u, status: a.status, label: a.label })}
                          data-testid={`doctor-${a.status}-${u.email}`} className={cn(btn, DOCTOR_ACTIONS[a.status].cls)}>{a.label}</button>
                      ))}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {data && <Pager total={data.total} page={page} onPage={(p) => update({ page: String(p) })} />}
      </div>
      <StatusDialog decision={decision} onClose={() => setDecision(null)} />
      <DoctorProfileDialog doctor={profile} onClose={() => setProfile(null)} />
    </div>
  );
}

export function ManagePatients() {
  const { q, filter, page, update } = useListState("status");
  const [decision, setDecision] = useState<Decision | null>(null);
  const qs = new URLSearchParams({ q, status: filter, page: String(page), page_size: String(PAGE_SIZE) });
  const list = useQuery({ queryKey: ["admin", "patients", q, filter, page], queryFn: () => apiGet<Page<AdminPatient>>(`/admin/patients?${qs}`), placeholderData: keepPreviousData });
  const data = list.isError ? undefined : list.data;

  return (
    <div className="space-y-6 animate-rise">
      <Header title="Manage Patients" subtitle="Registration information and account status. Medical records are not visible to administrators." />
      <div className="rounded-2xl border border-soft-border bg-white p-4 shadow-sm sm:p-6">
        <Toolbar q={q} filter={filter} options={["all", "active", "suspended"]} placeholder="Search name, email, phone or Health ID"
          onApply={(n) => update(n.filter !== undefined ? { status: n.filter } : n)} />
        {list.isPending ? <SkeletonRows rows={6} /> : list.isError ? <ErrorState onRetry={() => list.refetch()} /> : data?.items.length === 0 ? (
          <EmptyState message="No patients match." testId="patients-empty" />
        ) : (
          <Table data-testid="patients-table">
            <TableHeader><TableRow className="hover:bg-transparent">
              {["Health ID", "Patient", "Phone", "Location", "Status", "Registered", "Last sign-in", ""].map((h) => <TableHead key={h} className={th}>{h}</TableHead>)}
            </TableRow></TableHeader>
            <TableBody>
              {data?.items.map((u) => (
                <TableRow key={u.id} data-testid={`patient-row-${u.email}`} className="hover:bg-page/70">
                  <TableCell className="font-mono text-xs text-teal">{u.patient.health_id}</TableCell>
                  <TableCell><div className="font-medium text-navy">{u.full_name}</div><div className="text-xs text-muted-ink">{u.email}</div></TableCell>
                  <TableCell className="text-muted-ink">{u.phone_number}</TableCell>
                  <TableCell className="text-muted-ink">{[u.patient.city, u.patient.state].filter(Boolean).join(", ") || "—"}</TableCell>
                  <TableCell><StatusBadge value={u.account_status === "active" ? "Active" : "Suspended"} testId={`patient-status-${u.email}`} /></TableCell>
                  <TableCell className="text-muted-ink">{formatDate(u.created_at)}</TableCell>
                  <TableCell className="text-muted-ink">{u.last_login ? formatDate(u.last_login) : "Never"}</TableCell>
                  <TableCell className="text-right">
                    {u.account_status === "active" ? (
                      <button onClick={() => setDecision({ kind: "patient", user: u, status: "suspended", label: "Suspend" })} data-testid={`patient-suspend-${u.email}`} className={cn(btn, DOCTOR_ACTIONS.suspended.cls)}>Suspend</button>
                    ) : (
                      <button onClick={() => setDecision({ kind: "patient", user: u, status: "active", label: "Reactivate" })} data-testid={`patient-reactivate-${u.email}`} className={cn(btn, DOCTOR_ACTIONS.verified.cls)}>Reactivate</button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {data && <Pager total={data.total} page={page} onPage={(p) => update({ page: String(p) })} />}
      </div>
      <StatusDialog decision={decision} onClose={() => setDecision(null)} />
    </div>
  );
}
