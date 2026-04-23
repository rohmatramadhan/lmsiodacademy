import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { collection, getDocs, query, where, doc, getDoc } from 'firebase/firestore';
import { feedbackDb } from '../../../lib/feedbackFirebase';
import {
    BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
    ResponsiveContainer, Cell
} from 'recharts';
import { 
    ChevronLeft, UserCheck, TrendingUp, AlertCircle, Loader, MessageSquare, 
    Layers, Filter
} from 'lucide-react';
import { 
    CM_SCORE_MAP, CM_SCORE_LABEL, CM_SCORE_COLOR, 
    getScoreColor, toPercent, calcCMAvg, extractBasis 
} from '../feedbackUtils';

// ─── Sub-Components ─────────────────────────────────────────────
function ScoreBar({ label, score, max = 4 }) {
    const pct = toPercent(score, max);
    const color = getScoreColor(pct);
    return (
        <div>
            <div className="flex justify-between text-xs mb-1">
                <span className="text-gray-600 font-bold uppercase text-[10px] tracking-tight">{label}</span>
                <span className="font-bold ml-2" style={{ color }}>{score > 0 ? `${score.toFixed(2)}/${max}` : '—'}</span>
            </div>
            <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, background: color }} />
            </div>
        </div>
    );
}

function DistributionChart({ docs, field }) {
    const data = useMemo(() => {
        const counts = { A: 0, B: 0, C: 0, D: 0 };
        docs.forEach(d => { if (d[field]) counts[d[field]] = (counts[d[field]] || 0) + 1; });
        return Object.entries(counts).map(([k, v]) => ({ label: CM_SCORE_LABEL[k], value: v, key: k }));
    }, [docs, field]);

    if (!docs.length) return <div className="h-24 flex items-center justify-center text-xs text-gray-400">Belum ada data distribusi</div>;

    return (
        <div className="w-full h-full">
            <ResponsiveContainer width="100%" height={140}>
                <BarChart data={data} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                    <XAxis dataKey="label" tick={{ fontSize: 9, fontWeight: 'bold' }} />
                    <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                    <Tooltip cursor={{fill: '#f3f4f6'}} />
                    <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                        {data.map((entry, i) => (
                            <Cell key={i} fill={CM_SCORE_COLOR[entry.key] || '#7c3aed'} />
                        ))}
                    </Bar>
                </BarChart>
            </ResponsiveContainer>
        </div>
    );
}

