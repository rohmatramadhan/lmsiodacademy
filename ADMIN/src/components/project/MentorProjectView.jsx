import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { projectService } from '../../services/projectService';
import { Loader2, Inbox, Calendar, User, ChevronRight, CheckCircle2 } from 'lucide-react';
import { formatDateIndonesian, formatFirestoreTimestamp } from '../../utils/helpers';
import ReviewForm from './ReviewForm';

export default function MentorProjectView({ user }) {
    const [searchParams, setSearchParams] = useSearchParams();

    const [allSubmissions, setAllSubmissions] = useState([]);
    const [loading, setLoading] = useState(true);

    // NAVIGATION STATE (FROM URL)
    // 1. selectedClass -> param 'classId'
    // 2. activeTab -> param 'status' (pending | reviewed)
    const selectedClass = searchParams.get('classId');
    const activeTab = searchParams.get('status') || 'pending';

    const [selectedSubmission, setSelectedSubmission] = useState(null); // Untuk Modal Review
    const [refreshTrigger, setRefreshTrigger] = useState(0);

    const [showToast, setShowToast] = useState(false);

    // Load Data
    useEffect(() => {
        loadData();
    }, [refreshTrigger]);

    // Toast Timer
    useEffect(() => {
        if (showToast) {
            const timer = setTimeout(() => setShowToast(false), 3000);
            return () => clearTimeout(timer);
        }
    }, [showToast]);

    const loadData = async () => {
        setLoading(true);
        try {
            // Fetch ALL (Pending + Reviewed)
            const data = await projectService.getAllMentorSubmissions(user);
            setAllSubmissions(data);
        } catch (error) {
            console.error("Gagal load submission mentor:", error);
        } finally {
            setLoading(false);
        }
    };

    const handleReviewSuccess = () => {
        setSelectedSubmission(null);
        setRefreshTrigger(prev => prev + 1);
        // Replace alert with Toast
        setShowToast(true);
    };

    // Navigation Handlers (Update URL)
    const handleSelectClass = (classId) => {
        setSearchParams({ classId: classId, status: 'pending' });
    };

    const handleTabChange = (status) => {
        if (selectedClass) {
            setSearchParams({ classId: selectedClass, status: status });
        }
    };

    const handleBackToDashboard = () => {
        setSearchParams({}); // Clear params to go back
    };

    // --- GROUPING LOGIC ---
    // Group by Class Code, but keep the readable Title
    const classGroups = allSubmissions.reduce((acc, curr) => {
        const kelas = curr.kodeKelas || 'Unassigned';
        // Ambil classTitle dari submission (jika ada), kalau tidak pakai kodeKelas
        const title = curr.classTitle || kelas;

        if (!acc[kelas]) acc[kelas] = { id: kelas, title: title, pending: 0, reviewed: 0, items: [] };

        acc[kelas].items.push(curr);
        if (curr.status === 'pending') acc[kelas].pending += 1;
        else acc[kelas].reviewed += 1;

        // Update title if found in later items (for legacy data fix)
        if (curr.classTitle && acc[kelas].title === kelas) {
            acc[kelas].title = curr.classTitle;
        }

        return acc;
    }, {});

    const groupsArray = Object.values(classGroups).sort((a, b) => b.pending - a.pending); // Kelas dengan pending terbanyak diatas

    // --- FILTER LOGIC (Inside Selected Class) ---
    const currentGroup = selectedClass ? classGroups[selectedClass] : null;
    const filteredItems = currentGroup ? currentGroup.items.filter(item =>
        activeTab === 'pending' ? item.status === 'pending' : item.status === 'reviewed'
    ) : [];

    // SORTING:
    // 1. Pending: Urut paling lama (Oldest First / FIFO) biar yang duluan submit dikerjakan duluan.
    // 2. Reviewed: Urut paling baru (Newest First) biar kelihatan history terakhir.
    filteredItems.sort((a, b) => {
        const getDate = (item) => {
            // Prioritize reviewedAt for reviewed tab, submittedAt for pending tab
            if (activeTab === 'reviewed') {
                return item.reviewedAt?.seconds || 0;
            } else {
                return item.submittedAt?.seconds || 0;
            }
        };

        const dateA = getDate(a);
        const dateB = getDate(b);

        if (activeTab === 'pending') {
            return dateA - dateB; // ASC (Oldest First)
        } else {
            return dateB - dateA; // DESC (Newest First)
        }
    });


    if (loading) {
        return (
            <div className="flex flex-col items-center justify-center py-20 text-gray-400">
                <Loader2 className="w-10 h-10 animate-spin mb-3 text-[#652f8e]" />
                <p>Mengambil data antrian review...</p>
            </div>
        );
    }

    return (
        <div className="max-w-5xl mx-auto space-y-8 animate-fade-in relative text-left mt-8 pb-20 px-3">

            {/* HEADER */}
            <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 flex flex-col md:flex-row items-center justify-between gap-4">
                <div className="text-center md:text-left">
                    <h1 className="text-2xl font-bold text-[#2e1a47]">Dashboard Mentor</h1>
                    <p className="text-gray-500">
                        Halo, <span className="font-bold text-[#652f8e]">{user.name}</span>!
                    </p>
                </div>

                <div className="flex flex-col items-center md:items-end gap-3 w-full md:w-auto">
                    {/* PROJECT STATS CARD */}
                    <div className="flex items-center gap-4 bg-purple-50 px-5 py-3 rounded-2xl border border-purple-100 w-full md:w-auto justify-center">
                        <div className="bg-[#652f8e] w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-lg shadow-purple-200 shrink-0">
                            <Inbox size={24} />
                        </div>

                        <div className="flex gap-4">
                            <div>
                                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-0.5">PENDING</p>
                                <p className="text-xl font-black text-[#2e1a47]">
                                    {allSubmissions.filter(s => s.status === 'pending').length}
                                </p>
                            </div>
                            <div className="w-px bg-purple-200 self-stretch"></div>
                            <div>
                                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-0.5">SELESAI</p>
                                <p className="text-xl font-black text-green-600">
                                    {allSubmissions.filter(s => s.status === 'reviewed').length}
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* Breadcrumb / Back Button (Only if Class Selected) */}
                    {selectedClass && (
                        <button
                            onClick={handleBackToDashboard}
                            className="bg-gray-100 px-4 py-2 rounded-2xl text-sm font-bold text-gray-600 hover:bg-gray-200 transition flex items-center gap-2 w-full md:w-auto justify-center"
                        >
                            <ChevronRight className="rotate-180" size={16} /> Kembali ke Daftar Kelas
                        </button>
                    )}
                </div>
            </div>

            {/* VIEW 1: CLASS FOLDERS (Dashboard) */}
            {!selectedClass && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {groupsArray.length === 0 ? (
                        <div className="col-span-full text-center py-10 text-gray-400">Belum ada project masuk sama sekali.</div>
                    ) : (
                        groupsArray.map((group) => (
                            <div
                                key={group.id}
                                onClick={() => handleSelectClass(group.id)}
                                className="bg-white p-6 rounded-2xl border border-gray-100 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 hover:shadow-md hover:border-purple-200 cursor-pointer transition-all group relative overflow-hidden"
                            >
                                <div className="flex items-center justify-between mb-4">
                                    <div className="w-12 h-12 bg-purple-50 rounded-2xl flex items-center justify-center text-[#652f8e]">
                                        <Inbox size={24} />
                                    </div>
                                    {group.pending > 0 && (
                                        <span className="bg-red-500 text-white text-xs font-bold px-2 py-1 rounded-full animate-pulse">
                                            {group.pending} Perlu Review
                                        </span>
                                    )}
                                </div>
                                <h3 className="text-lg font-bold text-[#2e1a47] mb-1">{group.title}</h3>
                                <p className="text-sm text-gray-500">{group.items.length} Total Project</p>

                                <div className="mt-4 pt-4 border-t border-gray-50 flex items-center gap-4 text-xs font-medium text-gray-400">
                                    <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-400"></span> {group.pending} Pending</span>
                                    <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-400"></span> {group.reviewed} Selesai</span>
                                </div>
                            </div>
                        ))
                    )}
                </div>
            )}

            {/* VIEW 2: CLASS DETAIL (List Items) */}
            {selectedClass && (
                <div className="bg-white rounded-3xl border border-gray-100 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 overflow-hidden">
                    {/* Class Header & Tabs */}
                    <div className="p-6 border-b border-gray-100">
                        <h2 className="text-xl font-bold text-[#2e1a47] mb-4 flex items-center gap-2">
                            {/* Show Human Readable Title */}
                            <span className="text-gray-400 font-normal">Kelas:</span> {currentGroup?.title || selectedClass}
                        </h2>

                        <div className="flex gap-2">
                            <button
                                onClick={() => handleTabChange('pending')}
                                className={`px-4 py-2 rounded-lg text-sm font-bold transition-all flex items-center gap-2
                                    ${activeTab === 'pending' ? 'bg-[#ffc107] text-[#2e1a47]' : 'bg-gray-50 text-gray-400 hover:bg-gray-100'}`}
                            >
                                Perlu Review
                                {classGroups[selectedClass].pending > 0 && (
                                    <span className="bg-[#2e1a47] text-white text-[10px] px-1.5 py-0.5 rounded-full">{classGroups[selectedClass].pending}</span>
                                )}
                            </button>
                            <button
                                onClick={() => handleTabChange('reviewed')}
                                className={`px-4 py-2 rounded-lg text-sm font-bold transition-all flex items-center gap-2
                                    ${activeTab === 'reviewed' ? 'bg-green-100 text-green-700' : 'bg-gray-50 text-gray-400 hover:bg-gray-100'}`}
                            >
                                Riwayat Selesai
                                <span className="bg-gray-200 text-gray-600 text-[10px] px-1.5 py-0.5 rounded-full">{classGroups[selectedClass].reviewed}</span>
                            </button>
                        </div>
                    </div>

                    {/* Items List */}
                    <div className="divide-y divide-gray-50 pb-6">
                        {filteredItems.length === 0 ? (
                            <div className="p-10 text-center text-gray-400">
                                {activeTab === 'pending' ? "Hore! Semua project di kelas ini sudah direview." : "Belum ada riwayat review."}
                            </div>
                        ) : (
                            filteredItems.map((item) => (
                                <div
                                    key={item.id}
                                    onClick={() => setSelectedSubmission(item)}
                                    className="p-4 hover:bg-purple-100 transition cursor-pointer flex flex-col md:flex-row items-start md:items-center justify-between gap-2 border-b border-gray-50 last:border-0 group"
                                >
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 mb-1">
                                            <h3 className="font-bold text-[#2e1a47] text-sm md:text-lg group-hover:text-[#652f8e] transition-colors">{item.projectTitle}</h3>
                                            {item.status === 'reviewed' && (
                                                <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-md font-bold border border-green-200">
                                                    Score: {item.score ?? '-'}
                                                </span>
                                            )}
                                            {item.status === 'pending' && (
                                                <span className="text-[10px] bg-yellow-100 text-yellow-700 px-2 py-0.5 rounded-full font-bold">
                                                    Pending
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-sm text-gray-500 flex flex-wrap items-center gap-2 mt-1">
                                            <span><span className="font-medium text-gray-700">{item.namaSiswa}</span> <span className="text-gray-300 mx-1">â€¢</span> {item.submittedAt ? formatFirestoreTimestamp(item.submittedAt) : '-'}</span>

                                            {item.status === 'reviewed' && item.reviewedBy && (
                                                <span className="flex items-center gap-1 bg-purple-50 text-[#652f8e] border border-purple-100 px-2 py-0.5 rounded-md text-xs font-bold">
                                                    <User size={10} /> Oleh: {item.reviewedBy}
                                                </span>
                                            )}
                                        </p>
                                    </div>
                                </div>
                            ))
                        )}
                    </div>
                </div>
            )}

            {/* MODAL REVIEW */}
            {selectedSubmission && (
                <ReviewForm
                    submission={selectedSubmission}
                    user={user}
                    onClose={() => setSelectedSubmission(null)}
                    onReviewSuccess={handleReviewSuccess}
                />
            )}

            {/* TOAST NOTIFICATION */}
            {showToast && (
                <div className="fixed top-6 left-1/2 transform -translate-x-1/2 z-[60] animate-bounce-in">
                    <div className="bg-white rounded-full shadow-2xl px-6 py-3 border border-green-100 flex items-center gap-3">
                        <div className="bg-green-100 p-1 rounded-full text-green-600">
                            <CheckCircle2 size={20} />
                        </div>
                        <span className="font-bold text-gray-700 text-sm">Review berhasil dikirim!</span>
                    </div>
                </div>
            )}
        </div>
    );
}
