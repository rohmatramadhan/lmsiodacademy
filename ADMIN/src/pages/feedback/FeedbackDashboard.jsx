import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { collection, getDocs, query, orderBy } from 'firebase/firestore';
import { feedbackDb } from '../../lib/feedbackFirebase';
import { MessageSquare, Star, UserCheck, TrendingUp, BarChart2, AlertCircle, Search, ChevronLeft, ChevronRight } from 'lucide-react';

// ─── Score helpers ─────────────────────────────────────────────
const CM_SCORE_MAP = { A: 4, B: 3, C: 2, D: 1 };
const avgCMScore = (docs) => {
    if (!docs.length) return 0;
    let total = 0, count = 0;
    docs.forEach(d => {
        const s = (CM_SCORE_MAP[d.cm_informasi] || 0) + (CM_SCORE_MAP[d.cm_live] || 0) + (CM_SCORE_MAP[d.cm_responsivitas] || 0);
        if (s > 0) { total += s / 3; count++; }
    });
    return count ? +(total / count).toFixed(2) : 0;
};
const avgMentorScore = (docs) => {
    if (!docs.length) return 0;
    let total = 0, count = 0;
    docs.forEach(d => {
        const vals = [d.mentor_q1, d.mentor_q2, d.mentor_q3, d.mentor_q4].filter(v => v > 0);
        if (vals.length) { total += vals.reduce((a, b) => a + b, 0) / vals.length; count++; }
    });
    return count ? +(total / count).toFixed(2) : 0;
};
const avgMateriScore = (docs) => {
    if (!docs.length) return 0;
    const vals = docs.map(d => d.materi_rating).filter(v => v > 0);
    return vals.length ? +(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2) : 0;
};
const toPercent = (score, max) => score > 0 ? Math.round(((score - 1) / (max - 1)) * 100) : 0;

function StatCard({ icon: Icon, label, value, sub, color, loading }) {
    const bgMap = {
        'bg-violet-600': 'bg-violet-50 text-violet-600 border-violet-100',
        'bg-blue-600': 'bg-blue-50 text-blue-600 border-blue-100',
        'bg-amber-500': 'bg-amber-50 text-amber-600 border-amber-100',
        'bg-emerald-600': 'bg-emerald-50 text-emerald-600 border-emerald-100',
    };
    const cName = bgMap[color] || 'bg-gray-50 text-gray-600';

    return (
        <div className="bg-white rounded-2xl p-6 border border-gray-100 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] hover:shadow-[0px_16px_48px_rgba(0,0,0,0.08)] transition-all flex flex-col justify-center relative overflow-hidden">
            <div className={`w-10 h-10 rounded-full flex items-center justify-center mb-4 border ${cName}`}>
                <Icon size={20} />
            </div>
            <p className="text-3xl font-black text-gray-900 tracking-tight">{loading ? '—' : value}</p>
            <p className="text-sm font-medium text-gray-500 mt-1">{label}</p>
            {sub && <p className="text-xs text-gray-400 mt-1 font-medium">{sub}</p>}
        </div>
    );
}

