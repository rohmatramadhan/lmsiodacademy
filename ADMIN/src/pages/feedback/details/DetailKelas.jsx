import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { feedbackDb } from '../../../lib/feedbackFirebase';
import {
    BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
    RadarChart, Radar, PolarGrid, PolarAngleAxis, Cell
} from 'recharts';
import { 
    ChevronLeft, Star, UserCheck, MessageSquare, 
    TrendingUp, AlertCircle, Loader, ChevronDown
} from 'lucide-react';
import { CM_SCORE_MAP, getScoreColor, toPercent, calcCMAvg, calcMentorAvg, calcMateriAvg } from '../feedbackUtils';

// ─── Sub-Components ─────────────────────────────────────────────
function StarRow({ value, max = 5 }) {
    return (
        <div className="flex items-center gap-1">
            {Array.from({ length: max }).map((_, i) => (
                <StarIcon key={i} size={18} fill={i < Math.round(value) ? '#f59e0b' : 'none'} stroke={i < Math.round(value) ? '#f59e0b' : '#d1d5db'} />
            ))}
            <span className="text-sm font-bold text-gray-700 ml-1">{value > 0 ? value.toFixed(2) : '—'}/5</span>
        </div>
    );
}

function StarIcon({ size, fill, stroke }) {
    return (
        <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
        </svg>
    );
}

function ScoreBar({ label, score, max = 4 }) {
    const pct = toPercent(score, max);
    const color = getScoreColor(pct);
    return (
        <div>
            <div className="flex justify-between text-xs mb-1">
                <span className="text-gray-600 text-[10px] font-black uppercase tracking-tighter leading-tight">{label}</span>
                <span className="font-bold ml-2 shrink-0" style={{ color }}>{score > 0 ? `${score.toFixed(2)}/${max}` : '—'}</span>
            </div>
            <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, background: color }} />
            </div>
        </div>
    );
}

