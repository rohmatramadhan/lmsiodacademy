import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { collection, getDocs, query, orderBy } from 'firebase/firestore';
import { feedbackDb } from '../../lib/feedbackFirebase';
import { getScoreColor, toPercent, calcCMAvg } from './feedbackUtils';
import { UserCheck, AlertCircle, Search, TrendingUp } from 'lucide-react';

export default function FeedbackClassManager() {
    const navigate = useNavigate();
    const [staffList, setStaffList] = useState([]);
    const [cmDocs, setCmDocs] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');

    useEffect(() => {
        const fetchAll = async () => {
            try {
                const [staffSnap, cmSnap] = await Promise.all([
                    getDocs(collection(feedbackDb, 'staff_directory')),
                    getDocs(query(collection(feedbackDb, 'feedback_cm'), orderBy('Timestamp', 'desc'))),
                ]);
                const staff = staffSnap.docs.map(d => ({ id: d.id, ...d.data() }));
                setStaffList(staff.filter(s => s.role === 'class_manager' && s.active !== false));
                setCmDocs(cmSnap.docs.map(d => ({ id: d.id, ...d.data() })));
            } catch (e) { 
                console.error(e);
            } finally { 
                setLoading(false); 
            }
        };
        fetchAll();
    }, []);

    const cmWithScores = useMemo(() =>
        staffList.map(cm => {
            const relDocs = cmDocs.filter(d => (cm.linked_classes || []).includes(d.Kode_Kelas));
            const avg = calcCMAvg(relDocs);
            return { ...cm, avg, totalFeedback: relDocs.length };
        }).sort((a, b) => b.avg - a.avg),
        [staffList, cmDocs]
    );

    const filtered = cmWithScores.filter(cm => cm.name?.toLowerCase().includes(search.toLowerCase()));
    const isEmpty = !loading && staffList.length === 0;

    return (
        <div className="space-y-6">
            <div className="flex items-center gap-4 mb-2">
                <div className="w-12 h-12 rounded-full bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                    <UserCheck size={24} />
                </div>
                <div>
                    <h1 className="text-2xl font-black text-gray-900 tracking-tight">Performa Class Manager</h1>
                    <p className="text-gray-500 text-sm mt-0.5">Ringkasan performa global Class Manager berdasarkan seluruh kelas yang dikelola.</p>
                </div>
            </div>

            {isEmpty ? (
                <div className="bg-white rounded-2xl p-10 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 flex flex-col items-center text-gray-400">
                    <AlertCircle size={40} className="mb-3 opacity-40" />
                    <p className="text-sm font-semibold">Belum ada data Class Manager</p>
                </div>
            ) : (
                <div className="bg-white rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 overflow-hidden">
                    <div className="p-4 border-b border-gray-100 flex flex-wrap gap-4 items-center">
                        <div className="relative w-full sm:w-64">
                            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                            <input
                                value={search}
                                onChange={e => setSearch(e.target.value)}
                                placeholder="Cari nama CM..."
                                className="w-full border border-gray-200 rounded-xl pl-9 pr-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300 transition-shadow"
                            />
                        </div>
                    </div>

                    {loading ? (
                        <div className="p-8 space-y-3">
                            {[1, 2, 3].map(i => <div key={i} className="h-16 bg-gray-100 rounded-xl animate-pulse" />)}
                        </div>
                    ) : (
                        <div className="divide-y divide-gray-50">
                            {filtered.map((cm, idx) => {
                                const pct = toPercent(cm.avg);
                                const color = getScoreColor(pct);
                                return (
                                    <div key={cm.id} className="p-4 hover:bg-blue-50/30 transition-colors cursor-pointer group" onClick={() => navigate(`detail/${cm.id}`)}>
                                        <div className="flex items-center justify-between">
                                            <div className="flex items-center gap-3">
                                                <span className="w-8 h-8 rounded-full bg-blue-100 text-blue-700 text-xs font-black flex items-center justify-center shrink-0">
                                                    {idx + 1}
                                                </span>
                                                <div>
                                                    <p className="font-black text-gray-800 uppercase tracking-tight group-hover:text-blue-600 transition-colors">{cm.name}</p>
                                                    <p className="text-[10px] font-bold text-gray-400">
                                                        {cm.totalFeedback} Feedback · {(cm.linked_classes || []).length} Kelas Terhubung
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-8">
                                                <div className="text-right">
                                                    <div className="flex items-center gap-1 justify-end">
                                                        <span className="font-black text-xl tracking-tighter" style={{ color: cm.avg > 0 ? color : '#d1d5db' }}>
                                                            {cm.avg > 0 ? cm.avg.toFixed(2) : '—'}
                                                        </span>
                                                        <span className="text-[10px] font-bold text-gray-300">/4</span>
                                                    </div>
                                                    <div className="w-24 h-1.5 bg-gray-100 rounded-full mt-1 overflow-hidden">
                                                        <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: color }} />
                                                    </div>
                                                </div>
                                                <div className="p-2 text-blue-500 bg-blue-50 rounded-xl group-hover:bg-blue-600 group-hover:text-white transition-all shadow-sm">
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