// ─── Main Component ─────────────────────────────────────────────
export default function FeedbackDashboard() {
    const navigate = useNavigate();
    const [materiDocs, setMateriDocs] = useState([]);
    const [cmDocs, setCmDocs] = useState([]);
    const [mentorDocs, setMentorDocs] = useState([]);
    const [loading, setLoading] = useState(true);
    const [page, setPage] = useState(0);
    const [search, setSearch] = useState('');
    const [programFilter, setProgramFilter] = useState('Semua');

    const PROGRAM_LABEL = { USERS_BOOTCAMP: 'BOOTCAMP', BOOTCAMP: 'BOOTCAMP', USERS_WPB: 'WPB', WPB: 'WPB', USERS_VL: 'VIDEO LEARNING' };

    useEffect(() => {
        const fetchAll = async () => {
            try {
                const [ms, cs, mns] = await Promise.all([
                    getDocs(query(collection(feedbackDb, 'feedback_materi'), orderBy('Timestamp', 'desc'))),
                    getDocs(query(collection(feedbackDb, 'feedback_cm'), orderBy('Timestamp', 'desc'))),
                    getDocs(query(collection(feedbackDb, 'feedback_mentor'), orderBy('Timestamp', 'desc'))),
                ]);
                setMateriDocs(ms.docs.map(d => ({ id: d.id, ...d.data() })));
                setCmDocs(cs.docs.map(d => ({ id: d.id, ...d.data() })));
                setMentorDocs(mns.docs.map(d => ({ id: d.id, ...d.data() })));
            } catch (e) {
                // Collections belum ada — ini normal sebelum data diimport
            } finally {
                setLoading(false);
            }
        };
        fetchAll();
    }, []);

    const cmScore = avgCMScore(cmDocs);
    const mentorScore = avgMentorScore(mentorDocs);
    const materiScore = avgMateriScore(materiDocs);
    const totalFeedback = materiDocs.length + cmDocs.length + mentorDocs.length;

    // Filter & Pagination
    const filteredMateri = useMemo(() => {
        return materiDocs.filter(d => {
            const matchSearch = !search.trim() || (d.Kode_Kelas || '').toLowerCase().includes(search.toLowerCase());
            const progRaw = String(d.Program || 'Lainnya').toUpperCase();
            const prog = PROGRAM_LABEL[progRaw] || progRaw;
            const matchProg = programFilter === 'Semua' || prog === programFilter;
            return matchSearch && matchProg;
        });
    }, [materiDocs, search, programFilter]);

    const uniquePrograms = useMemo(() => {
        const progs = new Set(materiDocs.map(d => {
            const progRaw = String(d.Program || 'Lainnya').toUpperCase();
            return PROGRAM_LABEL[progRaw] || progRaw;
        }));
        progs.delete('BOOTCAMP');
        progs.delete('WPB');
        return ['Semua', 'WPB', 'BOOTCAMP', ...Array.from(progs).sort()];
    }, [materiDocs]);

    const itemsPerPage = 20;
    const totalPages = Math.max(1, Math.ceil(filteredMateri.length / itemsPerPage));
    const recentFeedback = filteredMateri.slice(page * itemsPerPage, (page + 1) * itemsPerPage);

    const isEmpty = !loading && totalFeedback === 0;

    return (
        <div className="space-y-6">
            {/* Header Minimalist */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-2">
                <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-full bg-violet-50 border border-violet-100 text-violet-600 flex items-center justify-center shrink-0">
                        <BarChart2 size={24} />
                    </div>
                    <div>
                        <h1 className="text-2xl font-black text-gray-900 tracking-tight">Dashboard Feedback</h1>
                        <p className="text-gray-500 text-sm mt-0.5">Ringkasan inti performa dari umpan balik siswa.</p>
                    </div>
                </div>
                {isEmpty && (
                    <div className="bg-red-50 border border-red-100 rounded-xl px-4 py-2.5 flex items-center gap-3 text-sm text-red-700">
                        <AlertCircle size={18} />
                        <span><strong>Data kosong.</strong> Gunakan menu Tambah Staff untuk import.</span>
                    </div>
                )}
            </div>

            {/* Stat Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
                <StatCard icon={MessageSquare} label="Total Feedback" value={totalFeedback.toLocaleString('id-ID')} sub="Terkumpul dari semua form" color="bg-violet-600" loading={loading} />
                <StatCard icon={UserCheck} label="Avg Skor CM" value={cmScore > 0 ? `${toPercent(cmScore, 4)}%` : '—'} sub={`Skor Rata-rata ${cmScore}/4.0`} color="bg-blue-600" loading={loading} />
                <StatCard icon={Star} label="Avg Skor Mentor" value={mentorScore > 0 ? `${toPercent(mentorScore, 4)}%` : '—'} sub={`Skor Rata-rata ${mentorScore}/4.0`} color="bg-amber-500" loading={loading} />
                <StatCard icon={TrendingUp} label="Avg Rating Materi" value={materiScore > 0 ? `${materiScore}/5` : '—'} sub="Bintang kepuasan siswa" color="bg-emerald-600" loading={loading} />
            </div>

            {/* Feedback Materi (List Paling Baru) */}
            <div className="bg-white rounded-2xl p-6 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 flex flex-col min-h-[500px]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-5 gap-4">
                    <h2 className="font-bold text-gray-800 flex items-center gap-2 text-lg">
                        <MessageSquare size={20} className="text-violet-600" />
                        Feedback Materi
                    </h2>
                    <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
                        <div className="relative w-full sm:w-56">
                            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                            <input
                                value={search}
                                onChange={(e) => {
                                    setSearch(e.target.value);
                                    setPage(0); // reset halaman saat mencari
                                }}
                                placeholder="Cari Kode Kelas..."
                                className="w-full border border-gray-200 rounded-xl pl-9 pr-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-300 transition-shadow"
                            />
                        </div>
                        <select
                            value={programFilter}
                            onChange={(e) => { setProgramFilter(e.target.value); setPage(0); }}
                            className="border border-gray-200 rounded-xl px-4 py-2 text-sm bg-white font-medium focus:outline-none focus:ring-2 focus:ring-violet-300 w-full sm:w-auto"
                        >
                            {uniquePrograms.map(p => (
                                <option key={p} value={p}>{p === 'Semua' ? 'SEMUA' : p}</option>
                            ))}
                        </select>
                    </div>
                </div>
                
                {loading ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 flex-1">
                        {[1,2,3,4].map(i => <div key={i} className="h-28 bg-gray-100 rounded-xl animate-pulse" />)}
                    </div>
                ) : filteredMateri.length === 0 ? (
                    <div className="flex flex-col items-center justify-center flex-1 py-16 text-gray-400">
                        <AlertCircle size={40} className="mb-3 opacity-40 text-violet-500" />
                        <p className="text-sm">{search ? 'Kode kelas tidak ditemukan.' : 'Belum ada respon deskriptif pada materi.'}</p>
                    </div>
                ) : (
                    <>
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 flex-1 content-start items-stretch">
                            {recentFeedback.map(fb => (
                                <div 
                                    key={fb.id} 
                                    className="bg-gray-50 border border-gray-100 hover:border-violet-200 rounded-xl p-4 transition-colors flex flex-col h-full overflow-hidden cursor-pointer"
                                    onClick={() => navigate(`/feedback-materi/detail/${fb.id}`)}
                                >
                                    <div className="flex items-center justify-between mb-2">
                                        <span className="font-bold text-sm text-gray-800 truncate pr-2" title={fb.Nama_Peserta || 'Anonim'}>
                                            {fb.Nama_Peserta || 'Anonim'}
                                        </span>
                                        <span className="text-[10px] font-bold bg-violet-100 text-violet-700 px-2 py-1 rounded-md shrink-0">
                                            {fb.Kode_Kelas}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-1 mb-3">
                                        {[1,2,3,4,5].map(s => (
                                            <Star key={s} size={14} fill={s <= (fb.materi_rating || 0) ? '#f59e0b' : 'none'} stroke={s <= (fb.materi_rating || 0) ? '#f59e0b' : '#d1d5db'} />
                                        ))}
                                        <span className="text-xs font-semibold text-gray-500 ml-1 mt-0.5">{fb.materi_rating}/5</span>
                                    </div>
                                    
                                    <div className="flex-1 text-sm text-gray-600 line-clamp-4 leading-relaxed mb-3">
                                        {fb.materi_kritik || <span className="text-gray-400 italic">Tidak ada pesan yang ditinggalkan.</span>}
                                    </div>

                                    {fb.materi_saran_judul && (
                                        <div className="mt-auto pt-3 border-t border-gray-200/60">
                                            <p className="text-[10px] font-bold text-gray-400 uppercase mb-1">Saran Judul</p>
                                            <p className="text-xs font-medium text-gray-700 line-clamp-1 truncate" title={fb.materi_saran_judul}>{fb.materi_saran_judul}</p>
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>

                        {/* Pagination Controls */}
                        {filteredMateri.length > itemsPerPage && (
                            <div className="flex items-center justify-between border-t border-gray-100 mt-6 pt-4 shrink-0">
                                <p className="text-sm text-gray-500">
                                    Menampilkan <strong className="text-gray-700">{page * itemsPerPage + 1}</strong> - <strong className="text-gray-700">{Math.min((page + 1) * itemsPerPage, filteredMateri.length)}</strong> dari <strong className="text-gray-700">{filteredMateri.length}</strong> feedback
                                </p>
                                <div className="flex items-center gap-2">
                                    <button 
                                        onClick={() => setPage(p => Math.max(0, p - 1))}
                                        disabled={page === 0}
                                        className="p-2 border border-gray-200 rounded-xl hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                                    >
                                        <ChevronLeft size={16} />
                                    </button>
                                    <span className="text-sm font-bold text-gray-700 px-2">{page + 1} / {totalPages}</span>
                                    <button 
                                        onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}
                                        disabled={page >= totalPages - 1}
                                        className="p-2 border border-gray-200 rounded-xl hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                                    >
                                        <ChevronRight size={16} />
                                    </button>
                                </div>
                            </div>
                        )}
                    </>
                )}
            </div>
        </div>
    );
}
