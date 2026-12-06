import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { apiGet, apiPost } from "@/lib/api";

interface CareReq { id: string; doctor_name: string; requested_at: string | null }

export function CareRequestBanner() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["patient", "care-requests"], queryFn: () => apiGet<CareReq[]>("/patient/care-requests"), refetchInterval: 30_000 });
  const mut = useMutation({
    mutationFn: ({ id, approve }: { id: string; approve: boolean }) => apiPost(`/patient/care-requests/${id}`, { approve }),
    onSuccess: (_d, v) => { qc.invalidateQueries({ queryKey: ["patient", "care-requests"] }); toast.success(v.approve ? "Doctor access approved" : "Request declined"); },
    onError: () => toast.error("Could not save your decision"),
  });
  if (!q.data?.length) return null;
  return (
    <div className="mb-6 space-y-2" data-testid="care-request-banner">
      {q.data.map((r) => (
        <div key={r.id} data-testid={`care-request-${r.id}`} className="flex flex-wrap items-center gap-3 rounded-xl border border-[#4C63B6]/30 bg-[#E0E8F9] px-4 py-3 text-sm text-navy">
          <ShieldCheck className="size-4 text-[#2D3A8C]" />
          <span className="flex-1"><b>Dr. {r.doctor_name}</b> asked to add you as a patient. Approving lets them view and manage your clinical records.</span>
          <button disabled={mut.isPending} onClick={() => mut.mutate({ id: r.id, approve: true })} data-testid={`care-approve-${r.id}`} className="rounded-lg bg-teal px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Approve</button>
          <button disabled={mut.isPending} onClick={() => mut.mutate({ id: r.id, approve: false })} data-testid={`care-decline-${r.id}`} className="rounded-lg border border-soft-border bg-white px-3 py-1.5 text-xs font-semibold text-navy disabled:opacity-50">Decline</button>
        </div>
      ))}
    </div>
  );
}
