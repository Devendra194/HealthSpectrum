import { Navigate, Routes, Route } from "react-router-dom";
import Login from "@/pages/Login";
import Register from "@/pages/Register";
import { ForgotPassword, ResetPassword } from "@/pages/PasswordRecovery";
import DoctorDashboard from "@/pages/doctor/DoctorDashboard";
import DoctorPatientsList from "@/pages/doctor/DoctorPatientsList";
import PatientProfile from "@/pages/doctor/PatientProfile";
import PrescriptionsPage from "@/pages/doctor/PrescriptionsPage";
import ClinicalAlertsPage from "@/pages/doctor/ClinicalAlertsPage";
import PgxRiskQueuePage from "@/pages/doctor/PgxRiskQueuePage";
import { ClinicalSamplesProvider } from "@/pages/doctor/samples/ClinicalSamplesProvider";
import PatientDashboard from "@/pages/patient/PatientDashboard";
import { AiAssistantPage, HumanBodyPage } from "@/pages/patient/PatientExtras";
import PatientMedicineSchedule from "@/pages/patient/PatientMedicineSchedule";
import { MyAllergies, MyGeneticReport, MyPrescriptions } from "@/pages/patient/PatientRecords";
import DoctorMedicineSchedule from "@/pages/doctor/DoctorMedicineSchedule";
import SectionPage from "@/pages/SectionPage";
import AccountPage from "@/pages/AccountPage";
import ProtectedRoute from "@/components/qhs/ProtectedRoute";
import AppShell from "@/components/qhs/AppShell";
import AdminLogin from "@/pages/admin/AdminLogin";
import AdminDashboard from "@/pages/admin/AdminDashboard";
import { ManageDoctors, ManagePatients } from "@/pages/admin/ManageAccounts";
import DoctorVerification from "@/pages/admin/DoctorVerification";
import AuditLogs from "@/pages/admin/AuditLogs";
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
            <ClinicalSamplesProvider><AppShell role="doctor" /></ClinicalSamplesProvider>
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<DoctorDashboard />} />
        <Route path="settings" element={<AccountPage role="doctor" mode="settings" />} />
        <Route path="patients" element={<DoctorPatientsList />} />
        <Route path="patients/:patientId" element={<PatientProfile />} />
        <Route path="prescriptions" element={<PrescriptionsPage />} />
        <Route path="clinical-alerts" element={<ClinicalAlertsPage />} />
        <Route path="pgx-risk-queue" element={<PgxRiskQueuePage />} />
        <Route path="medicine-schedule" element={<DoctorMedicineSchedule />} />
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
        <Route path="medicine-schedule" element={<PatientMedicineSchedule />} />
        <Route path="genetic-report" element={<MyGeneticReport />} />
        <Route path="allergies" element={<MyAllergies />} />
        <Route path="prescriptions" element={<MyPrescriptions />} />
        <Route path=":section" element={<SectionPage role="patient" />} />
      </Route>

      {/* Private admin console: not linked from any public page. Security comes from backend auth, not the URL. */}
      <Route path="/qhs-control/login" element={<AdminLogin />} />
      <Route
        path="/qhs-control"
        element={
          <ProtectedRoute role="admin">
            <AppShell role="admin" />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<AdminDashboard />} />
        <Route path="doctor-verification" element={<DoctorVerification />} />
        <Route path="doctors" element={<ManageDoctors />} />
        <Route path="patients" element={<ManagePatients />} />
        <Route path="audit-logs" element={<AuditLogs />} />
        <Route path="settings" element={<AdminSettings />} />
        <Route path="*" element={<Navigate to="dashboard" replace />} />
      </Route>

      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}
