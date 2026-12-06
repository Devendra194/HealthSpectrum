import { Navigate, Routes, Route } from "react-router-dom";
import Login from "@/pages/Login";
import Register from "@/pages/Register";
import { ForgotPassword, ResetPassword } from "@/pages/PasswordRecovery";
import DoctorDashboard from "@/pages/doctor/DoctorDashboard";
import PatientDashboard from "@/pages/patient/PatientDashboard";
import { AiAssistantPage, HumanBodyPage } from "@/pages/patient/PatientExtras";
import SectionPage from "@/pages/SectionPage";
import AccountPage from "@/pages/AccountPage";
import ProtectedRoute from "@/components/qhs/ProtectedRoute";
import AppShell from "@/components/qhs/AppShell";
import AdminLogin from "@/pages/admin/AdminLogin";
import AdminDashboard from "@/pages/admin/AdminDashboard";
import UserManagement from "@/pages/admin/UserManagement";
import DoctorVerification from "@/pages/admin/DoctorVerification";
import AuditLogs from "@/pages/admin/AuditLogs";
import Reports from "@/pages/admin/Reports";
import AdminSettings from "@/pages/admin/AdminSettings";

// One <Route> per page in src/pages; BrowserRouter already wraps this in main.tsx.
export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />

      <Route
        path="/doctor"
        element={
          <ProtectedRoute role="doctor">
            <AppShell role="doctor" />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<DoctorDashboard />} />
        <Route path="settings" element={<AccountPage role="doctor" mode="settings" />} />
        <Route path=":section" element={<SectionPage role="doctor" />} />
      </Route>

      <Route
        path="/patient"
        element={
          <ProtectedRoute role="patient">
            <AppShell role="patient" />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<PatientDashboard />} />
        <Route path="profile" element={<AccountPage role="patient" mode="profile" />} />
        <Route path="settings" element={<AccountPage role="patient" mode="settings" />} />
        <Route path="ai-assistant" element={<AiAssistantPage />} />
        <Route path="human-body" element={<HumanBodyPage />} />
        <Route path=":section" element={<SectionPage role="patient" />} />
      </Route>

      <Route path="/admin/login" element={<AdminLogin />} />
      <Route
        path="/admin"
        element={
          <ProtectedRoute role="admin">
            <AppShell role="admin" />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<AdminDashboard />} />
        <Route path="users" element={<UserManagement />} />
        <Route path="verifications" element={<DoctorVerification />} />
        <Route path="audit-logs" element={<AuditLogs />} />
        <Route path="reports" element={<Reports />} />
        <Route path="settings" element={<AdminSettings view="settings" />} />
        <Route path="profile" element={<AdminSettings view="profile" />} />
        <Route path="*" element={<Navigate to="dashboard" replace />} />
      </Route>

      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}
