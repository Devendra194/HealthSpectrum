import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Loader2, Mail, Pencil, Plus, Power, Search, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState, ErrorState, LiveBadge, SkeletonRows, StatusBadge, formatDate, formatDateTime } from "@/components/qhs/DashBits";
import { Field, inputCls, inputErrCls } from "@/components/qhs/FormBits";
import { apiPatch, apiPost, apiGet } from "@/lib/api";
import { parseApiError, validateEmail, validateName, validatePhone } from "@/lib/auth";
import type { AdminCreateUser, AdminUser, AdminUpdateUser, CreateUserResponse, ManagedRole, MessageResponse, UserListResponse } from "@/lib/types";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 10;
const VERIFY_LABEL: Record<string, string> = { not_required: "—", pending: "Pending", approved: "Approved", rejected: "Rejected" };
const btn = "inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors disabled:opacity-60";

type FormState = { full_name: string; email: string; phone: string; role: ManagedRole };
type FormErrors = Partial<Record<keyof FormState, string | null>>;

function validate(f: FormState): FormErrors {
  return { full_name: validateName(f.full_name), email: validateEmail(f.email), phone: validatePhone(f.phone) };
}

function UserForm({ mode, initial, onDone, onCancel }: { mode: "create" | "edit"; initial: FormState & { id?: string }; onDone: () => void; onCancel: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<FormState>(initial);
  const [errors, setErrors] = useState<FormErrors>({});
  const [banner, setBanner] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: async () => {
      if (mode === "create") return (await apiPost<CreateUserResponse>("/admin/users", f satisfies AdminCreateUser)).message;
      const patch: AdminUpdateUser = {};
      (Object.keys(f) as (keyof FormState)[]).forEach((k) => {
        if (f[k] !== initial[k]) (patch as Record<string, string>)[k] = f[k];
      });
      await apiPatch<AdminUser>(`/admin/users/${initial.id}`, patch);
      return f.role !== initial.role ? "Account updated. Role changed — the user's existing sessions were signed out." : "Account updated.";
    },
    onSuccess: (msg) => {
      toast.success(msg);
      qc.invalidateQueries({ queryKey: ["admin"] });
      onDone();
    },
    onError: (err) => {
      const p = parseApiError(err);
      setErrors((e) => ({ ...e, ...p.fields }));
      setBanner(p.message);
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setBanner(null);
    const next = validate(f);
    setErrors(next);
    if (!Object.values(next).some(Boolean)) save.mutate();
  };

  const field = (k: "full_name" | "email" | "phone", label: string, type = "text") => (
    <Field id={`user-form-${k}`} label={label} error={errors[k]}>
      <Input id={`user-form-${k}`} type={type} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} data-testid={`user-form-${k.replace("_", "-")}-input`} className={cn(inputCls, errors[k] && inputErrCls)} />
    </Field>
  );

  return (
    <form onSubmit={submit} className="space-y-4" noValidate data-testid="user-form">
      {banner && <div role="alert" data-testid="user-form-error" className="rounded-lg border border-destructive/20 bg-[#FEE2E2] p-3 text-sm text-[#9B1C1C]">{banner}</div>}
      {field("full_name", "Full name")}
      {field("email", "Email", "email")}
      {field("phone", "Phone")}
      <div>
        <div className="mb-1.5 text-sm font-medium text-navy">Role</div>
        <div className="grid grid-cols-2 gap-2" role="radiogroup">
          {(["doctor", "patient"] as const).map((r) => (
            <button key={r} type="button" role="radio" aria-checked={f.role === r} onClick={() => setF({ ...f, role: r })} data-testid={`user-form-role-${r}`}
              className={cn("h-10 rounded-lg border text-sm font-semibold capitalize transition-colors", f.role === r ? "border-teal bg-light-teal text-teal" : "border-soft-border text-muted-ink hover:text-navy")}>
              {r}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-muted-ink">
          {mode === "create"
            ? f.role === "doctor" ? "Doctors added by an admin are marked verified. " : ""
            : f.role !== initial.role ? "Changing the role signs the user out everywhere. " : ""}
          The Admin role can only be granted from the server.
        </p>
      </div>
      {mode === "create" && <p className="rounded-lg bg-page p-3 text-xs text-muted-ink">The user receives a one-time email link (valid 24 h) to set their own password. Admins never see passwords.</p>}
      <DialogFooter>
        <button type="button" onClick={onCancel} className={cn(btn, "border border-soft-border text-navy hover:bg-page")} data-testid="user-form-cancel">Cancel</button>
        <button type="submit" disabled={save.isPending} className={cn(btn, "bg-teal text-white hover:bg-teal-hover")} data-testid="user-form-submit">
          {save.isPending && <Loader2 className="size-4 animate-spin" />} {mode === "create" ? "Create account" : "Save changes"}
        </button>
      </DialogFooter>
    </form>
  );
}

export default function UserManagement() {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const tab: ManagedRole = params.get("tab") === "doctor" ? "doctor" : "patient";
  const status = (params.get("status") as "all" | "active" | "inactive" | null) ?? "all";
  const urlQ = params.get("q") ?? "";
  const [search, setSearch] = useState(urlQ);
  const [page, setPage] = useState(1);
  const [verification, setVerification] = useState("all");
  const [creating, setCreating] = useState(params.get("add") === "1");
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [viewing, setViewing] = useState<AdminUser | null>(null);
  const [confirm, setConfirm] = useState<AdminUser | null>(null);

  useEffect(() => setSearch(urlQ), [urlQ]);
  const setParam = (k: string, v: string | null) => {
    const next = new URLSearchParams(params);
    if (v === null || v === "" || v === "all") next.delete(k); else next.set(k, v);
    next.delete("add");
    setParams(next, { replace: true });
    setPage(1);
  };

  const qs = new URLSearchParams({ role: tab, status, verification, q: urlQ, page: String(page), page_size: String(PAGE_SIZE) });
  const list = useQuery({
    queryKey: ["admin", "users", tab, status, verification, urlQ, page],
    queryFn: () => apiGet<UserListResponse>(`/admin/users?${qs.toString()}`),
    placeholderData: keepPreviousData,
  });
  const data = list.isError ? undefined : list.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  const toggle = useMutation({
    mutationFn: (u: AdminUser) => apiPost<AdminUser>(`/admin/users/${u.id}/${u.is_active ? "deactivate" : "activate"}`),
    onSuccess: (u) => {
      toast.success(`${u.full_name} ${u.is_active ? "activated" : "deactivated"}`);
      qc.invalidateQueries({ queryKey: ["admin"] });
      setConfirm(null);
      setViewing((v) => (v && v.id === u.id ? u : v));
    },
    onError: (err) => toast.error(parseApiError(err).message),
  });
  const sendLink = useMutation({
    mutationFn: (u: AdminUser) => apiPost<MessageResponse>(`/admin/users/${u.id}/send-password-link`),
    onSuccess: (r) => toast.success(r.message),
    onError: (err) => toast.error(parseApiError(err).message),
  });

  return (
    <div className="space-y-6 animate-rise">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="font-heading text-2xl font-bold tracking-tight text-navy sm:text-3xl" data-testid="users-page-title">User Management</h1>
            <LiveBadge />
          </div>
          <p className="mt-1 text-muted-ink">Account details only — clinical records are not visible to admins.</p>
        </div>
        <button onClick={() => setCreating(true)} data-testid="add-user-button" className={cn(btn, "bg-teal text-white hover:bg-teal-hover")}>
          <Plus className="size-4" /> Add user
        </button>
      </div>

      <div className="rounded-2xl border border-soft-border bg-white p-4 shadow-sm sm:p-6">
        <div role="tablist" className="mb-5 inline-flex rounded-lg bg-page p-1" data-testid="users-role-tabs">
          {(["doctor", "patient"] as const).map((r) => (
            <button key={r} role="tab" aria-selected={tab === r} onClick={() => setParam("tab", r)} data-testid={`users-tab-${r}`}
              className={cn("rounded-md px-4 py-2 text-sm font-semibold transition-colors", tab === r ? "bg-white text-teal shadow-sm" : "text-muted-ink hover:text-navy")}>
              {r === "doctor" ? "Doctors" : "Patients"}
            </button>
          ))}
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-3">
          <form className="relative min-w-[220px] flex-1 sm:max-w-sm" onSubmit={(e) => { e.preventDefault(); setParam("q", search.trim()); }}>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#9FB3C8]" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} onBlur={() => search.trim() !== urlQ && setParam("q", search.trim())}
              placeholder="Search name, email, phone… (Enter)" data-testid="users-search-input"
              className="h-10 w-full rounded-lg border border-soft-border bg-page pl-9 pr-3 text-sm text-navy placeholder:text-[#9FB3C8] focus:border-teal focus:outline-none focus:ring-2 focus:ring-teal/20" />
          </form>
          <div className="flex flex-wrap gap-1.5" data-testid="users-status-filter">
            {(["all", "active", "inactive"] as const).map((s) => (
              <button key={s} onClick={() => setParam("status", s)} data-testid={`users-status-${s}`}
                className={cn("rounded-full border px-3 py-1 text-xs font-semibold capitalize transition-colors", status === s ? "border-navy bg-navy text-white" : "border-soft-border text-muted-ink hover:text-navy")}>
                {s}
              </button>
            ))}
          </div>
          {tab === "doctor" && (
            <select value={verification} onChange={(e) => { setVerification(e.target.value); setPage(1); }} data-testid="users-verification-filter"
              className="h-9 rounded-lg border border-soft-border bg-white px-2.5 text-sm text-navy focus:border-teal focus:outline-none">
              <option value="all">All verification</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
            </select>
          )}
          {data && <span className="ml-auto text-xs text-muted-ink" data-testid="users-total">{data.total} {tab === "doctor" ? "doctors" : "patients"}</span>}
        </div>

        {list.isPending ? <SkeletonRows rows={6} /> : list.isError ? <ErrorState onRetry={() => list.refetch()} /> : data?.items.length === 0 ? (
          <EmptyState message="No accounts match these filters." testId="users-empty" />
        ) : (
          <Table data-testid="users-table">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {["Name", "Email", "Phone", "Status", ...(tab === "doctor" ? ["Verification"] : []), "Created", ""].map((h) => (
                  <TableHead key={h} className="text-xs font-semibold uppercase tracking-wider text-muted-ink">{h}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {data?.items.map((u) => (
                <TableRow key={u.id} data-testid={`user-row-${u.email}`} className="transition-colors hover:bg-page/70">
                  <TableCell className="font-medium text-navy">{u.full_name}</TableCell>
                  <TableCell className="text-muted-ink">{u.email}</TableCell>
                  <TableCell className="text-muted-ink">{u.phone}</TableCell>
                  <TableCell><StatusBadge value={u.is_active ? "Active" : "Inactive"} testId={`user-status-${u.email}`} /></TableCell>
                  {tab === "doctor" && <TableCell><StatusBadge value={VERIFY_LABEL[u.verification_status]} /></TableCell>}
                  <TableCell className="text-muted-ink">{formatDate(u.created_at)}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1.5">
                      <button onClick={() => setViewing(u)} data-testid={`user-view-${u.email}`} className="rounded-lg border border-soft-border px-2.5 py-1.5 text-xs font-semibold text-teal transition-colors hover:border-teal hover:bg-light-teal">View</button>
                      <button onClick={() => setEditing(u)} aria-label="Edit" data-testid={`user-edit-${u.email}`} className="grid size-8 place-items-center rounded-lg border border-soft-border text-muted-ink transition-colors hover:border-teal hover:text-teal"><Pencil className="size-3.5" /></button>
                      <button onClick={() => setConfirm(u)} aria-label={u.is_active ? "Deactivate" : "Activate"} data-testid={`user-toggle-${u.email}`}
                        className={cn("grid size-8 place-items-center rounded-lg border border-soft-border transition-colors", u.is_active ? "text-[#E12D39] hover:border-[#E12D39]" : "text-teal hover:border-teal")}>
                        {u.is_active ? <Power className="size-3.5" /> : <UserCheck className="size-3.5" />}
                      </button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        {data && data.total > PAGE_SIZE && (
          <div className="mt-4 flex items-center justify-end gap-2" data-testid="users-pagination">
            <span className="text-xs text-muted-ink">Page {page} of {pages}</span>
            <button disabled={page <= 1} onClick={() => setPage(page - 1)} data-testid="users-prev-page" className="grid size-8 place-items-center rounded-lg border border-soft-border disabled:opacity-40"><ChevronLeft className="size-4" /></button>
            <button disabled={page >= pages} onClick={() => setPage(page + 1)} data-testid="users-next-page" className="grid size-8 place-items-center rounded-lg border border-soft-border disabled:opacity-40"><ChevronRight className="size-4" /></button>
          </div>
        )}
      </div>

      <Dialog open={creating} onOpenChange={(o) => { setCreating(o); if (!o && params.get("add")) setParam("add", null); }}>
        <DialogContent data-testid="add-user-dialog">
          <DialogHeader><DialogTitle className="font-heading text-xl text-navy">Add user</DialogTitle><DialogDescription>Create a doctor or patient account.</DialogDescription></DialogHeader>
          {creating && <UserForm mode="create" initial={{ full_name: "", email: "", phone: "", role: tab }} onDone={() => setCreating(false)} onCancel={() => setCreating(false)} />}
        </DialogContent>
      </Dialog>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent data-testid="edit-user-dialog">
          <DialogHeader><DialogTitle className="font-heading text-xl text-navy">Edit account</DialogTitle><DialogDescription>Passwords can't be viewed or edited here.</DialogDescription></DialogHeader>
          {editing && (
            <UserForm mode="edit" initial={{ id: editing.id, full_name: editing.full_name, email: editing.email, phone: editing.phone, role: editing.role === "doctor" ? "doctor" : "patient" }}
              onDone={() => { setEditing(null); setViewing(null); }} onCancel={() => setEditing(null)} />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <DialogContent data-testid="confirm-toggle-dialog">
          <DialogHeader>
            <DialogTitle className="font-heading text-xl text-navy">{confirm?.is_active ? "Deactivate account?" : "Activate account?"}</DialogTitle>
            <DialogDescription>
              {confirm?.is_active ? `${confirm?.full_name} will be signed out immediately and won't be able to sign in.` : `${confirm?.full_name} will be able to sign in again.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button onClick={() => setConfirm(null)} className={cn(btn, "border border-soft-border text-navy hover:bg-page")} data-testid="confirm-toggle-cancel">Cancel</button>
            <button onClick={() => confirm && toggle.mutate(confirm)} disabled={toggle.isPending} data-testid="confirm-toggle-submit"
              className={cn(btn, confirm?.is_active ? "bg-[#E12D39] text-white hover:bg-[#C81E2B]" : "bg-teal text-white hover:bg-teal-hover")}>
              {toggle.isPending && <Loader2 className="size-4 animate-spin" />} {confirm?.is_active ? "Deactivate" : "Activate"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Sheet open={!!viewing} onOpenChange={(o) => !o && setViewing(null)}>
        <SheetContent side="right" className="w-full sm:max-w-md" data-testid="user-detail-sheet">
          {viewing && (
            <>
              <SheetHeader>
                <SheetTitle className="font-heading text-xl text-navy">{viewing.full_name}</SheetTitle>
                <SheetDescription className="capitalize">{viewing.role} account</SheetDescription>
              </SheetHeader>
              <dl className="grid grid-cols-2 gap-3 px-4 text-sm">
                {[
                  ["Email", viewing.email], ["Phone", viewing.phone],
                  ["Status", viewing.is_active ? "Active" : "Inactive"], ["Verification", VERIFY_LABEL[viewing.verification_status]],
                  ["Created", formatDateTime(viewing.created_at)], ["Last updated", formatDateTime(viewing.updated_at)],
                  ["Last sign-in", viewing.last_login_at ? formatDateTime(viewing.last_login_at) : "Never"], ["Account ID", viewing.id.slice(0, 8) + "…"],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-xl bg-page p-3"><dt className="text-xs text-muted-ink">{k}</dt><dd className="mt-0.5 break-words font-medium text-navy" data-testid={`user-detail-${k.toLowerCase().replace(/\s+/g, "-")}`}>{v}</dd></div>
                ))}
              </dl>
              {viewing.verification_note && <p className="mx-4 rounded-lg border border-soft-border p-3 text-xs text-muted-ink">Verification note: {viewing.verification_note}</p>}
              <div className="flex flex-wrap gap-2 px-4">
                <button onClick={() => setEditing(viewing)} className={cn(btn, "border border-soft-border text-navy hover:bg-page")} data-testid="user-detail-edit"><Pencil className="size-4" /> Edit</button>
                <button onClick={() => sendLink.mutate(viewing)} disabled={sendLink.isPending || !viewing.is_active} className={cn(btn, "border border-soft-border text-navy hover:bg-page")} data-testid="user-detail-send-link">
                  {sendLink.isPending ? <Loader2 className="size-4 animate-spin" /> : <Mail className="size-4" />} Send password link
                </button>
                <button onClick={() => setConfirm(viewing)} className={cn(btn, viewing.is_active ? "text-[#E12D39] hover:bg-[#FEE2E2]" : "text-teal hover:bg-light-teal")} data-testid="user-detail-toggle">
                  <Power className="size-4" /> {viewing.is_active ? "Deactivate" : "Activate"}
                </button>
              </div>
              <p className="px-4 text-xs text-[#829AB1]">Clinical records are not available to admins.</p>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