// ─── Main Page ──────────────────────────────────────────────────
export default function DetailKelas() {
    const { kodeKelas } = useParams(); // URL remains :kodeKelas but we treat it as BASIS_ID
    const basisId = kodeKelas;
    const navigate = useNavigate();
    
    const [rawDocs, setRawDocs] = useState({ materi: [], cm: [], mentor: [] });
    const [loading, setLoading] = useState(true);
    const [selectedBatch, setSelectedBatch] = useState('Semua');
    const [currentPageMateri, setCurrentPageMateri] = useState(1);
    const [currentPageSaran, setCurrentPageSaran] = useState(1);
    const pageSize = 5;

    useEffect(() => {
        const fetchData = async () => {
            setLoading(true);
            try {
                // Query by BASIS
                const qMateri = query(collection(feedbackDb, 'feedback_materi'), where('Kode_Basis', '==', basisId));
                const qCM = query(collection(feedbackDb, 'feedback_cm'), where('Kode_Basis', '==', basisId));
                const qMentor = query(collection(feedbackDb, 'feedback_mentor'), where('Kode_Basis', '==', basisId));

                const [sMateri, sCM, sMentor] = await Promise.all([
                    getDocs(qMateri), getDocs(qCM), getDocs(qMentor)
                ]);

                setRawDocs({
                    materi: sMateri.docs.map(d => ({ id: d.id, ...d.data() })),
                    cm: sCM.docs.map(d => ({ id: d.id, ...d.data() })),
                    mentor: sMentor.docs.map(d => ({ id: d.id, ...d.data() })),
                });
            } catch (err) {
                console.error(err);
            } finally {
                setLoading(false);
            }
        };
        fetchData();
    }, [basisId]);


    const availableBatches = useMemo(() => {
        const batches = new Set();
        [...rawDocs.materi, ...rawDocs.cm, ...rawDocs.mentor].forEach(d => {
            if (d.Kode_Kelas) batches.add(d.Kode_Kelas);
        });
        return ['Semua', ...Array.from(batches).sort()];
    }, [rawDocs]);

    const filteredData = useMemo(() => {
        const f = (list) => selectedBatch === 'Semua' ? list : list.filter(d => d.Kode_Kelas === selectedBatch);
        return {
            materi: f(rawDocs.materi),
            cm: f(rawDocs.cm),
            mentor: f(rawDocs.mentor),
        };
    }, [rawDocs, selectedBatch]);

    const meta = useMemo(() => {
        const first = rawDocs.materi[0] || rawDocs.cm[0] || rawDocs.mentor[0];
        return {
            name: first?.Nama_Kelas_Sertif || basisId,
            program: first?.Program || 'BOOTCAMP'
        };
    }, [rawDocs, basisId]);

    const stats = useMemo(() => {
        const { materi, cm, mentor } = filteredData;
        
        const avgMateri = calcMateriAvg(materi);
        const avgCM = calcCMAvg(cm);
        const avgMT = calcMentorAvg(mentor);

        // Breakdown CM
        const getCMAvgField = (field) => {
            const vals = cm.map(d => CM_SCORE_MAP[d[field]] || 0).filter(v => v > 0);
            return vals.length ? +(vals.reduce((a,b) => a+b, 0) / vals.length).toFixed(2) : 0;
        };

        // Breakdown MT (Radar)
        const getMTAvgField = (field) => {
            const vals = mentor.map(d => d[field]).filter(v => v > 0);
            return vals.length ? +(vals.reduce((a,b) => a+b, 0) / vals.length).toFixed(2) : 0;
        };

        return {
            avgMateri, avgCM, avgMT,
            cmInfo: getCMAvgField('cm_informasi'),
            cmLive: getCMAvgField('cm_live'),
            cmRespons: getCMAvgField('cm_responsivitas'),
            mtQ1: getMTAvgField('mentor_q1'),
            mtQ2: getMTAvgField('mentor_q2'),
            mtQ3: getMTAvgField('mentor_q3'),
            mtQ4: getMTAvgField('mentor_q4'),
        };
    }, [filteredData]);

    if (loading) return (
        <div className="min-h-[400px] flex flex-col items-center justify-center text-gray-400">
            <Loader className="animate-spin mb-2" />
            <p className="text-sm font-medium">Memuat Data Performa...</p>
        </div>
    );

    return (
        <div className="space-y-6 pb-12">
            {/* Header / Navigation */}
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
                <div className="flex items-center gap-4">
                    <button 
                        onClick={() => navigate('/feedback-per-kelas')}
                        className="w-10 h-10 rounded-2xl bg-white border border-gray-200 flex items-center justify-center text-gray-500 hover:bg-gray-50 transition-all shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100"
                    >
                        <ChevronLeft size={20} />
                    </button>
                    <div>
                        <div className="flex items-center gap-2 mb-1">
                            <span className="text-[10px] font-black bg-emerald-600 text-white px-2 py-0.5 rounded-md uppercase tracking-wider">{meta.program}</span>
                            <span className="text-[10px] font-black bg-gray-100 text-gray-500 px-2 py-0.5 rounded-md uppercase tracking-wider">{basisId}</span>
                        </div>
                        <h1 className="text-3xl font-black text-gray-900 tracking-tighter uppercase">{meta.name}</h1>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold text-emerald-500 uppercase tracking-wider">Batch</span>
                    <select 
                        value={selectedBatch} 
                        onChange={(e) => setSelectedBatch(e.target.value)}
                        className="appearance-none bg-white border border-emerald-400 text-xs font-bold px-3 pr-7 py-1.5 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-200 cursor-pointer text-gray-700 transition-all"
                    >
                        {availableBatches.map(b => <option key={b} value={b}>{b === 'Semua' ? 'Semua' : b}</option>)}
                    </select>
                    <ChevronDown size={13} className="-ml-6 text-emerald-400 pointer-events-none" />
                </div>
            </div>

            {/* Score Overview Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="bg-white p-6 rounded-3xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100">
                    <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Rating Materi</p>
                    <div className="flex items-center justify-between">
                        <h2 className="text-4xl font-black text-gray-900 tracking-tighter">{stats.avgMateri || '-'}</h2>
                        <StarRow value={stats.avgMateri} />
                    </div>
                </div>
                <div className="bg-white p-6 rounded-3xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100">
                    <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Rating Class Manager</p>
                    <div className="flex items-center justify-between">
                        <h2 className="text-4xl font-black text-gray-900 tracking-tighter">{stats.avgCM || '-'}</h2>
                        <span className="text-xs font-bold px-3 py-1 bg-blue-50 text-blue-600 rounded-full">CM Performance</span>
                    </div>
                </div>
                <div className="bg-white p-6 rounded-3xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100">
                    <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Rating Master Trainer</p>
                    <div className="flex items-center justify-between">
                        <h2 className="text-4xl font-black text-gray-900 tracking-tighter">{stats.avgMT || '-'}</h2>
                        <span className="text-xs font-bold px-3 py-1 bg-amber-50 text-amber-600 rounded-full">Trainer Performance</span>
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Class Manager Breakdown */}
                <div className="bg-white p-6 rounded-3xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100">
                    <h3 className="text-sm font-black text-gray-900 uppercase tracking-widest mb-6 flex items-center gap-2">
                        <UserCheck size={18} className="text-blue-500" /> Detail Class Manager
                    </h3>
                    <div className="space-y-6">
                        <ScoreBar label="Kejelasan Informasi" score={stats.cmInfo} />
                        <ScoreBar label="Kelancaran Live Class" score={stats.cmLive} />
                        <ScoreBar label="Responsivitas Bantuan" score={stats.cmRespons} />
                    </div>
                </div>

                {/* Master Trainer Radar */}
                <div className="bg-white p-6 rounded-3xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 min-h-[300px]">
                    <h3 className="text-sm font-black text-gray-900 uppercase tracking-widest mb-6 flex items-center gap-2">
                        <TrendingUp size={18} className="text-amber-500" /> Detail Master Trainer
                    </h3>
                    <div className="h-[250px] w-full">
                        <ResponsiveContainer width="100%" height="100%">
                            <RadarChart cx="50%" cy="50%" outerRadius="80%" data={[
                                { subject: 'Alur', A: stats.mtQ1, fullMark: 4 },
                                { subject: 'Gaya', A: stats.mtQ2, fullMark: 4 },
                                { subject: 'Demo', A: stats.mtQ3, fullMark: 4 },
                                { subject: 'Teknis', A: stats.mtQ4, fullMark: 4 },
                            ]}>
                                <PolarGrid />
                                <PolarAngleAxis dataKey="subject" tick={{ fontSize: 10, fontWeight: 'bold' }} />
                                <Radar name="MT" dataKey="A" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.6} />
                                <Tooltip />
                            </RadarChart>
                        </ResponsiveContainer>
                    </div>
                </div>
            </div>

            {/* Comments Section */}
            <div className="bg-white rounded-3xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 overflow-hidden">
                <div className="p-6 border-b border-gray-100 flex items-center justify-between">
                    <h3 className="text-sm font-black text-gray-900 uppercase tracking-widest flex items-center gap-2">
                        <MessageSquare size={18} className="text-violet-500" /> Kritik & Saran Materi
                    </h3>
                    <span className="text-xs font-bold text-gray-400 bg-gray-50 px-3 py-1 rounded-full">{filteredData.materi.length} Ulasan</span>
                </div>
                <div className="divide-y divide-gray-50">
                    {filteredData.materi.slice((currentPageMateri-1)*pageSize, currentPageMateri*pageSize).map((m, i) => (
                        <div key={i} className="p-6 hover:bg-gray-50/50 transition-colors">
                            <div className="flex justify-between items-start mb-2">
                                <div className="flex items-center gap-2">
                                    <div className="flex items-center gap-0.5">
                                        {[1,2,3,4,5].map(s => <StarIcon key={s} size={12} fill={s <= m.materi_rating ? '#f59e0b' : 'none'} stroke={s <= m.materi_rating ? '#f59e0b' : '#d1d5db'} />)}
                                    </div>
                                    <span className="text-[10px] font-black text-gray-300 uppercase shrink-0 tracking-widest">{m.Kode_Kelas}</span>
                                </div>
                                <span className="text-[10px] font-bold text-gray-400">{m.Timestamp?.toDate().toLocaleDateString('id-ID')}</span>
                            </div>
                            <p className="text-sm text-gray-700 italic leading-relaxed">"{m.materi_kritik || 'Tidak ada ulasan tertulis.'}"</p>
                            <p className="text-[10px] font-bold text-gray-400 mt-2">— {m.Nama_Peserta || 'Anonim'}</p>
                        </div>
                    ))}
                    {!filteredData.materi.length && <div className="p-10 text-center text-gray-400 italic text-sm">Belum ada komentar tertulis.</div>}
                </div>
            </div>
        </div>
    );
}