// ─── Main Page ──────────────────────────────────────────────────
export default function DetailCM() {
    const { id } = useParams();
    const navigate = useNavigate();
    const [loading, setLoading] = useState(true);
    const [cm, setCm] = useState(null);
    const [cmDocs, setCmDocs] = useState([]);
    const [distField, setDistField] = useState('cm_informasi');
    
    // Internal Filters
    const [basisFilter, setBasisFilter] = useState('Semua');
    const [batchFilter, setBatchFilter] = useState('Semua');

    const distOptions = [
        { value: 'cm_informasi', label: 'Kejelasan Informasi' },
        { value: 'cm_live', label: 'Kelancaran Live Class' },
        { value: 'cm_responsivitas', label: 'Responsivitas Bantuan' },
    ];

    useEffect(() => {
        const fetchCMData = async () => {
            setLoading(true);
            try {
                const staffRef = doc(feedbackDb, 'staff_directory', id);
                const staffSnap = await getDoc(staffRef);
                
                if (staffSnap.exists()) {
                    const cmData = { id: staffSnap.id, ...staffSnap.data() };
                    setCm(cmData);

                    if (cmData.linked_classes?.length > 0) {
                        const q = query(collection(feedbackDb, 'feedback_cm'), where('Kode_Kelas', 'in', cmData.linked_classes));
                        const cmSnap = await getDocs(q);
                        setCmDocs(cmSnap.docs.map(d => ({ id: d.id, ...d.data() })));
                    }
                }
            } catch (err) {
                console.error(err);
            } finally {
                setLoading(false);
            }
        };
        fetchCMData();
    }, [id]);

    const { uniqueBases, availableBatches } = useMemo(() => {
        const bases = new Set();
        const batches = new Set();
        cmDocs.forEach(d => {
            const b = d.Kode_Basis || extractBasis(d.Kode_Kelas);
            bases.add(b);
            if (basisFilter === 'Semua' || b === basisFilter) {
                batches.add(d.Kode_Kelas);
            }
        });
        return {
            uniqueBases: ['Semua', ...Array.from(bases).sort()],
            availableBatches: ['Semua', ...Array.from(batches).sort()]
        };
    }, [cmDocs, basisFilter]);

    const filteredDocs = useMemo(() => {
        return cmDocs.filter(d => {
            const b = d.Kode_Basis || extractBasis(d.Kode_Kelas);
            const matchBasis = basisFilter === 'Semua' || b === basisFilter;
            const matchBatch = batchFilter === 'Semua' || d.Kode_Kelas === batchFilter;
            return matchBasis && matchBatch;
        });
    }, [cmDocs, basisFilter, batchFilter]);

    const stats = useMemo(() => {
        const getAvg = (field) => {
            const vals = filteredDocs.map(d => CM_SCORE_MAP[d[field]] || 0).filter(v => v > 0);
            return vals.length ? +(vals.reduce((a,b) => a+b, 0) / vals.length).toFixed(2) : 0;
        };
        const info = getAvg('cm_informasi'), live = getAvg('cm_live'), resp = getAvg('cm_responsivitas');
        const total = [info, live, resp].filter(v => v > 0);
        const avg = total.length ? +(total.reduce((a,b) => a+b, 0) / total.length).toFixed(2) : 0;
        
        return { avg, info, live, resp };
    }, [filteredDocs]);

    useEffect(() => { setBatchFilter('Semua'); }, [basisFilter]);

    if (loading) return (
        <div className="min-h-[400px] flex flex-col items-center justify-center text-gray-400">
            <Loader className="animate-spin mb-2" />
            <p className="text-sm font-medium">Memuat Analisis CM...</p>
        </div>
    );

    if (!cm) return <div className="p-10 text-center">Data CM tidak ditemukan.</div>;

    return (
        <div className="space-y-6 pb-12">
            {/* Header */}
            <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                    <button 
                        onClick={() => navigate('/feedback-class-manager')}
                        className="w-10 h-10 rounded-2xl bg-white border border-gray-200 flex items-center justify-center text-gray-500 hover:bg-gray-50 transition-all shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100"
                    >
                        <ChevronLeft size={20} />
                    </button>
                    <div>
                        <h1 className="text-2xl font-black text-gray-900 tracking-tighter uppercase">{cm.name}</h1>
                        <p className="text-gray-500 text-xs font-bold uppercase tracking-widest">Class Manager Performance</p>
                    </div>
                </div>
            </div>

            {/* Internal Filters */}
            <div className="flex flex-wrap items-center gap-3 bg-white p-3 px-6 rounded-3xl border border-gray-100 shadow-[0px_12px_32px_rgba(0,0,0,0.04)]">
                <div className="flex items-center gap-2 text-gray-400 mr-2 border-r pr-4 border-gray-100 hidden sm:flex">
                    <span className="text-[10px] font-black uppercase tracking-widest">Analisis Filter:</span>
                </div>
                
                <div className="flex items-center gap-2">
                    <span className="text-[10px] font-black text-gray-400 uppercase">Basis:</span>
                    <select 
                        value={basisFilter} 
                        onChange={(e) => setBasisFilter(e.target.value)}
                        className="bg-gray-50 border-none text-[11px] font-black px-4 py-2 rounded-2xl focus:ring-2 focus:ring-blue-500 outline-none"
                    >
                    {uniqueBases.map(b => <option key={b} value={b}>{b === 'Semua' ? 'SEMUA' : b}</option>)}
                    </select>
                </div>

                <div className="flex items-center gap-2">
                    <span className="text-[10px] font-black text-gray-400 uppercase">Batch:</span>
                    <select 
                        value={batchFilter} 
                        onChange={(e) => setBatchFilter(e.target.value)}
                        disabled={basisFilter === 'Semua' && availableBatches.length > 30}
                        className="bg-gray-50 border-none text-[11px] font-black px-4 py-2 rounded-2xl focus:ring-2 focus:ring-blue-500 outline-none disabled:opacity-50"
                    >
                        {availableBatches.map(b => <option key={b} value={b}>{b === 'Semua' ? 'SEMUA' : b}</option>)}
                    </select>
                </div>

                <div className="ml-auto text-xs font-bold text-gray-400 italic">
                    {filteredDocs.length} Data terpilih
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="bg-white p-6 rounded-3xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100">
                    <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Skor Rata-Rata</p>
                    <div className="flex items-end justify-between">
                        <h2 className="text-5xl font-black text-gray-900 tracking-tighter leading-none" style={{ color: getScoreColor(toPercent(stats.avg)) }}>
                            {stats.avg || '-'}
                        </h2>
                        <span className="text-[10px] font-bold text-gray-300 mb-1 ml-1 uppercase">Skala 4.0</span>
                    </div>
                </div>

                <div className="md:col-span-2 bg-white p-6 rounded-3xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                        <ScoreBar label="Informasi" score={stats.info} />
                        <ScoreBar label="Live Class" score={stats.live} />
                        <ScoreBar label="Responsivitas" score={stats.resp} />
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white p-6 rounded-3xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100">
                    <div className="flex items-center justify-between mb-6">
                        <h3 className="text-xs font-black text-gray-900 uppercase tracking-widest flex items-center gap-2">
                            <TrendingUp size={16} className="text-blue-500" /> Distribusi Penilaian
                        </h3>
                        <div className="flex bg-gray-50 p-1 rounded-2xl">
                            {distOptions.map(opt => (
                                <button
                                    key={opt.value}
                                    onClick={() => setDistField(opt.value)}
                                    className={`px-3 py-1.5 rounded-lg text-[10px] font-black transition-all ${distField === opt.value ? 'bg-white shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 text-blue-600' : 'text-gray-400 hover:text-gray-600'}`}
                                >
                                    {opt.label.split(' ')[0]}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="h-[150px]">
                        <DistributionChart docs={filteredDocs} field={distField} />
                    </div>
                </div>

                <div className="bg-white p-6 rounded-3xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 flex flex-col">
                    <h3 className="text-xs font-black text-gray-900 uppercase tracking-widest mb-6 flex items-center gap-2">
                        <MessageSquare size={16} className="text-violet-500" /> Ulasan Tertulis
                    </h3>
                    <div className="flex-1 overflow-y-auto max-h-[400px] space-y-4 pr-2 custom-scrollbar">
                        {filteredDocs.filter(d => d.cm_kritik || d.cm_informasi_detail || d.cm_live_detail || d.cm_responsivitas_detail).map((d, i) => (
                            <div key={i} className="bg-gray-50 p-4 rounded-2xl border border-gray-100 shadow-sm relative">
                                <div className="flex justify-between items-center mb-2">
                                    <div className="flex items-center gap-2">
                                        <div className="w-6 h-6 rounded-full bg-violet-100 text-violet-600 flex items-center justify-center text-[8px] font-black uppercase">
                                            {d.Nama_Peserta?.charAt(0) || '?'}
                                        </div>
                                        <span className="text-[10px] font-black text-gray-700 uppercase tracking-tighter">{d.Nama_Peserta || 'Anonim'}</span>
                                    </div>
                                    <span className="text-[9px] font-bold text-gray-400">{d.Timestamp?.toDate().toLocaleDateString('id-ID')}</span>
                                </div>
                                
                                <div className="space-y-2">
                                    {d.cm_kritik && <p className="text-xs text-gray-600 leading-relaxed italic">"{d.cm_kritik}"</p>}
                                    {d.cm_informasi_detail && (
                                        <div className="bg-white p-2 rounded-lg border-l-2 border-blue-400">
                                            <p className="text-[9px] font-black text-blue-600 uppercase mb-0.5">ℹ️ Detail Informasi</p>
                                            <p className="text-[11px] text-gray-600 italic">"{d.cm_informasi_detail}"</p>
                                        </div>
                                    )}
                                    {d.cm_live_detail && (
                                        <div className="bg-white p-2 rounded-lg border-l-2 border-emerald-400">
                                            <p className="text-[9px] font-black text-emerald-600 uppercase mb-0.5">🎥 Detail Live Class</p>
                                            <p className="text-[11px] text-gray-600 italic">"{d.cm_live_detail}"</p>
                                        </div>
                                    )}
                                    {d.cm_responsivitas_detail && (
                                        <div className="bg-white p-2 rounded-lg border-l-2 border-amber-400">
                                            <p className="text-[9px] font-black text-amber-600 uppercase mb-0.5">🆘 Detail Responsivitas</p>
                                            <p className="text-[11px] text-gray-600 italic">"{d.cm_responsivitas_detail}"</p>
                                        </div>
                                    )}
                                </div>
                            </div>
                        ))}
                        {!filteredDocs.filter(d => d.cm_kritik || d.cm_informasi_detail || d.cm_live_detail || d.cm_responsivitas_detail).length && (
                            <div className="h-full flex flex-col items-center justify-center text-gray-300 italic py-10">
                                <p className="text-xs">Belum ada kritik/saran tertulis.</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
