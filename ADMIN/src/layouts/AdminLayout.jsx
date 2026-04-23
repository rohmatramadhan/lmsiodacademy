import { useState } from 'react';
import { Outlet, useLocation, useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { usePresence } from '../hooks/usePresence';
import OnlineStaff from '../components/presence/OnlineStaff';
import { LayoutDashboard, Users, Wrench, LogOut, Menu, X, Shield, BookOpen, ChevronLeft, ChevronRight, School, GraduationCap, Award, ShieldCheck, CalendarDays, ChevronDown, TrendingDown, MessageSquare, BarChart2, UserCheck, Star, PieChart, Database } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import logo from '../assets/logo.png';

export default function AdminLayout() {
    const { user, logout } = useAuth();
    usePresence(); // Aktifkan pelacakan kehadiran admin
    const location = useLocation();
    const navigate = useNavigate();
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
    const [openGroup, setOpenGroup] = useState(null); // 'class' | 'user' | null

    const menuStructure = [
        {
            id: 'analytics',
            label: 'Sales & Analytics',
            icon: LayoutDashboard,
            children: [
                { path: '/dashboard', label: 'Sales Overview', icon: LayoutDashboard },
                { path: '/sales-transactions', label: 'Rincian Transaksi', icon: BookOpen },
                { path: '/refund-management', label: 'Refund Peserta', icon: TrendingDown },
            ]
        },
        {
            id: 'user',
            label: 'User Management',
            icon: Users,
            children: [
                { path: '/user-management', label: 'Data Peserta', icon: Users },
                { path: '/student-scores', label: 'Nilai Siswa', icon: GraduationCap },
                { path: '/certificate-management', label: 'Sertifikat Peserta', icon: ShieldCheck },
            ]
        },
        {
            id: 'class',
            label: 'Class Management',
            icon: School,
            children: [
                { path: '/class-management', label: 'Data Kelas', icon: School },
                { path: '/schedules', label: 'Jadwal & Sesi', icon: CalendarDays },
            ]
        },
        {
            id: 'feedback',
            label: 'Performa',
            icon: MessageSquare,
            adminOnly: true,
            children: [
                { path: '/feedback-dashboard', label: 'Dashboard', icon: BarChart2 },
                { path: '/feedback-class-manager', label: 'Class Manager', icon: UserCheck },
                { path: '/feedback-master-trainer', label: 'Master Trainer', icon: Star },
                { path: '/feedback-per-kelas', label: 'Kelas', icon: PieChart },
                { path: '/feedback-tugas-staf', label: 'Penugasan', icon: Database },
            ]
        },
        { path: '/tools', label: 'Admin Tools', icon: Wrench },
    ];

    const isActive = (path) => {
        if (location.pathname === path) return true;
        // Don't mark '/dashboard' active if path is just starting with it because it matches exactly
        if (path !== '/dashboard' && location.pathname.startsWith(path)) return true;
        return false;
    };

    const isGroupActive = (children) => children.some(c => isActive(c.path));

    const toggleGroup = (id) => {
        setOpenGroup(prev => prev === id ? null : id);
    };

    const getEffectiveOpen = (id, children) => {
        if (openGroup === id) return true;
        if (openGroup === null && isGroupActive(children)) return true;
        return false;
    };

    const [hoveredGroup, setHoveredGroup] = useState(null);

    const renderNavItems = (onClickItem) => {
        const filteredStructure = menuStructure.filter(item => {
            if (user?.role === 'class_manager' && item.id === 'analytics') return false;
            if (item.adminOnly && user?.role !== 'admin') return false;
            return true;
        });

        return filteredStructure.map((item) => {
            if (item.children) {
                const isOpen = getEffectiveOpen(item.id, item.children);
                const groupActive = isGroupActive(item.children);

                // ── COLLAPSED MODE: hanya icon, popup submenu saat hover ──
                if (isSidebarCollapsed) {
                    return (
                        <div
                            key={item.id}
                            className="relative"
                            onMouseEnter={() => setHoveredGroup(item.id)}
                            onMouseLeave={() => setHoveredGroup(null)}
                        >
                            <button
                                className={`w-full flex items-center justify-center p-2.5 rounded-xl transition-all duration-300 ${groupActive
                                        ? 'bg-[#FFC107] text-black shadow-lg shadow-[#FFC107]/20'
                                        : 'text-gray-400 hover:bg-gray-50 hover:text-[#2e1a47]'
                                    }`}
                                title={item.label}
                            >
                                <item.icon size={20} className="shrink-0" />
                                {groupActive && (
                                    <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 bg-white rounded-full" />
                                )}
                            </button>

                            <AnimatePresence>
                                {hoveredGroup === item.id && (
                                    <motion.div
                                        initial={{ opacity: 0, x: -8, scale: 0.95 }}
                                        animate={{ opacity: 1, x: 0, scale: 1 }}
                                        exit={{ opacity: 0, x: -8, scale: 0.95 }}
                                        transition={{ duration: 0.15, ease: 'easeOut' }}
                                        className="absolute left-full top-0 ml-2 z-50 bg-white/95 backdrop-blur-xl rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.1)] border border-gray-100 p-2 min-w-[210px]"
                                        onMouseEnter={() => setHoveredGroup(item.id)}
                                        onMouseLeave={() => setHoveredGroup(null)}
                                    >
                                        <div className="px-3 py-2 mb-1 border-b border-gray-50">
                                            <p className="text-[10px] font-black uppercase tracking-[0.15em] text-gray-400">{item.label}</p>
                                        </div>
                                        {item.children.map(child => (
                                            <Link
                                                key={child.path}
                                                to={child.path}
                                                onClick={() => { setHoveredGroup(null); onClickItem?.(); }}
                                                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all text-sm font-bold ${isActive(child.path)
                                                        ? 'bg-[#FFC107] text-black'
                                                        : 'text-gray-600 hover:bg-gray-50 hover:text-[#2e1a47]'
                                                    }`}
                                            >
                                                <child.icon size={16} className="shrink-0" />
                                                <span className="whitespace-nowrap">{child.label}</span>
                                            </Link>
                                        ))}
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>
                    );
                }

                return (
                    <div key={item.id} className="relative">
                        <button
                            onClick={() => toggleGroup(item.id)}
                            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-300 font-bold text-sm ${groupActive
                                    ? 'bg-[#FFC107]/10 text-[#2e1a47] shadow-sm'
                                    : 'text-gray-500 hover:bg-gray-50 hover:text-gray-900'
                                }`}
                        >
                            <item.icon size={20} className={`shrink-0 transition-colors ${groupActive ? 'text-[#FFC107]' : ''}`} />
                            <span className="flex-1 text-left whitespace-nowrap overflow-hidden tracking-tight">{item.label}</span>
                            <ChevronDown
                                size={14}
                                className={`shrink-0 transition-transform duration-300 opacity-60 ${isOpen ? 'rotate-180' : ''}`}
                            />
                        </button>

                        <AnimatePresence>
                            {isOpen && (
                                <motion.div
                                    initial={{ height: 0, opacity: 0 }}
                                    animate={{ height: 'auto', opacity: 1 }}
                                    exit={{ height: 0, opacity: 0 }}
                                    transition={{ duration: 0.3, ease: 'circOut' }}
                                    className="overflow-hidden"
                                >
                                    <div className="ml-6 mt-1 space-y-1 border-l border-gray-100 pl-4">
                                        {item.children.map(child => (
                                            <Link
                                                key={child.path}
                                                to={child.path}
                                                onClick={onClickItem}
                                                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all text-[13px] font-bold ${isActive(child.path)
                                                        ? 'bg-[#FFC107] text-black shadow-md shadow-[#FFC107]/10 translate-x-1'
                                                        : 'text-gray-500 hover:text-[#2e1a47] hover:translate-x-1'
                                                    }`}
                                            >
                                                <child.icon size={15} className="shrink-0" />
                                                <span className="whitespace-nowrap overflow-hidden">{child.label}</span>
                                            </Link>
                                        ))}
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                );
            }

            // ── Item tanpa children ──
            if (isSidebarCollapsed) {
                return (
                    <div
                        key={item.path}
                        className="relative"
                        onMouseEnter={() => setHoveredGroup(item.path)}
                        onMouseLeave={() => setHoveredGroup(null)}
                    >
                        <Link
                            to={item.path}
                            onClick={onClickItem}
                            className={`flex items-center justify-center p-2.5 rounded-xl transition-all duration-300 ${isActive(item.path)
                                    ? 'bg-[#FFC107] text-black shadow-lg shadow-[#FFC107]/20'
                                    : 'text-gray-400 hover:bg-gray-50 hover:text-[#2e1a47]'
                                }`}
                            title={item.label}
                        >
                            <item.icon size={20} className="shrink-0" />
                        </Link>
                        {/* Tooltip label */}
                        <AnimatePresence>
                            {hoveredGroup === item.path && (
                                <motion.div
                                    initial={{ opacity: 0, x: -8 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    exit={{ opacity: 0, x: -8 }}
                                    transition={{ duration: 0.12 }}
                                    className="absolute left-full top-1/2 -translate-y-1/2 ml-2 z-50 bg-gray-900 text-white text-xs font-bold px-3 py-1.5 rounded-lg whitespace-nowrap pointer-events-none"
                                >
                                    {item.label}
                                    <span className="absolute right-full top-1/2 -translate-y-1/2 border-4 border-transparent border-r-gray-900" />
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                );
            }

            return (
                <Link
                    key={item.path}
                    to={item.path}
                    onClick={onClickItem}
                    className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-300 font-bold text-sm ${isActive(item.path)
                            ? 'bg-[#FFC107] text-black shadow-lg shadow-[#FFC107]/10 translate-x-1'
                            : 'text-gray-500 hover:bg-gray-50 hover:text-gray-900'
                        }`}
                >
                    <item.icon size={20} className="shrink-0" />
                    <span className="whitespace-nowrap overflow-hidden tracking-tight">{item.label}</span>
                </Link>
            );
        });
    };


    return (
        <div className="min-h-screen bg-gray-50 flex font-sans text-[#2e1a47] overflow-x-hidden">
            {/* Sidebar Desktop */}
            <aside
                className={`hidden md:flex flex-col bg-white border-r border-gray-200 fixed h-full z-30 transition-all duration-300 ${isSidebarCollapsed ? 'w-20 overflow-visible' : 'w-64 overflow-hidden'}`}
            >
                {/* Header with Sidebar Toggle */}
                <div className={`p-4 border-b border-gray-100 flex items-center h-[64px] ${isSidebarCollapsed ? 'justify-center' : 'justify-between'}`}>
                    {/* Logo & Title (Hidden when collapsed) */}
                    <div className={`flex items-center gap-3 overflow-hidden ${isSidebarCollapsed ? 'hidden' : ''}`}>
                        <img src={logo} alt="Logo" className="w-8 h-8 object-contain shrink-0" />
                        <div>
                            <h2 className="font-black text-sm text-[#2e1a47] leading-tight tracking-tight uppercase">Admin Panel</h2>
                            <p className="text-[9px] text-gray-400 font-bold uppercase tracking-widest mt-0.5">Student Center</p>
                        </div>
                    </div>

                    {/* Toggle Button */}
                    <button
                        onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
                        className={`p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition-colors ${isSidebarCollapsed ? 'bg-gray-50' : ''}`}
                        title={isSidebarCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
                    >
                        {isSidebarCollapsed ? <ChevronRight size={20} /> : <ChevronLeft size={20} />}
                    </button>
                </div>

                <nav className={`flex-1 p-4 space-y-1 scrollbar-hide ${isSidebarCollapsed ? 'overflow-visible' : 'overflow-y-auto'}`}>
                    {renderNavItems(null)}
                </nav>

                <div className="p-3 border-t border-gray-100 flex flex-col gap-1">
                    <OnlineStaff isCollapsed={isSidebarCollapsed} />

                    {!isSidebarCollapsed && (
                        <div className="flex items-center gap-3 px-3 py-3 mb-2 bg-white border border-gray-100 rounded-2xl shadow-[0px_8px_20px_rgba(0,0,0,0.04)] mx-1">
                            <div className="w-9 h-9 rounded-xl bg-[#2e1a47] flex items-center justify-center shrink-0 shadow-lg shadow-[#2e1a47]/10">
                                <span className="font-black text-white text-sm">
                                    {(user?.name || 'A').charAt(0).toUpperCase()}
                                </span>
                            </div>
                            <div className="overflow-hidden min-w-0">
                                <p className="font-black text-xs truncate text-[#2e1a47] tracking-tight" title={user?.name}>{user?.name}</p>
                                <p className="text-[9px] text-[#FFC107] uppercase font-black tracking-widest mt-0.5">
                                    {user?.role?.replace('_', ' ')}
                                </p>
                            </div>
                        </div>
                    )}

                    <button
                        onClick={logout}
                        className={`flex items-center gap-2.5 w-full px-4 py-3 text-gray-400 hover:text-red-500 hover:bg-red-50/50 rounded-xl transition-all text-xs font-black uppercase tracking-widest ${isSidebarCollapsed ? 'justify-center' : ''}`}
                        title="Keluar"
                    >
                        <LogOut size={16} className="shrink-0" />
                        {!isSidebarCollapsed && <span>Keluar Panel</span>}
                    </button>
                </div>
            </aside>

            {/* Mobile Header */}
            <div className="md:hidden fixed top-0 w-full bg-white border-b border-gray-200 z-30 px-4 py-3 flex justify-between items-center">
                <div className="flex items-center gap-2">
                    <img src={logo} alt="Logo" className="w-8 h-8 object-contain" />
                    <span className="font-bold">Admin Panel</span>
                </div>
                <button onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)} className="p-2">
                    {isMobileMenuOpen ? <X /> : <Menu />}
                </button>
            </div>

            {/* Mobile Menu Overlay */}
            <AnimatePresence>
                {isMobileMenuOpen && (
                    <motion.div
                        initial={{ opacity: 0, x: '100%' }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: '100%' }}
                        className="fixed inset-0 bg-white z-40 pt-20 px-6 md:hidden overflow-y-auto"
                    >
                        <nav className="space-y-2">
                            {renderNavItems(() => setIsMobileMenuOpen(false))}
                            <button
                                onClick={logout}
                                className="flex items-center gap-3 w-full px-4 py-4 text-red-600 font-medium border-t border-gray-100 mt-4"
                            >
                                <LogOut size={24} />
                                Keluar Aplikasi
                            </button>
                        </nav>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Main Content */}
            <main className={`flex-1 ${isSidebarCollapsed ? 'md:ml-20' : 'md:ml-64'} p-4 md:p-8 pt-20 md:pt-8 transition-all duration-300 min-w-0 max-w-[100vw]`}>
                <Outlet />
            </main>
        </div>
    );
}
