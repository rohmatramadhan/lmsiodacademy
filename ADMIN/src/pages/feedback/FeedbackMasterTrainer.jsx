import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { collection, getDocs, query, orderBy } from 'firebase/firestore';
import { feedbackDb } from '../../lib/feedbackFirebase';
import { getScoreColor, toPercent, calcMentorAvg } from './feedbackUtils';
import { Star, AlertCircle, TrendingUp, Search, Filter } from 'lucide-react';

export default function FeedbackMasterTrainer() {
    const navigate = useNavigate();
    const [staffList, setStaffList] = useState([]);
    const [mentorDocs, setMentorDocs] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [sumberFilter, setSumberFilter] = useState('all');

    useEffect(() => {
        const fetchAll = async () => {
            try {
                const [staffSnap, mentorSnap] = await Promise.all([
                    getDocs(collection(feedbackDb, 'staff_directory')),
                    getDocs(query(collection(feedbackDb, 'feedback_mentor'), orderBy('Timestamp', 'desc'))),
                ]);
                const staff = staffSnap.docs.map(d => ({ id: d.id, ...d.data() }));
                setStaffList(staff.filter(s => s.role === 'master_trainer' && s.active !== false));
                setMentorDocs(mentorSnap.docs.map(d => ({ id: d.id, ...d.data() })));
            } catch (e) { 
                console.error(e);
            } finally { 
                setLoading(false); 
            }
        };
        fetchAll();
    }, []);

    const filteredDocs = useMemo(() => {
        return mentorDocs.filter(d => sumberFilter === 'all' || d.Sumber_Feedback === sumberFilter);
    }, [mentorDocs, sumberFilter]);

    const mentorsWithScores = useMemo(() =>
        staffList.map(mt => {
            const relDocs = filteredDocs.filter(d => (mt.linked_classes || []).includes(d.Kode_Kelas));
            const avg = calcMentorAvg(relDocs);
            return { ...mt, avg, totalFeedback: relDocs.length };
        }).sort((a, b) => b.avg - a.avg),
        [staffList, filteredDocs]
    );

    const filtered = mentorsWithScores.filter(mt => mt.name?.toLowerCase().includes(search.toLowerCase()));
    const isEmpty = !loading && staffList.length === 0;

    return (
        <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-2">
                <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-full bg-amber-50 border border-amber-100 text-amber-500 flex items-center justify-center shrink-0">
                        <Star size={24} />
                    </div>
                    <div>
                        <h1 className="text-2xl font-black text-gray-900 tracking-tight">Performa Master Trainer</h1>
                        <p className="text-gray-500 text-sm mt-0.5">Analisis skor performa global dari seluruh kelas pengajaran.</p>
                    </div>
                </div>
            </div>

            {isEmpty ? (
                <div className="bg-white rounded-2xl p-10 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 flex flex-col items-center text-gray-400">
                    <AlertCircle size={40} className="mb-3 opacity-40" />
                    <p className="text-sm font-semibold">Belum ada data Master Trainer</p>
                </div>
            ) : (
                <div className="bg-white rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 overflow-hidden">
                    <div className="p-4 border-b border-gray-100 flex flex-wrap gap-4 items-center">
                        <div className="relative w-full sm:w-64">
                            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                            <input
                                value={search}
                                onChange={e => setSearch(e.target.value)}
                                placeholder="Cari nama MT..."
                                className="w-full border border-gray-200 rounded-2xl pl-9 pr-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300 transition-shadow"
                            />
                        </div>
                        
                        <div className="ml-auto flex items-center gap-3 bg-amber-50/50 p-2 px-4 rounded-2xl border border-amber-100">
                            <Filter size={14} className="text-amber-600" />
                            <span className="text-[10px] font-black text-amber-600 uppercase tracking-widest">Sumber Feedback:</span>
                            <select
                                value={sumberFilter}
                                onChange={e => setSumberFilter(e.target.value)}
                                className="border border-amber-200 rounded-2xl px-3 py-1.5 text-xs bg-white font-black text-gray-800 focus:outline-none focus:ring-2 focus:ring-amber-300 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 cursor-pointer"
                            >
                                <option value="all">SEMUA</option>
                                <option value="feedback_1">FEEDBACK 1</option>
                                <option value="feedback_2">FEEDBACK 2</option>
                            </select>
                        </div>
                    </div>

                    {loading ? (
                        <div className="p-8 space-y-3">
                            {[1, 2, 3].map(i => <div key={i} className="h-16 bg-gray-100 rounded-2xl animate-pulse" />)}
                        </div>
                    ) : (
                        <div className="divide-y divide-gray-50">
                            {filtered.map((mt, idx) => {
                                const pct = toPercent(mt.avg);
                                const color = getScoreColor(pct);
                                return (
                                    <div key={mt.id} className="p-4 hover:bg-amber-50/30 transition-colors cursor-pointer group" onClick={() => navigate(`detail/${mt.id}`)}>
                                        <div className="flex items-center justify-between">
                                            <div className="flex items-center gap-3">
                                                <span className="w-8 h-8 rounded-full bg-amber-100 text-amber-700 text-xs font-black flex items-center justify-center shrink-0">
                                                    {idx + 1}
                                                </span>
                                                <div>
                                                    <p className="font-black text-gray-800 uppercase tracking-tight group-hover:text-amber-600 transition-colors">{mt.name}</p>
                                                    <p className="text-[10px] font-bold text-gray-400">
                                                        {mt.totalFeedback} Total Partisipan · {(mt.linked_classes || []).length} Angkatan
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-8">
                                                <div className="text-right">
                                                    <div className="flex items-center gap-1 justify-end">
                                                        <span className="font-black text-xl tracking-tighter" style={{ color: mt.avg > 0 ? color : '#d1d5db' }}>
                                                            {mt.avg > 0 ? mt.avg.toFixed(2) : '—'}
                                                        </span>
                                                        <span className="text-[10px] font-bold text-gray-300">/4</span>
                                                    </div>
                                                    <div className="w-24 h-1.5 bg-gray-100 rounded-full mt-1 overflow-hidden">
                                                        <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: color }} />
                                                    </div>
                                                </div>
                                                <div className="p-2 text-amber-500 bg-amber-50 rounded-2xl group-hover:bg-amber-600 group-hover:text-white transition-all shadow-sm">
                                                    <TrendingUp size={18} />
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                            {filtered.length === 0 && <div className="p-12 text-center text-gray-400 italic text-sm">Data tidak ditemukan.</div>}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
