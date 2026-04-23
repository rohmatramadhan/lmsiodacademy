import React from "react";
import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./hooks/useAuth";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import SalesTransactions from "./pages/SalesTransactions";
import RefundManagement from "./pages/RefundManagement";
import AdminLayout from "./layouts/AdminLayout";

import Users from "./pages/Users";
import Tools from "./pages/Tools";
import ClassDashboard from "./pages/class-management/ClassDashboard";
import ClassDetailLayout from "./pages/class-management/ClassDetailLayout";
import MaterialManager from "./pages/class-management/views/MaterialManager";
import CurriculumManager from "./pages/class-management/views/CurriculumManager";
import QuizManager from "./pages/class-management/views/QuizManager";
import ProjectManager from "./pages/class-management/views/ProjectManager";
import RecordingManager from "./pages/class-management/views/RecordingManager";
import SertifikatManager from "./pages/class-management/views/SertifikatManager";
import SertifikatEditor from "./pages/class-management/views/SertifikatEditor";
import SertifikatPreview from "./pages/class-management/views/SertifikatPreview";
import QuestionBankDetail from "./pages/QuestionBankDetail";
import StudentScores from "./pages/StudentScores";
import CertificateManagement from "./pages/CertificateManagement";
import Schedules from "./pages/Schedules";
import ScheduleDetail from "./pages/ScheduleDetail";
import FeedbackDashboard from "./pages/feedback/FeedbackDashboard";
import FeedbackClassManager from "./pages/feedback/FeedbackClassManager";
import FeedbackMasterTrainer from "./pages/feedback/FeedbackMasterTrainer";
import FeedbackPerKelas from "./pages/feedback/FeedbackPerKelas";
import FeedbackManagement from "./pages/feedback/FeedbackManagement";

// Feedback Details
import DetailKelas from "./pages/feedback/details/DetailKelas";
import DetailCM from "./pages/feedback/details/DetailCM";
import DetailMT from "./pages/feedback/details/DetailMT";
import DetailMateri from "./pages/feedback/details/DetailMateri";

const DashboardRoute = () => {
  const { user } = useAuth();
  if (user?.role === 'class_manager') {
    return <Navigate to="/user-management" replace />;
  }
  return <Dashboard />;
};

// Placeholder Components for now
const ToolsPlaceholder = () => <div className="p-4 bg-white rounded-xl shadow">Admin Tools Module (Coming Soon)</div>;

const ProtectedRoute = ({ children }) => {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#d32f2f]"></div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.role !== 'admin' && user.role !== 'class_manager') {
    return <Navigate to="/login" replace />;
  }

  return children;
};

export default function App() {
  return (
    <AuthProvider>
      <Router basename={import.meta.env.BASE_URL}>
        <Routes>
          <Route path="/login" element={<Login />} />

          <Route path="/" element={
            <ProtectedRoute>
              <AdminLayout />
            </ProtectedRoute>
          }>
            <Route index element={<Navigate to="/dashboard" replace />} />
            <Route path="dashboard" element={
              <DashboardRoute />
            } />
            <Route path="sales-transactions" element={
              <ProtectedRoute><SalesTransactions /></ProtectedRoute>
            } />
            <Route path="refund-management/:tab?" element={
              <ProtectedRoute><RefundManagement /></ProtectedRoute>
            } />
            <Route path="user-management" element={<Users />} />
            <Route path="class-management" element={<ClassDashboard />} />
            <Route path="class-management/:kodeBasis" element={<ClassDetailLayout />}>
              <Route index element={<Navigate to="materi" replace />} />
              <Route path="materi" element={<MaterialManager />} />
              <Route path="kurikulum" element={<CurriculumManager />} />
              <Route path="kuis" element={<QuizManager />} />
              <Route path="project" element={<ProjectManager />} />
              <Route path="sertifikat" element={<SertifikatManager />} />
              <Route path="sertifikat/edit" element={<SertifikatEditor />} />
              <Route path="sertifikat/preview" element={<SertifikatPreview />} />
              <Route path="rekaman" element={<RecordingManager />} />
            </Route>
            <Route path="questions/:docId" element={<QuestionBankDetail />} />
            <Route path="schedules" element={<Schedules />} />
            <Route path="schedules/:collectionId/:batchId" element={<ScheduleDetail />} />
            <Route path="schedules/:collectionId/:batchId/:tab" element={<ScheduleDetail />} />
            <Route path="student-scores" element={<StudentScores />} />
            <Route path="tools" element={<Tools />} />
            <Route path="certificate-management" element={<CertificateManagement />} />
            {/* Feedback & Performa Routes — Admin Only */}
            <Route path="feedback-dashboard" element={<FeedbackDashboard />} />
            <Route path="feedback-class-manager" element={<FeedbackClassManager />} />
            <Route path="feedback-master-trainer" element={<FeedbackMasterTrainer />} />
            <Route path="feedback-per-kelas" element={<FeedbackPerKelas />} />
            <Route path="feedback-tugas-staf" element={<FeedbackManagement />} />
            
            {/* Feedback Detail Routes */}
            <Route path="feedback-per-kelas/detail/:kodeKelas" element={<DetailKelas />} />
            <Route path="feedback-class-manager/detail/:id" element={<DetailCM />} />
            <Route path="feedback-master-trainer/detail/:id" element={<DetailMT />} />
            <Route path="feedback-materi/detail/:id" element={<DetailMateri />} />
          </Route>
        </Routes>
      </Router>
    </AuthProvider>
  );
}
