import React from "react";
import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";

import { AuthProvider, useAuth } from "./hooks/useAuth";
import { useMaintenanceCheck } from "./hooks/useMaintenanceCheck";

import Login from "./pages/Login";
import Welcome from "./pages/Welcome";
import Dashboard from "./pages/Dashboard";
import MaintenancePage from "./pages/MaintenancePage";

import MateriView from "./components/MateriView";
import AssessmentView from "./components/AssessmentView";
import ProjectView from "./components/ProjectView";
import CertificateView from "./components/CertificateView";
import CertificateVerification from "./pages/CertificateVerification";
import SolusiBatal from "./pages/SolusiBatal";

// Komponen internal untuk menentukan halaman default di dashboard berdasarkan role
const DashboardHome = () => {
    const { user } = useAuth();

    // Kalau user belum kebaca, jangan render apa-apa dulu
    if (!user) return null;

    // Mentor/Admin langsung ke Project
    if (["mentor", "admin"].includes(user.role?.toLowerCase())) {
        return <Navigate to="project" replace />;
    }

    // Siswa default ke Materi
    return <Navigate to="materi" replace />;
};

// Halaman khusus siswa (Materi & Assessment)
// Kalau Mentor/Admin masuk, diarahkan ke Project
// Jika requireAccess diberikan, cek apakah user punya akses
const StudentRoute = ({ children, requireAccess }) => {
    const { user } = useAuth();

    if (!user) return null;

    // Mentor/Admin tetap diarahkan ke Project
    if (["mentor", "admin"].includes(user.role?.toLowerCase())) {
        return <Navigate to="../project" replace />;
    }

    // Cek akses berdasarkan halaman yang diminta
    if (requireAccess === 'assessment' && !user.hasAssessmentAccess) {
        console.log("Access denied: No assessment access, redirecting to materi");
        return <Navigate to="/dashboard/materi" replace />;
    }
    if (requireAccess === 'project' && !user.hasProjectAccess) {
        console.log("Access denied: No project access, redirecting to materi");
        return <Navigate to="/dashboard/materi" replace />;
    }
    if (requireAccess === 'certificate' && !user.hasCertificateAccess) {
        console.log("Access denied: No certificate access, redirecting to materi");
        return <Navigate to="/dashboard/materi" replace />;
    }

    return children;
};

// Halaman khusus Mentor/Admin (Project)
// Siswa yang punya akses project juga bisa masuk
const MentorRoute = ({ children }) => {
    const { user } = useAuth();

    if (!user) return null;

    // Mentor/Admin langsung boleh akses
    if (["mentor", "admin"].includes(user.role?.toLowerCase())) {
        return children;
    }

    // Siswa: cek apakah punya akses project
    if (user.hasProjectAccess) {
        return children;
    }

    // Tidak punya akses, redirect ke materi
    console.log("Access denied: No project access, redirecting to materi");
    return <Navigate to="/dashboard/materi" replace />;
};

// Proteksi halaman: kalau belum login, lempar ke login
// Jika maintenance aktif dan bukan admin, tampilkan halaman maintenance
const ProtectedRoute = ({ children }) => {
    const { user, loading } = useAuth();
    const { isMaintenanceMode, maintenanceMessage, loading: maintenanceLoading } = useMaintenanceCheck();

    // Show loading while checking auth or maintenance status
    if (loading || maintenanceLoading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gray-50">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
            </div>
        );
    }

    // Not logged in - redirect to login
    if (!user) {
        return <Navigate to="/login" replace />;
    }

    // Check if maintenance mode is active
    // Only admin can access during maintenance
    if (isMaintenanceMode && user.role?.toLowerCase() !== 'admin') {
        return <MaintenancePage message={maintenanceMessage} />;
    }

    return children;
};

export default function App() {
    return (
        <AuthProvider>
            {/* INI YANG PENTING: basename baca dari Vite Config */}
            <Router basename={import.meta.env.BASE_URL}>
                <Routes>
                    <Route path="/" element={<Navigate to="/login" replace />} />
                    <Route path="/login" element={<Login />} />

                    {/* Public Route */}
                    <Route path="/verify/:credentialCode" element={<CertificateVerification />} />
                    <Route path="/solusi-batal/:kodeKelas/:kodeRedeem" element={<SolusiBatal />} />

                    {/* Protected Routes */}
                    <Route
                        path="/welcome"
                        element={
                            <ProtectedRoute>
                                <Welcome />
                            </ProtectedRoute>
                        }
                    />

                    {/* Dashboard with Nested Routes */}
                    <Route
                        path="/dashboard"
                        element={
                            <ProtectedRoute>
                                <Dashboard />
                            </ProtectedRoute>
                        }
                    >
                        <Route index element={<DashboardHome />} />

                        <Route
                            path="materi"
                            element={
                                <StudentRoute>
                                    <MateriView />
                                </StudentRoute>
                            }
                        />

                        <Route
                            path="assessment"
                            element={
                                <StudentRoute requireAccess="assessment">
                                    <AssessmentView />
                                </StudentRoute>
                            }
                        />

                        <Route
                            path="project"
                            element={
                                <MentorRoute>
                                    <ProjectView />
                                </MentorRoute>
                            }
                        />

                        <Route
                            path="certificate"
                            element={
                                <StudentRoute requireAccess="certificate">
                                    <CertificateView />
                                </StudentRoute>
                            }
                        />
                    </Route>

                    {/* Catch-all route untuk URL yang tidak valid / typo (mencegah blank screen) */}
                    <Route path="*" element={<Navigate to="/login" replace />} />
                </Routes>
            </Router>
        </AuthProvider>
    );
}
