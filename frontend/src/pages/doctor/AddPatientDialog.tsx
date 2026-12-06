import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ApiError, apiGet, apiPost } from "@/lib/api";

interface Lookup { health_id: string; name: string; link_status: string | null }
interface LinkReq { id: string; health_id: string; name: string; status: string; requested_at: string | null }

const errMsg = (e: unknown, fallback: string) =>
  e instanceof ApiError && typeof (e.body as { detail?: unknown })?.detail === "string" ? (e.body as { detail: string }).detail : fallback;

export function AddPatientDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const qc = useQueryClient();
  const [hid, setHid] = useState("");
  const [found, setFound] = useState<Lookup | null>(null);
  const [error, setError] = useState("");
  const reqs = useQuery({ queryKey: ["clinical", "link-requests"], queryFn: () => apiGet<LinkReq[]>("/clinical/link-requests"), enabled: open });
  const lookup = useMutation({
    mutationFn: () => apiGet<Lookup>(`/clinical/link-lookup?health_id=${encodeURIComponent(hid.trim())}`),
    onSuccess: (d) => { setFound(d); setError(""); },
    onError: (e) => { setFound(null); setError(errMsg(e, "Lookup failed")); },
  });
  const link = useMutation({
    mutationFn: () => apiPost("/clinical/link-requests", { health_id: found!.health_id }),
    onSuccess: () => {
      toast.success("Request sent. The patient must approve it in their portal.");
      setFound((f) => f && { ...f, link_status: "pending" });
      qc.invalidateQueries({ queryKey: ["clinical", "link-requests"] });
    },
    onError: (e) => toast.error(errMsg(e, "Could not send request")),
  });
  const status = found?.link_status;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md" data-testid="add-patient-dialog">
        <DialogHeader>
          <DialogTitle className="font-heading text-lg font-bold text-navy">Add Patient</DialogTitle>
          <DialogDescription>Find a registered patient by their unique Health ID. They are added to your list only after they approve.</DialogDescription>
        </DialogHeader>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (hid.trim()) lookup.mutate(); }}>
          <input value={hid} onChange={(e) => setHid(e.target.value)} placeholder="Health ID e.g. QHS-2026-000123" data-testid="add-patient-health-id-input"
            className="h-10 flex-1 rounded-lg border border-soft-border bg-page px-3 font-mono text-sm text-navy focus:border-teal focus:outline-none" />
          <button type="submit" disabled={lookup.isPending || !hid.trim()} data-testid="add-patient-search-btn"
            className="inline-flex items-center gap-1.5 rounded-lg bg-navy px-4 text-sm font-semibold text-white disabled:opacity-50"><Search className="size-4" />Search</button>
        </form>
        {error && <p className="text-sm text-[#CF1124]" data-testid="add-patient-error">{error}</p>}
        {found && (
          <div className="rounded-xl border border-soft-border p-4" data-testid="add-patient-result">
            <p className="font-semibold text-navy" data-testid="add-patient-result-name">{found.name}</p>
            <p className="font-mono text-xs text-muted-ink">{found.health_id}</p>
            {status === "approved" ? <p className="mt-2 text-sm text-teal" data-testid="add-patient-already-linked">Already in your patient list.</p>
              : status === "pending" ? <p className="mt-2 text-sm text-[#92400E]" data-testid="add-patient-pending">Waiting for patient approval.</p>
              : <button onClick={() => link.mutate()} disabled={link.isPending} data-testid="add-patient-request-btn"
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-teal px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                  <UserPlus className="size-4" />{status === "declined" ? "Request access again" : "Request access"}</button>}
          </div>
        )}
        {!!reqs.data?.length && (
          <div data-testid="add-patient-requests">
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted-ink">Your requests</p>
            <ul className="space-y-1 text-sm">
              {reqs.data.map((r) => (
                <li key={r.id} className="flex justify-between gap-2" data-testid={`link-request-${r.health_id}`}>
                  <span className="text-navy">{r.name} <span className="font-mono text-xs text-muted-ink">{r.health_id}</span></span>
                  <span className={r.status === "declined" ? "text-xs font-semibold text-[#CF1124]" : "text-xs font-semibold text-[#92400E]"}>{r.status}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
