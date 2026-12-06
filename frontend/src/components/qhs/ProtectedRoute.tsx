import { Navigate, useLocation } from "react-router-dom";
import { Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import { dashboardPath, useMe } from "@/lib/auth";
import type { AnyRole } from "@/lib/types";
import DoctorVerificationGate from "@/components/qhs/DoctorVerificationGate";

/** Gate a page behind a valid session and the role stored in PostgreSQL. The backend enforces the same rules. */
export default function ProtectedRoute({ role, children }: { role: AnyRole; children: ReactNode }) {
  const { data: user, isPending, isError } = useMe();
  const location = useLocation();

  if (isPending) {
    return (
      <div className="grid min-h-screen place-items-center bg-page" data-testid="protected-route-loading">
        <Loader2 className="size-6 animate-spin text-teal" />
      </div>
    );
  }
  if (isError || !user) {
    return <Navigate to={role === "admin" ? "/qhs-control/login" : "/login"} replace state={{ from: location.pathname }} />;
  }
  if (user.role !== role) {
    return <Navigate to={dashboardPath(user.role)} replace />;
  }
  if (role === "doctor" && user.doctor?.verification_status !== "verified") {
    return <DoctorVerificationGate user={user} />;
  }
  return <>{children}</>;
}
