import React from 'react';
import { useAuth } from '../hooks/useAuth';
import { BookOpen, ClipboardList, Briefcase, LogOut, Menu, Award } from 'lucide-react';
import { Outlet, Link, useLocation } from 'react-router-dom';

export default function Dashboard() {
    const { user, logout } = useAuth();
    const location = useLocation();

    // Determine active tab based on current URL path
    const getActiveTab = () => {
        const path = location.pathname;
        if (path.includes('/materi')) return 'materi';
        if (path.includes('/assessment')) return 'assessment';
        if (path.includes('/project')) return 'project';
        if (path.includes('/certificate')) return 'certificate';
        return 'materi'; // Default
    };

    const activeTab = getActiveTab();

    // Menu Sertifikat hanya tampil jika hasCertificateAccess = true
    // Tambahan aturan untuk siswa WPB dan Bootcamp: wajib didaftarkan per 1 April 2026
    let showCertMenu = user?.hasCertificateAccess;
    if (user?._collection === 'users_bootcamp' || user?._collection === 'users_wpb') {
        if (!user?.registeredAfterApril2026) {
            showCertMenu = false;
        }
    }

    const menuItems = [
        { id: 'materi', label: 'Materi', icon: BookOpen, path: '/dashboard/materi' },
        // Menu Assessment hanya tampil jika hasAssessmentAccess = true
        user?.hasAssessmentAccess && { id: 'assessment', label: 'Assessment', icon: ClipboardList, path: '/dashboard/assessment' },
        // Menu Project hanya tampil jika hasProjectAccess = true
        user?.hasProjectAccess && { id: 'project', label: 'Project', icon: Briefcase, path: '/dashboard/project' },
        // Menu Sertifikat hanya tampil jika hasCertificateAccess = true & aturan batch baru
        showCertMenu && { id: 'certificate', label: 'Presensi & Sertifikat', icon: Award, path: '/dashboard/certificate' },
    ].filter(Boolean); // Hapus item false/undefined

    // Mobile Menu State for Materi View
    const [mobileMateriMenuOpen, setMobileMateriMenuOpen] = React.useState(false);

    // Cek Role untuk menyembunyikan menu
    const isMentorOrAdmin = ['mentor', 'admin'].includes(user?.role?.toLowerCase());

    // Redirect Mentor ke Project jika nyasar ke tab lain (Opsional, tapi diminta "default ke project")
    // Note: Idealnya di App.jsx tapi di sini juga bisa untuk proteksi User Interface
    // useEffect(() => {
    //     if (isMentorOrAdmin && activeTab !== 'project') {
    //         navigate('/dashboard/project');
    //     }
    // }, [user, activeTab]);

    return (
        <div className="min-h-screen bg-[#fdfaff] flex flex-col">
            {/* Header (Desktop & Mobile) */}
            <header className="bg-[#652f8e] sticky top-0 z-50 px-4 md:px-8 py-4 shadow-lg shadow-purple-900/20">
                <div className="max-w-7xl mx-auto flex lg:grid lg:grid-cols-[1fr_auto_1fr] items-center justify-between gap-4">
                    {/* Left: Logo & Title (with Mobile Menu Toggle) */}
                    <div className="flex items-center gap-4 min-w-0">
                        {/* Mobile: Hamburger Menu for Materi/Project List - HIDE for Mentor */}
                        {(activeTab === 'materi' || activeTab === 'project') && !isMentorOrAdmin && (
                            <button
                                onClick={() => setMobileMateriMenuOpen(true)}
                                className="lg:hidden p-2 -ml-2 text-white hover:bg-white/10 rounded-lg transition-colors"
                            >
                                <Menu size={24} />
                            </button>
                        )}

                        <div className="w-10 h-10 bg-white/10 rounded-xl flex items-center justify-center p-1 backdrop-blur-sm shrink-0">
                            <img src={`${import.meta.env.BASE_URL}logo.png`} alt="SC" className="w-full h-full object-contain brightness-0 invert" />
                        </div>
                        <div className="min-w-0">
                            <h1 className="font-bold text-white text-lg leading-tight truncate">Student Center Ioda Academy</h1>
                            <p className="text-xs text-purple-200 truncate max-w-[200px] md:max-w-xs" title={user?.classTitle}>
                                {user?.classTitle || 'Learning Management System'}
                            </p>
                        </div>
                    </div>

                    {/* Center: Navigation - HIDE for Mentor/Admin */}
                    {!isMentorOrAdmin && (
                        <nav className="hidden lg:flex items-center justify-center gap-1 bg-white/10 p-1 rounded-2xl backdrop-blur-sm border border-white/10 w-fit mx-auto">
                            {menuItems.map((item) => (
                                <Link
                                    key={item.id}
                                    to={item.path}
                                    className={`px-3 lg:px-4 py-2 rounded-xl text-sm font-bold transition-all flex items-center gap-2 ${activeTab === item.id
                                        ? 'bg-white text-[#652f8e] shadow-sm'
                                        : 'text-purple-100 hover:text-white hover:bg-white/10'
                                        }`}
                                >
                                    <item.icon size={18} strokeWidth={activeTab === item.id ? 2.5 : 2} />
                                    {item.label}
                                </Link>
                            ))}
                        </nav>
                    )}

                    {/* Placeholder jika menu tengah hilang agar layout tetap 3 kolom seimbang (opsional) */}
                    {isMentorOrAdmin && <div className="hidden lg:block"></div>}

                    {/* Right: User Profile & Logout */}
                    <div className="flex items-center justify-end gap-6 shrink-0 min-w-0">
                        <div className="hidden lg:block text-right min-w-0">
                            <p className="text-sm font-bold text-white uppercase tracking-wider truncate max-w-[200px]">{user?.name}</p>
                            <div className="flex items-center justify-end gap-1.5 ">
                                {user?.classCode && (
                                    <span className="text-[10px] px-1.5 py-0.5 bg-yellow-400 text-[#652f8e] rounded font-bold">{user.classCode}</span>
                                )}
                            </div>
                        </div>
                        <button
                            onClick={logout}
                            className="p-2 text-purple-200 hover:text-white hover:bg-white/10 rounded-lg transition-all"
                            title="Keluar"
                        >
                            <LogOut size={22} strokeWidth={2} />
                        </button>
                    </div>
                </div>
            </header>

            {/* Main Content */}
            <main className="flex-1 w-full max-w-[1920px] mx-auto pb-24 md:pb-0">
                <Outlet context={{ mobileMateriMenuOpen, setMobileMateriMenuOpen }} />
            </main>

            {/* Mobile Bottom Navigation - HIDE for Mentor/Admin */}
            {!isMentorOrAdmin && (
                <div className="lg:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-purple-50 px-6 py-3 pb-safe flex justify-between items-center z-50 shadow-[0_-4px_20px_rgba(0,0,0,0.03)]">
                    {menuItems.map((item) => (
                        <Link
                            key={item.id}
                            to={item.path}
                            className={`flex flex-col items-center gap-1 p-2 rounded-xl transition-all ${activeTab === item.id
                                ? 'text-[#652f8e] bg-[#f3e8ff]'
                                : 'text-gray-400 hover:text-[#652f8e]/70'
                                }`}
                        >
                            <item.icon size={24} strokeWidth={activeTab === item.id ? 2.5 : 2} />
                            <span className="text-[10px] font-bold">{item.label}</span>
                        </Link>
                    ))}
                </div>
            )}
        </div>
    );
}
