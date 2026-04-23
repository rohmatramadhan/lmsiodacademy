import React, { useState, useEffect } from 'react';
import { Target, Calendar, Clock, ChevronRight, CheckCircle, Layers, ArrowLeft, AlertCircle } from 'lucide-react';
import { formatDateIndonesian, calculateServiceDeadline } from '../../utils/helpers';
import { subscribeToProjectSchedule } from '../../services/projectScheduleService';

export default function ProjectList({ projects, onSelect, user, activeGroup, onSelectGroup, flatMode = false }) {

    // 1. Group Projects by Competency
    // Asumsi field di firestore: 'kompetensi' (string)
    const groupedProjects = projects.reduce((acc, project) => {
        // Normalisasi keys: jika kosong/null -> 'Lainnya' atau handle sebagai non-group
        const comp = project.kompetensi ? project.kompetensi.trim() : 'Lainnya';
        if (!acc[comp]) acc[comp] = [];
        acc[comp].push(project);
        return acc;
    }, {});

    const competencyKeys = Object.keys(groupedProjects);

    // ATURAN 2: Jika kompetensi tidak terisi (hanya 1 key 'Lainnya' atau 0 keys), 
    // langsung tampilkan list project (Flatten View), SKIP Kompetensi Grid.
    // ATAU jika flatMode=true (dipaksa dari prop)
    const isSingleGroup = competencyKeys.length === 1 && competencyKeys[0] === 'Lainnya';
    const isNoGroup = competencyKeys.length === 0;
    const shouldFlatten = isSingleGroup || isNoGroup || flatMode;

    // Determine what to show
    // Jika shouldFlatten -> Tampilkan semua project (flatten)
    // Jika activeGroup -> Tampilkan project di group itu
    // Else -> Tampilkan Grid Kompetensi

    // Helper Format Tanggal
    const formatTanggal = (dateString) => {
        if (!dateString) return '-';
        return new Date(dateString).toLocaleDateString('id-ID', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            timeZone: 'Asia/Jakarta' // Force WIB timezone
        });
    };

    // --- LOGIC DATA USER & DEADLINE ---
    // 1. Quota (Field: 'Project') - DYNAMIC CALCULATION
    const submittedCount = projects.filter(p => p.myStatus && ['pending', 'reviewed'].includes(p.myStatus.status)).length;
    const maxQuota = user?.Project !== undefined ? parseInt(user.Project) : 0;
    const sisaQuota = Math.max(0, maxQuota - submittedCount);

    // 2. Schedule (Sabtu-Minggu) + Override Admin
    const [scheduleOverride, setScheduleOverride] = useState(false);

    // Subscribe to schedule override status
    useEffect(() => {
        const unsubscribe = subscribeToProjectSchedule((status) => {
            setScheduleOverride(status.overrideEnabled);
        });
        return () => unsubscribe();
    }, []);

    const today = new Date().getDay(); // 0=Sun, 6=Sat
    const isWeekend = [0, 6].includes(today);
    const isScheduleOpen = isWeekend || scheduleOverride;

    const scheduleText = isScheduleOpen ? "Buka" : "Tutup";

    // 3. Deadline Calculation
    const getDeadlineDate = () => {
        if (user?.Tanggal_Sesi_Terakhir) {
            return calculateServiceDeadline(user.Tanggal_Sesi_Terakhir);
        }
        if (user?.Tanggal_Selesai) {
            return calculateServiceDeadline(user.Tanggal_Selesai);
        }
        if (user?.Tanggal_Daftar) {
            return calculateServiceDeadline(user.Tanggal_Daftar);
        }
        return null;
    };
    const deadlineDate = getDeadlineDate();

    // CHECK QUOTA
    // Fix: Ensure this is strict boolean. '0' && false returns 0 (rendered), we want false.
    const hasQuota = Number(user?.Project || 0) > 0;

    return (
        <div className="space-y-6 animate-fade-in text-left">

            {/* A. INFO CARDS (Top Stats) - Hide in Flat Mode (Review Tab) OR No Quota */}
            {!flatMode && hasQuota && (
                <div className="grid grid-cols-3 gap-2 md:gap-4">
                    {/* 1. Kuota */}
                    <div className="bg-white p-2 md:p-5 rounded-xl md:rounded-2xl border border-gray-100 shadow-sm flex flex-col md:flex-row items-center justify-center md:justify-start gap-1 md:gap-4 text-center md:text-left">
                        <div className="w-8 h-8 md:w-12 md:h-12 rounded-lg md:rounded-xl bg-purple-50 flex items-center justify-center text-[#652f8e] shrink-0">
                            <Target className="w-4 h-4 md:w-6 md:h-6" />
                        </div>
                        <div className="min-w-0">
                            <p className="text-[9px] md:text-[10px] text-gray-500 font-bold uppercase tracking-wider mb-0 md:mb-1 leading-tight">SISA KUOTA</p>
                            <p className="text-sm md:text-xl font-bold text-[#2e1a47]">
                                <span className="text-[#652f8e] text-lg md:text-2xl">{sisaQuota}</span>
                                <span className="text-gray-400 text-[10px] md:text-xs ml-1 font-normal">Project</span>
                            </p>
                        </div>
                    </div>

                    {/* 2. Jadwal */}
                    <div className="bg-white p-2 md:p-5 rounded-xl md:rounded-2xl border border-gray-100 shadow-sm flex flex-col md:flex-row items-center justify-center md:justify-start gap-1 md:gap-4 text-center md:text-left">
                        <div className={`w-8 h-8 md:w-12 md:h-12 rounded-lg md:rounded-xl flex items-center justify-center shrink-0 ${isScheduleOpen ? 'bg-green-50 text-green-600' : 'bg-red-50 text-red-500'}`}>
                            <Clock className="w-4 h-4 md:w-6 md:h-6" />
                        </div>
                        <div className="min-w-0">
                            <p className="text-[9px] md:text-[10px] text-gray-500 font-bold uppercase tracking-wider mb-0 md:mb-1 leading-tight">JADWAL SUBMIT PROJECT</p>
                            <p className={`text-xs md:text-base font-bold truncate ${isScheduleOpen ? 'text-green-600' : 'text-red-500'}`}>
                                {scheduleText}
                            </p>
                            {!isScheduleOpen && (
                                <p className="hidden md:block text-[10px] text-gray-400 mt-1">Hanya Sabtu dan Minggu</p>
                            )}
                            {isScheduleOpen && scheduleOverride && !isWeekend && (
                                <p className="hidden md:block text-[10px] text-green-500 mt-1">Dibuka oleh Admin</p>
                            )}
                        </div>
                    </div>

                    {/* 3. Deadline */}
                    <div className="bg-white p-2 md:p-5 rounded-xl md:rounded-2xl border border-gray-100 shadow-sm flex flex-col md:flex-row items-center justify-center md:justify-start gap-1 md:gap-4 text-center md:text-left">
                        <div className="w-8 h-8 md:w-12 md:h-12 rounded-lg md:rounded-xl bg-orange-50 flex items-center justify-center text-orange-400 shrink-0">
                            <Calendar className="w-4 h-4 md:w-6 md:h-6" />
                        </div>
                        <div className="min-w-0">
                            <p className="text-[9px] md:text-[10px] text-gray-500 font-bold uppercase tracking-wider mb-0 md:mb-1 leading-tight">MASA AKTIF LAYANAN</p>
                            <p className="text-xs md:text-sm font-bold text-[#2e1a47] truncate">
                                {deadlineDate ? formatTanggal(deadlineDate.toISOString()) : '-'}
                            </p>
                        </div>
                    </div>
                </div>
            )}

            {/* B. MAIN CONTENT */}
            {activeGroup || shouldFlatten ? (
                // VIEW 2: LIST PROJECT inside Competency OR Flatten View
                <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm transition-all">

                    {/* Header: Hanya muncul jika dalam Mode Grouping Active (bukan auto-flatten) */}
                    {!shouldFlatten && activeGroup && (
                        <div className="flex items-center gap-3 mb-6 animate-fade-in-up">
                            <button
                                onClick={() => onSelectGroup(null)} // Back to Grid
                                className="p-2 hover:bg-gray-100 rounded-full transition-colors text-gray-500"
                            >
                                <ArrowLeft size={20} />
                            </button>
                            <div>
                                <h2 className="font-bold text-xl text-[#2e1a47]">{activeGroup}</h2>
                                <p className="text-sm text-gray-500">Daftar project dalam kompetensi ini.</p>
                            </div>
                        </div>
                    )}

                    {/* Title jika Flatten Mode - REMOVED as per user request */}
                    {/* {shouldFlatten && (
                        <div className="mb-6">
                            <h2 className="font-bold text-xl text-[#2e1a47] flex items-center gap-2">
                                <Layers size={20} className="text-[#652f8e]" />
                                Daftar Tugas
                            </h2>
                        </div>
                    )} */}

                    <div className="space-y-3">
                        {/* 
                            LOGIC RENDER LIST:
                            1. Jika shouldFlatten -> Render SEMUA projects 
                            2. Jika activeGroup -> Render projects di group itu
                         */}
                        {(shouldFlatten ? projects : groupedProjects[activeGroup] || []).map((item, idx) => (
                            <ProjectItem key={item.id} item={item} idx={idx} onSelect={onSelect} />
                        ))}

                        {/* Empty State */}
                        {(!shouldFlatten && activeGroup && !groupedProjects[activeGroup]) && (
                            <div className="text-center py-10 text-gray-400">Tidak ada project di kategori ini.</div>
                        )}
                        {projects.length === 0 && (
                            <div className="text-center py-10 text-gray-400">Belum ada project tersedia.</div>
                        )}
                    </div>
                </div>
            ) : (
                // VIEW 1: COMPETENCY GRID (Only shown if NOT flattening)
                <div className="bg-white rounded-3xl p-6 md:p-8 border border-gray-100 shadow-sm min-h-[300px]">
                    <div className="mb-6">
                        <h2 className="font-bold text-xl text-[#2e1a47]">Kompetensi Keahlian</h2>
                        <p className="text-gray-500">Pilih kompetensi untuk melihat daftar project.</p>
                    </div>

                    {competencyKeys.length > 0 ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                            {competencyKeys.map((compName) => (
                                <button
                                    key={compName}
                                    onClick={() => onSelectGroup(compName)}
                                    className="group text-left bg-white p-5 rounded-2xl border border-gray-200 hover:border-[#652f8e] hover:shadow-md transition-all flex flex-col justify-between h-40"
                                >
                                    <div className="w-10 h-10 rounded-lg bg-purple-50 text-[#652f8e] flex items-center justify-center mb-3 group-hover:bg-[#652f8e] group-hover:text-white transition-colors">
                                        <Layers size={20} />
                                    </div>
                                    <div>
                                        <h3 className="font-bold text-[#2e1a47] line-clamp-2 leading-tight group-hover:text-[#652f8e] transition-colors">
                                            {compName}
                                        </h3>
                                    </div>
                                    <div className="flex items-center justify-between mt-4">
                                        <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
                                            {groupedProjects[compName].length} PROJECT
                                        </span>
                                        <ChevronRight size={16} className="text-gray-300 group-hover:translate-x-1 transition-transform group-hover:text-[#652f8e]" />
                                    </div>
                                </button>
                            ))}
                        </div>
                    ) : (
                        <div className="text-center py-12">
                            <p className="text-gray-400 font-medium">Belum ada data kompetensi.</p>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

// Sub-component for individual project item (reused for cleanliness)
function ProjectItem({ item, idx, onSelect }) {
    const status = item.myStatus?.status || 'not_submitted';
    const levelColors = {
        'Mudah': 'bg-green-100 text-green-700 border-green-200',
        'Sedang': 'bg-yellow-100 text-yellow-700 border-yellow-200',
        'Sulit': 'bg-red-100 text-red-700 border-red-200'
    };
    const levelClass = levelColors[item.level] || 'bg-gray-100 text-gray-600';

    return (
        <div
            onClick={() => onSelect(item.id)}
            className="group bg-white p-4 rounded-2xl border border-gray-100 hover:border-[#652f8e] hover:shadow-lg transition-all cursor-pointer flex items-center gap-4 relative overflow-hidden"
        >
            <div className="w-10 h-10 shrink-0 rounded-full bg-gray-50 text-gray-400 font-bold flex items-center justify-center group-hover:bg-[#652f8e] group-hover:text-white transition-colors">
                {idx + 1}
            </div>
            <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                    <h3 className="font-bold text-[#2e1a47] truncate text-lg group-hover:text-[#652f8e] transition-colors">
                        {item.judul || item.title}
                    </h3>
                    {item.level && (
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${levelClass}`}>
                            {item.level}
                        </span>
                    )}
                </div>
                <div className="flex items-center gap-2 text-sm">
                    {status === 'not_submitted' && <span className="text-gray-400 flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-gray-300"></div> Belum dikerjakan</span>}
                    {status === 'pending' && <span className="text-yellow-600 font-medium flex items-center gap-1 bg-yellow-50 px-2 py-0.5 rounded-md"><Clock size={14} /> Menunggu Review</span>}
                    {status === 'reviewed' && <span className="text-green-600 font-bold flex items-center gap-1 bg-green-50 px-2 py-0.5 rounded-md"><CheckCircle size={14} /> Selesai Direview</span>}
                </div>
            </div>
            <div className="w-10 h-10 rounded-full flex items-center justify-center text-gray-300 group-hover:translate-x-1 transition-transform">
                <ChevronRight size={24} />
            </div>
        </div>
    );
}
