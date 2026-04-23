import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { projectService } from '../../services/projectService';
import { Loader2, AlertCircle } from 'lucide-react';
import ProjectList from './ProjectList';
import ProjectDetail from './ProjectDetail';
import MentorProjectView from './MentorProjectView';

export default function ProjectPaidView() {
    const { user, loading: authLoading } = useAuth();
    const [searchParams, setSearchParams] = useSearchParams();

    // STATE: View Control (Refactored to URL)
    const activeProjectId = searchParams.get('projectId');

    // STATE: Tab dari URL (default 'dashboard')
    const activeTab = searchParams.get('tab') || 'dashboard';

    // STATE: Grouping dari URL
    const groupId = searchParams.get('group');

    // STATE: Data
    const [projects, setProjects] = useState([]);
    const [dataLoading, setDataLoading] = useState(true); // Renamed to dataLoading
    const [error, setError] = useState('');

    // Load Data Logic
    useEffect(() => {
        // 1. Jika Auth masih loading, tunggu
        if (authLoading) return;

        // 2. Jika sudah selesai auth tapi user tidak ada (harusnya diredirect oleh router, tapi jaga-jaga)
        if (!user) {
            setDataLoading(false);
            return;
        }

        // 3. Jika user MENTOR -> Tidak perlu load projects student
        if (user.role?.toLowerCase() === 'mentor') {
            setDataLoading(false);
            return;
        }

        // 4. Load Project Student
        loadProjects();

    }, [user, authLoading]);

    // CHECK QUOTA (New Feature)
    // Hide 'Review' tab if user has no project quota (0)
    // NOTE: This file assumes only PAID (Quota > 0) users access it, but double check doesn't hurt.
    const hasProjectQuota = Number(user?.Project || 0) > 0;

    // REDIRECT PROTECTION
    useEffect(() => {
        if (!authLoading && activeTab === 'review' && !hasProjectQuota) {
            // Jika user maksa akses tab review lewat URL tapi ga punya kuota -> Tendang ke dashboard
            handleTabChange('dashboard');
        }
    }, [activeTab, hasProjectQuota, authLoading]);

    const loadProjects = async () => {
        setDataLoading(true);
        try {
            const data = await projectService.getProjects(user);
            setProjects(data);
        } catch (err) {
            console.error(err);
            setError("Gagal memuat project. Coba refresh ya.");
        } finally {
            setDataLoading(false);
        }
    };

    // 2. Filter & Sort Projects untuk Tab "Hasil Review" (History)
    const historyProjects = (projects || []).filter(p =>
        p.myStatus?.status === 'reviewed' || p.myStatus?.status === 'pending'
    );

    // SORTING: 
    // 1. Prioritas Status: Reviewed paling atas, lalu Pending.
    // 2. Prioritas Waktu: Terbaru paling atas (ReviewedAt atau SubmittedAt).
    historyProjects.sort((a, b) => {
        const statA = a.myStatus?.status;
        const statB = b.myStatus?.status;

        // 1. Grouping: Reviewed First
        if (statA === 'reviewed' && statB !== 'reviewed') return -1;
        if (statA !== 'reviewed' && statB === 'reviewed') return 1;

        // 2. Date Sorting (Desc)
        const getDate = (item, status) => {
            // Jika reviewed -> pakai reviewedAt, Jika pending -> pakai submittedAt
            const targetDate = status === 'reviewed' ? item.myStatus?.reviewedAt : item.myStatus?.submittedAt;
            return targetDate?.seconds || 0;
        };

        const dateA = getDate(a, statA);
        const dateB = getDate(b, statB);

        return dateB - dateA;
    });

    // --- NAVIGATION HANDLERS ---

    const handleOpenDetail = (projectId) => {
        const newParams = new URLSearchParams(searchParams);
        newParams.set('projectId', projectId);
        setSearchParams(newParams);
        window.scrollTo(0, 0);
    };

    const handleBackToList = () => {
        const newParams = new URLSearchParams(searchParams);
        newParams.delete('projectId');
        setSearchParams(newParams);
        loadProjects();
    };

    const handleTabChange = (tabName) => {
        const newParams = new URLSearchParams(searchParams);
        newParams.set('tab', tabName);
        newParams.delete('projectId'); // Ensure detail is closed when switching tabs
        newParams.delete('group'); // Reset group when switching main tabs? Optional, but safer.
        setSearchParams(newParams);
    };

    const handleSelectGroup = (groupName) => {
        const newParams = new URLSearchParams(searchParams);
        if (groupName) {
            newParams.set('group', groupName);
        } else {
            newParams.delete('group');
        }
        setSearchParams(newParams);
    };

    if (user?.role?.toLowerCase() === 'mentor') {
        return <MentorProjectView user={user} />;
    }

    if (dataLoading || authLoading) {
        return (
            <div className="flex flex-col items-center justify-center h-64 text-gray-400">
                <Loader2 className="w-10 h-10 animate-spin mb-3 text-[#652f8e]" />
                <p>Sedang mengambil data project...</p>
            </div>
        );
    }

    if (error) {
        return (
            <div className="p-8 text-center bg-red-50 rounded-2xl m-4 text-red-600">
                <AlertCircle className="w-12 h-12 mx-auto mb-2" />
                <p>{error}</p>
            </div>
        );
    }

    if (activeProjectId) {
        return (
            <div className="max-w-5xl mx-auto p-4 md:p-6 pb-24">
                <ProjectDetail
                    projectId={activeProjectId}
                    onBack={handleBackToList}
                    user={user}
                />
            </div>
        );
    }

    return (
        <div className="max-w-5xl mx-auto p-4 md:p-6 pb-24">

            {/* TABS NAVIGATION - CONDITIONAL RENDERING */}
            {hasProjectQuota && (
                <div className="sticky top-[72px] z-30 bg-[#fdfaff] pt-2 pb-2 mb-4 -mx-4 px-4 md:-mx-6 md:px-6 transition-all">
                    <div className="flex bg-white p-1 rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 border border-gray-100">
                        <button
                            onClick={() => handleTabChange('dashboard')}
                            className={`flex-1 py-3 px-4 rounded-2xl font-bold text-sm transition-all flex items-center justify-center gap-2
                                ${activeTab === 'dashboard'
                                    ? 'bg-[#ffc107] text-[#2e1a47] shadow-sm'
                                    : 'text-gray-500 hover:bg-gray-50'}`}
                        >
                            <div className="flex flex-wrap w-4 h-4 gap-[2px] opacity-60">
                                <div className="w-[7px] h-[7px] bg-current rounded-[1px]"></div>
                                <div className="w-[7px] h-[7px] bg-current rounded-[1px]"></div>
                                <div className="w-[7px] h-[7px] bg-current rounded-[1px]"></div>
                                <div className="w-[7px] h-[7px] bg-current rounded-[1px]"></div>
                            </div>
                            Daftar Project
                        </button>
                        <button
                            onClick={() => handleTabChange('review')}
                            className={`flex-1 py-3 px-4 rounded-2xl font-bold text-sm transition-all flex items-center justify-center gap-2 relative
                                ${activeTab === 'review'
                                    ? 'bg-[#ffc107] text-[#2e1a47] shadow-sm'
                                    : 'text-gray-500 hover:bg-gray-50'}`}
                        >
                            <div className="w-4 h-4 rounded-[2px] border-2 border-current flex flex-col justify-center items-center gap-[2px] opacity-60">
                                <div className="w-2 h-[2px] bg-current"></div>
                                <div className="w-2 h-[2px] bg-current"></div>
                            </div>
                            Hasil Review
                        </button>
                    </div>
                </div>
            )}

            {/* CONTENT AREA */}
            <div className="animate-fade-in">
                {activeTab === 'dashboard' ? (
                    <ProjectList
                        projects={projects}
                        onSelect={handleOpenDetail}
                        activeGroup={groupId}
                        onSelectGroup={handleSelectGroup}
                        user={user}
                    />
                ) : (
                    <div className="bg-white rounded-3xl border border-gray-100 text-center min-h-[400px]">
                        {historyProjects.length > 0 ? (
                            <div className="w-full text-left">
                                <ProjectList
                                    projects={historyProjects}
                                    onSelect={handleOpenDetail}
                                    user={user}
                                    flatMode={true}
                                />
                            </div>
                        ) : (
                            <div className="flex flex-col items-center justify-center py-20">
                                <div className="w-20 h-20 bg-gray-50 rounded-full flex items-center justify-center mb-6 text-gray-300">
                                    <AlertCircle size={40} />
                                </div>
                                <h3 className="font-bold text-xl text-[#2e1a47] mb-2">Belum Ada Riwayat</h3>
                                <p className="text-gray-500 max-w-sm mx-auto leading-relaxed">
                                    Kamu belum mengirimkan project apapun. <br />
                                    Kerjakan project di tab <strong>Daftar Project</strong> lalu submit ya!
                                </p>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}
