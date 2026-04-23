import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
    collection, getDocs, query, where, doc, getDoc,
    setDoc, onSnapshot, serverTimestamp
} from 'firebase/firestore';
import { feedbackDb } from '../../../lib/feedbackFirebase';
import { db } from '../../../lib/firebase';
import {
    RadarChart, Radar, PolarGrid, PolarAngleAxis,
    ResponsiveContainer, Tooltip,
} from 'recharts';
import {
    ChevronLeft, TrendingUp, AlertCircle, Loader,
    Filter, CheckCircle2, ChevronDown,
    Brain, RefreshCw, Download, Loader2,
    BookOpen, Zap, Users, Monitor, Timer, Award, Quote, FileText, Sparkles
} from 'lucide-react';
import Swal from 'sweetalert2';
import { getScoreColor, toPercent } from '../feedbackUtils';
import { exportTrainerReportDocx } from '../generateTrainerReport';

// ─── Konstanta 7 Indikator Performa ───────────────────────────────────────────
const INDIKATOR = [
    { no: 1, label: 'Opening dan Apersepsi', desc: 'Membuka sesi dengan semangat, menyampaikan agenda, melakukan bridging materi, dan menjelaskan urgensi materi di dunia profesional/industri.', bobot: 10, source: null, icon: Zap },
    { no: 2, label: 'Penyampaian Materi', desc: 'Alur penjelasan runut (chunking), memberikan signposting pada konsep penting, instruksi jelas, mengaitkan dengan pengalaman lapangan, dan rutin mengecek pemahaman peserta.', bobot: 25, source: 'mentor_q1', icon: BookOpen },
    { no: 3, label: 'Engagement / Class Control', desc: 'Interaksi dua arah seimbang (polling/tanya jawab), energi stabil & positif, serta manajemen Q&A yang efektif (di-timebox atau pertanyaan non-prioritas di-parkir).', bobot: 15, source: 'mentor_q2', icon: Users },
    { no: 4, label: 'Demonstrasi dan Praktik', desc: 'Demo fokus pada core skill, menggunakan teknik think-aloud (menjelaskan alasan tiap langkah), memberikan contoh benchmark yang baik, serta menunjukkan common mistakes.', bobot: 25, source: 'mentor_q3', icon: Monitor },
    { no: 5, label: 'Manajemen Waktu & Pacing', desc: 'Sesi mulai dan berakhir tepat waktu, transisi antar topik mulus, proporsi teori & praktik seimbang, serta proaktif melakukan recovery jika ada kendala teknis.', bobot: 10, source: null, icon: Timer },
    { no: 6, label: 'Profesionalisme', desc: 'Tidak melakukan reschedule mendadak, hadir & standby 10–15 menit sebelum sesi, patuh pada aturan, serta proaktif menawarkan solusi saat kondisi darurat.', bobot: 10, source: null, icon: Award },
    { no: 7, label: 'Technical & Grooming', desc: 'Kualitas audio bersih, kamera jernih dengan lighting memadai, koneksi stabil (ada cadangan), dan penampilan (grooming) konsisten profesional.', bobot: 5, source: 'mentor_q4', icon: Monitor },
];

// ─── Helper Functions ─────────────────────────────────────────────────────────
function calcAvgFromDocs(docs, field) {
    const vals = docs.map(d => Number(d[field])).filter(v => !isNaN(v) && v > 0);
    if (!vals.length) return null;
    return parseFloat((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2));
}

// ─── Sub Components ───────────────────────────────────────────────────────────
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

function ScoreBadge({ score, max = 4 }) {
    if (score === null) return (
        <span className="text-xs font-bold text-gray-300 bg-gray-50 border border-dashed border-gray-200 px-3 py-1.5 rounded-lg">
            Diisi PIC
        </span>
    );
    const pct = (score / max) * 100;
    const color = pct >= 87.5 ? '#10b981' : pct >= 62.5 ? '#3b82f6' : '#ef4444';
    return (
        <div className="flex items-center gap-2">
            <span className="text-xl font-black tabular-nums" style={{ color }}>{score.toFixed(2)}</span>
            <span className="text-xs text-gray-400 font-semibold">/{max}</span>
        </div>
    );
}

function SentimentPill({ type }) {
    if (!type) return null;
    const t = type.toLowerCase();
    const cfg = t.includes('positif') ? { bg: 'bg-emerald-100', text: 'text-emerald-700' }
        : t.includes('negatif') ? { bg: 'bg-red-100', text: 'text-red-700' }
        : { bg: 'bg-blue-100', text: 'text-blue-700' };
    return (
        <span className={`text-[10px] uppercase font-black px-2.5 py-0.5 rounded-full ${cfg.bg} ${cfg.text}`}>
            {type}
        </span>
    );
}

// ─── Tab: Summary AI ─────────────────────────────────────────────────────────
function TabSummaryAI({ mt }) {
    const [summaryData, setSummaryData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [analyzing, setAnalyzing] = useState(false);
    const [activeScope, setActiveScope] = useState('global');
    const linkedClasses = mt?.linked_classes || [];

    const fetchSummary = async () => {
        setLoading(true);
        try {
            // Ambil global summary
            const globalSnap = await getDoc(doc(feedbackDb, 'ai_summary_trainer', mt.id));
            // Ambil per-batch summaries dari sub-koleksi batches/
            const batchSnap = await getDocs(collection(feedbackDb, 'ai_summary_trainer', mt.id, 'batches'));
            const perBatch = {};
            batchSnap.forEach(d => { perBatch[d.id] = d.data(); });
            setSummaryData({ perBatch, global: globalSnap.exists() ? globalSnap.data() : null });
        } catch (e) { console.error(e); }
        finally { setLoading(false); }
    };

    useEffect(() => { if (mt?.id) fetchSummary(); }, [mt?.id]);

    const handleGenerateSummary = async (kodeKelas) => {
        if (kodeKelas === 'global') {
            Swal.fire('Info', 'Summary Keseluruhan otomatis dibuat saat kamu generate salah satu batch.', 'info');
            return;
        }
        const res = await Swal.fire({ title: `Generate Summary ${kodeKelas}?`, text: 'AI akan membaca feedback batch ini, lalu otomatis memperbarui Summary Keseluruhan. Proses ~1–2 menit.', icon: 'question', showCancelButton: true, confirmButtonText: 'Ya, Generate', cancelButtonText: 'Batal', confirmButtonColor: '#652f8e' });
        if (!res.isConfirmed) return;
        setAnalyzing(true);
        Swal.fire({ title: '🤖 AI Sedang Menganalisis...', html: `Menganalisis batch <strong>${kodeKelas}</strong>...<br>Lalu memperbarui Summary Keseluruhan.<br><br>Mohon tunggu.`, allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        try {
            const triggerId = `trainer_summary_${mt.id}_${kodeKelas}`;
            const triggerRef = doc(feedbackDb, 'trigger_ai', triggerId);
            await setDoc(triggerRef, {
                type: 'trainer_summary',
                trainer_id: mt.id,
                trainer_name: mt.name,
                kode_kelas: kodeKelas,
                status: 'PENDING',
                requested_at: serverTimestamp()
            });
            const unsub = onSnapshot(triggerRef, async (snap) => {
                if (!snap.exists()) return;
                const d = snap.data();
                if (d.status === 'SUCCESS') { unsub(); Swal.fire({ icon: 'success', title: 'Selesai!', html: `Batch <strong>${kodeKelas}</strong> & Keseluruhan berhasil diperbarui.`, timer: 3000, showConfirmButton: false }); await fetchSummary(); setAnalyzing(false); }
                else if (d.status === 'ERROR') { unsub(); Swal.fire('Error', d.message || 'Gagal generate summary.', 'error'); setAnalyzing(false); }
            });
        } catch (e) { Swal.fire('Error', 'Gagal memicu proses AI.', 'error'); setAnalyzing(false); }
    };

    if (loading) return <div className="flex items-center justify-center py-20 gap-3 text-gray-400"><Loader2 size={22} className="animate-spin text-violet-500" /> Memuat data summary...</div>;

    const currentSummary = activeScope === 'global' ? summaryData?.global : summaryData?.perBatch?.[activeScope];

    return (
        <div className="space-y-6">
            {/* Scope selector */}
            <div className="flex flex-wrap gap-2">
                {['global', ...linkedClasses].map(k => (
                    <button key={k} onClick={() => setActiveScope(k)}
                        className={`text-xs font-bold px-4 py-2 rounded-xl border transition-all ${activeScope === k ? 'bg-violet-600 text-white border-violet-600 shadow-md' : 'bg-white text-gray-600 border-gray-200 hover:border-violet-300'}`}>
                        {k === 'global' ? '🌐 Keseluruhan' : k}
                    </button>
                ))}
            </div>
            {/* Generate button */}
            <div className="flex items-center justify-between bg-violet-50 border border-violet-100 rounded-2xl px-5 py-4">
                <div>
                    <p className="font-black text-violet-800 text-sm">
                        {activeScope === 'global' ? '🌐 Summary Keseluruhan (auto-rebuild)' : `📦 Summary Kelas ${activeScope}`}
                    </p>
                    <p className="text-xs text-violet-500 mt-0.5">
                        {activeScope === 'global'
                            ? `Dibangun otomatis dari ${summaryData?.global?.total_batch || 0} batch · ${summaryData?.global?.total_responden || 0} peserta`
                            : currentSummary?.generated_at
                                ? `Terakhir di-generate: ${new Date(currentSummary.generated_at?.toMillis?.() || currentSummary.generated_at).toLocaleString('id-ID')}`
                                : 'Belum pernah di-generate'}
                    </p>
                </div>
                {activeScope !== 'global' && (
                    <button onClick={() => handleGenerateSummary(activeScope)} disabled={analyzing}
                        className="flex items-center gap-2 text-xs font-bold bg-violet-600 hover:bg-violet-700 disabled:bg-violet-300 text-white px-4 py-2.5 rounded-xl transition-all shadow-md">
                        {analyzing && <RefreshCw size={14} className="animate-spin" />}
                        {currentSummary ? 'Refresh' : 'Generate'} Summary
                    </button>
                )}
            </div>
            {/* Konten summary */}
            {!currentSummary ? (
                <div className="flex flex-col items-center justify-center py-16 bg-white rounded-2xl border border-dashed border-gray-200 text-center">
                    <div className="mb-4" />
                    <p className="font-bold text-gray-400">Belum ada summary untuk scope ini</p>
                    <p className="text-xs text-gray-300 mt-1">Tekan tombol "Generate Summary" di atas untuk memulai.</p>
                </div>
            ) : (
                <div className="space-y-5">
                    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-3">
                        <div className="flex items-center justify-between">
                            <h4 className="font-black text-gray-800 text-sm">📊 Ringkasan Keseluruhan</h4>
                            <SentimentPill type={currentSummary.sentimen} />
                        </div>
                        <p className="text-sm text-gray-600 leading-relaxed">{currentSummary.ringkasan_keseluruhan}</p>
                    </div>
                    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                        <div className="px-5 py-3 bg-[#f9f5e7] border-b border-amber-100">
                            <p className="font-black text-[#8a6a00] text-sm uppercase tracking-wider">II. STRENGTH & IMPROVEMENT</p>
                        </div>
                        <div className="px-5 py-4 border-b border-gray-100">
                            <p className="font-bold text-gray-700 text-sm mb-1">I. STRENGTH <span className="text-xs text-gray-400 font-normal">(Aspek yang Sudah Baik)</span></p>
                            {(currentSummary.strengths || []).map((s, i) => (
                                <div key={i} className="grid grid-cols-[40px_1fr_1fr] border-b border-gray-50 py-2">
                                    <span className="text-sm text-gray-400 font-bold">{i + 1}</span>
                                    <p className="text-sm text-gray-700 pr-4">{s.aspek}</p>
                                    <p className="text-xs text-gray-500 italic">"{s.kutipan}"</p>
                                </div>
                            ))}
                            {(!currentSummary.strengths?.length) && <p className="text-xs text-gray-300 italic py-3">Data belum tersedia.</p>}
                        </div>
                        <div className="px-5 py-4">
                            <p className="font-bold text-gray-700 text-sm mb-1">II. IMPROVEMENT <span className="text-xs text-gray-400 font-normal">(Aspek yang Perlu Ditingkatkan)</span></p>
                            {(currentSummary.improvements || []).map((imp, i) => (
                                <div key={i} className="grid grid-cols-[40px_1fr_1fr] border-b border-gray-50 py-2">
                                    <span className="text-sm text-gray-400 font-bold">{i + 1}</span>
                                    <p className="text-sm text-gray-700 pr-4">{imp.aspek}</p>
                                    <p className="text-xs text-gray-600">{imp.action_plan}</p>
                                </div>
                            ))}
                            {(!currentSummary.improvements?.length) && <p className="text-xs text-gray-300 italic py-3">Data belum tersedia.</p>}
                        </div>
                    </div>
                    {currentSummary.narasi && (
                        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-4">
                            <h4 className="font-black text-gray-800 text-sm">📝 Narasi Lengkap</h4>
                            {currentSummary.narasi.apa_yang_baik && <div className="space-y-1"><p className="text-[10px] font-black text-emerald-600 uppercase tracking-wider">Apa yang sudah baik</p><p className="text-sm text-gray-600 leading-relaxed bg-emerald-50 p-3 rounded-xl">{currentSummary.narasi.apa_yang_baik}</p></div>}
                            {currentSummary.narasi.apa_yang_perlu_improve && <div className="space-y-1"><p className="text-[10px] font-black text-amber-600 uppercase tracking-wider">Apa yang perlu di-improve</p><p className="text-sm text-gray-600 leading-relaxed bg-amber-50 p-3 rounded-xl">{currentSummary.narasi.apa_yang_perlu_improve}</p></div>}
                        </div>
                    )}
                    {((currentSummary.testimoni_positif?.length > 0) || (currentSummary.testimoni_negatif?.length > 0)) && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {currentSummary.testimoni_positif?.length > 0 && (
                                <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
                                    <h4 className="font-black text-emerald-700 text-sm mb-3 flex items-center gap-2"><Quote size={14} /> Testimoni yang Baik</h4>
                                    {currentSummary.testimoni_positif.map((t, i) => <div key={i} className="bg-emerald-50 rounded-xl p-3 mb-2"><p className="text-xs text-emerald-800 leading-relaxed italic">"{t}"</p></div>)}
                                </div>
                            )}
                            {currentSummary.testimoni_negatif?.length > 0 && (
                                <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
                                    <h4 className="font-black text-amber-700 text-sm mb-3 flex items-center gap-2"><Quote size={14} /> Testimoni untuk Di-improve</h4>
                                    {currentSummary.testimoni_negatif.map((t, i) => <div key={i} className="bg-amber-50 rounded-xl p-3 mb-2"><p className="text-xs text-amber-800 leading-relaxed italic">"{t}"</p></div>)}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function DetailMT() {
    const { id } = useParams();
    const navigate = useNavigate();
    const [loading, setLoading] = useState(true);
    const [mt, setMt] = useState(null);
    const [mtDocs, setMtDocs] = useState([]);
    const [basisFilter, setBasisFilter] = useState('Semua');
    const [batchFilter, setBatchFilter] = useState('Semua');
    const [sumberFilter, setSumberFilter] = useState('Semua');
    const [searchParams, setSearchParams] = useSearchParams();
    const activeTab = searchParams.get('tab') || 'performa';
    const setActiveTab = (tab) => {
        setSearchParams(prev => {
            prev.set('tab', tab);
            return prev;
        }, { replace: true });
    };
    const [aiSummary, setAiSummary] = useState(null);
    const [loadingAI, setLoadingAI] = useState(true);

    useEffect(() => {
        const fetchData = async () => {
            setLoading(true);
            try {
                const staffSnap = await getDoc(doc(feedbackDb, 'staff_directory', id));
                if (staffSnap.exists()) {
                    const mtData = { id: staffSnap.id, ...staffSnap.data() };
                    setMt(mtData);
                    const classes = mtData.linked_classes || [];
                    if (classes.length > 0) {
                        const q = query(collection(feedbackDb, 'feedback_mentor'), where('Kode_Kelas', 'in', classes.slice(0, 30)));
                        const snap = await getDocs(q);
                        setMtDocs(snap.docs.map(d => ({ id: d.id, ...d.data() })));
                    }
                }
            } catch (err) { console.error('DetailMT fetch error:', err); }
            finally { setLoading(false); }
        };
        fetchData();
    }, [id]);

    // Fetch AI summary (Global atau Batch-specific)
    useEffect(() => {
        if (!id) return;
        const fetchAI = async () => {
            setLoadingAI(true);
            try {
                let snap;
                if (batchFilter === 'Semua') {
                    // Ambil global summary
                    snap = await getDoc(doc(feedbackDb, 'ai_summary_trainer', id));
                } else {
                    // Ambil per-batch summary dari sub-koleksi batches/
                    snap = await getDoc(doc(feedbackDb, 'ai_summary_trainer', id, 'batches', batchFilter));
                }
                setAiSummary(snap.exists() ? snap.data() : null);
            } catch (e) { 
                console.error('AI summary fetch error:', e);
                setAiSummary(null);
            } finally { 
                setLoadingAI(false); 
            }
        };
        fetchAI();
    }, [id, batchFilter]);

    const { uniqueBases, availableBatches } = useMemo(() => {
        const bases = new Set();
        const batches = new Set();
        mtDocs.forEach(d => {
            const b = d.Kode_Basis || '';
            if (b) bases.add(b);
            if (basisFilter === 'Semua' || b === basisFilter) { if (d.Kode_Kelas) batches.add(d.Kode_Kelas); }
        });
        return { uniqueBases: ['Semua', ...Array.from(bases).sort()], availableBatches: ['Semua', ...Array.from(batches).sort()] };
    }, [mtDocs, basisFilter]);

    const isBootcamp = useMemo(() => {
        if (batchFilter === 'Semua') return true; // Bisa mengandung bootcamp
        return !batchFilter.startsWith('WPB');
    }, [batchFilter]);

    const filteredDocs = useMemo(() => mtDocs.filter(d => {
        const matchBasis = basisFilter === 'Semua' || (d.Kode_Basis || '') === basisFilter;
        const matchBatch = batchFilter === 'Semua' || d.Kode_Kelas === batchFilter;
        const matchSumber = sumberFilter === 'Semua' || d.Sumber_Feedback === sumberFilter;
        return matchBasis && matchBatch && matchSumber;
    }), [mtDocs, basisFilter, batchFilter, sumberFilter]);

    const stats = useMemo(() => {
        const getAvg = (field) => {
            const vals = filteredDocs.map(d => Number(d[field] || 0)).filter(v => v > 0);
            return vals.length ? +(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2) : 0;
        };
        const q1 = getAvg('mentor_q1'), q2 = getAvg('mentor_q2'), q3 = getAvg('mentor_q3'), q4 = getAvg('mentor_q4');
        const all = [q1, q2, q3, q4].filter(v => v > 0);
        const avg = all.length ? +(all.reduce((a, b) => a + b, 0) / all.length).toFixed(2) : 0;
        return { avg, q1, q2, q3, q4 };
    }, [filteredDocs]);

    const satisfactionRate = useMemo(() => {
        if (stats.avg <= 0) return null;
        return Math.round(((stats.avg - 1) / 3) * 100);
    }, [stats.avg]);

    const indikatorScores = useMemo(() => ({
        mentor_q1: calcAvgFromDocs(filteredDocs, 'mentor_q1'),
        mentor_q2: calcAvgFromDocs(filteredDocs, 'mentor_q2'),
        mentor_q3: calcAvgFromDocs(filteredDocs, 'mentor_q3'),
        mentor_q4: calcAvgFromDocs(filteredDocs, 'mentor_q4'),
    }), [filteredDocs]);

    useEffect(() => { setBatchFilter('Semua'); }, [basisFilter]);

    const radarData = [
        { subject: 'Alur Materi', A: stats.q1, fullMark: 4 },
        { subject: 'Gaya Mengajar', A: stats.q2, fullMark: 4 },
        { subject: 'Demo & Praktik', A: stats.q3, fullMark: 4 },
        { subject: 'Teknis', A: stats.q4, fullMark: 4 },
    ];

    const handleExport = async () => {
        if (!mt) return;
        try {
            // Tentukan Program
            let hasBootcamp = false;
            let hasWPB = false;
            filteredDocs.forEach(d => {
                if (d.Kode_Kelas && (d.Kode_Kelas.startsWith('WPB') || d.Kode_Kelas.startsWith('WA') || d.Kode_Kelas.startsWith('WB'))) {
                    hasWPB = true;
                } else if (d.Kode_Kelas) {
                    hasBootcamp = true;
                }
            });
            let programName = 'Bootcamp dan WPB';
            if (hasBootcamp && !hasWPB) programName = 'Bootcamp';
            if (!hasBootcamp && hasWPB) programName = 'WPB';

            // Ambil Daftar Nama Kelas unik
            const uniqueClassCodes = Array.from(new Set(filteredDocs.map(d => d.Kode_Kelas).filter(Boolean)));
            
            // Format Tanggal Helper
            const formatTanggal = (val) => {
                if (!val) return '';
                try {
                    const d = val.toDate ? val.toDate() : new Date(val);
                    if (isNaN(d)) return '';
                    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
                } catch(e) { return ''; }
            };

            let daftarKelas = 'Tidak ada data kelas';
            if (uniqueClassCodes.length > 0) {
                // Fetch details dari collection Jadwal dan Jadwal_WPB
                const jadwals = [];
                const chunks = [];
                for (let i = 0; i < uniqueClassCodes.length; i += 10) {
                    chunks.push(uniqueClassCodes.slice(i, i + 10));
                }
                
                for (const chunk of chunks) {
                    try {
                        const snapB = await getDocs(query(collection(db, 'Jadwal'), where('Kode_Kelas', 'in', chunk)));
                        snapB.forEach(d => jadwals.push(d.data()));
                    } catch(e) {}
                    try {
                        const snapW = await getDocs(query(collection(db, 'Jadwal_WPB'), where('Kode_Kelas', 'in', chunk)));
                        snapW.forEach(d => jadwals.push(d.data()));
                    } catch(e) {}
                }

                const lines = uniqueClassCodes.map(kode => {
                    const j = jadwals.find(x => x.Kode_Kelas === kode);
                    const title = j?.Judul_Kelas || kode;
                    const sessions = j?.sessions || [];
                    
                    if (sessions.length > 0) {
                        const dates = sessions.map(s => s.tanggal).filter(Boolean);
                        dates.sort((a,b) => {
                           const da = a.toDate ? a.toDate() : new Date(a);
                           const db_date = b.toDate ? b.toDate() : new Date(b);
                           return da - db_date;
                        });
                        if (dates.length > 0) {
                            const t1 = formatTanggal(dates[0]);
                            const t2 = formatTanggal(dates[dates.length - 1]);
                            const tStr = t1 === t2 ? t1 : `${t1} - ${t2}`;
                            return `${title} (${tStr})`;
                        }
                    }
                    return title;
                });

                if (lines.length === 1) {
                    daftarKelas = lines[0];
                } else {
                    daftarKelas = lines.map(l => `- ${l}`).join('\n');
                }
            }

            // Ambil Data AI yang sesuai dengan filter saat ini
            let latestAI = null;
            if (batchFilter === 'Semua') {
                const aiSnap = await getDoc(doc(feedbackDb, 'ai_summary_trainer', mt.id));
                latestAI = aiSnap.exists() ? aiSnap.data() : null;
            } else {
                const aiSnap = await getDoc(doc(feedbackDb, 'ai_summary_trainer', mt.id, 'batches', batchFilter));
                latestAI = aiSnap.exists() ? aiSnap.data() : null;
            }

            await exportTrainerReportDocx(mt, indikatorScores, filteredDocs.length, latestAI, {
                program: programName,
                daftarKelas: daftarKelas
            });
        } catch (e) {
            Swal.fire('Error', 'Gagal mengekspor dokumen: ' + e.message, 'error');
        }
    };

    if (loading) return (
        <div className="min-h-[400px] flex flex-col items-center justify-center text-gray-400">
            <Loader className="animate-spin mb-2" />
            <p className="text-sm font-medium">Memuat Analisis Master Trainer...</p>
        </div>
    );

    if (!mt) return <div className="p-10 text-center text-gray-400">Data Master Trainer tidak ditemukan.</div>;

    return (
        <div className="space-y-6 pb-12">
            {/* Header */}
            <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                    <button onClick={() => navigate('/feedback-master-trainer')}
                        className="w-10 h-10 rounded-2xl bg-white border border-gray-100 flex items-center justify-center text-gray-500 hover:bg-gray-50 transition-all shadow-sm shrink-0">
                        <ChevronLeft size={20} />
                    </button>
                    <div>
                        <h1 className="text-2xl font-black text-gray-900 tracking-tighter uppercase">{mt.name}</h1>
                        <p className="text-gray-500 text-xs font-bold uppercase tracking-widest">Master Trainer Performance</p>
                    </div>
                </div>

                <div className="flex items-center gap-3">
                    {/* Tab Switcher */}
                    <div className="flex gap-1 bg-gray-100/50 p-1 rounded-2xl">
                        {[
                            { key: 'performa', label: 'Performa', color: '#b45309', bgColor: '#fffbeb' }, // Amber theme
                            { key: 'summary', label: 'Summary', color: '#652f8e', bgColor: '#f5f0f9' }  // Purple theme
                        ].map(tab => (
                            <button 
                                key={tab.key} 
                                onClick={() => setActiveTab(tab.key)}
                                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${activeTab === tab.key ? 'shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
                                style={activeTab === tab.key ? { backgroundColor: tab.bgColor, color: tab.color } : {}}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>

                    <button onClick={() => navigate('/feedback-master-trainer')}
                        className="flex justify-center items-center gap-2 px-5 py-2.5 bg-emerald-50 text-emerald-700 font-bold text-sm rounded-2xl hover:bg-emerald-100 transition-colors border border-emerald-200 shadow-sm">
                        <CheckCircle2 size={16} /> Kembali ke List
                    </button>
                </div>
            </div>

            {/* Filter — hanya berlaku untuk tab Performa */}
            {activeTab === 'performa' && (
                <div className="bg-white p-4 rounded-3xl border border-gray-100 shadow-sm flex flex-wrap items-center gap-6">
                    <div className="flex items-center gap-3 pr-6 border-r border-gray-100">
                        <Filter size={18} className="text-amber-500" />
                        <span className="text-[10px] font-black uppercase tracking-widest text-amber-600 bg-amber-50 px-2 py-1 rounded-md">Filter Analisis</span>
                    </div>
                    <div className="flex items-center gap-3">
                        <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Basis:</span>
                        <div className="relative">
                            <select value={basisFilter} onChange={e => setBasisFilter(e.target.value)}
                                className="appearance-none bg-gray-50 border border-gray-100 text-xs font-bold px-4 py-2 pr-8 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-200 cursor-pointer text-gray-700 min-w-[120px]">
                                {uniqueBases.map(b => <option key={b} value={b}>{b}</option>)}
                            </select>
                            <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Batch:</span>
                        <div className="relative">
                            <select value={batchFilter} onChange={e => setBatchFilter(e.target.value)}
                                className="appearance-none bg-gray-50 border border-gray-100 text-xs font-bold px-4 py-2 pr-8 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-200 cursor-pointer text-gray-700 min-w-[120px]">
                                {availableBatches.map(b => <option key={b} value={b}>{b}</option>)}
                            </select>
                            <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                        </div>
                    </div>
                    {isBootcamp && (
                        <div className="flex items-center gap-3">
                            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Sumber:</span>
                            <div className="relative">
                                <select value={sumberFilter} onChange={e => setSumberFilter(e.target.value)}
                                    className="appearance-none bg-gray-50 border border-gray-100 text-xs font-bold px-4 py-2 pr-8 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-200 cursor-pointer text-gray-700 min-w-[120px]">
                                    <option value="Semua">Semua</option>
                                    <option value="feedback_1">Feedback 1</option>
                                    <option value="feedback_2">Feedback 2</option>
                                </select>
                                <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                            </div>
                        </div>
                    )}
                    <div className="ml-auto"><span className="text-xs font-bold text-gray-400 italic">{filteredDocs.length} Feedback terpilih</span></div>
                </div>
            )}


            {/* ── TAB PERFORMA ─────────────────────────────────────────── */}
            {activeTab === 'performa' && (
                <div className="space-y-6">
                    {/* Grid: Score + Radar */}
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                        <div className="lg:col-span-1 bg-white p-8 rounded-3xl border border-gray-100 shadow-sm flex flex-col justify-between">
                            <div>
                                <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-6">Skor Performa Global</p>
                                <div className="flex items-baseline gap-2 mb-8">
                                    <h2 className="text-7xl font-black text-red-600 tracking-tighter">{stats.avg > 0 ? stats.avg.toFixed(2) : '—'}</h2>
                                    <span className="text-gray-300 font-bold">/ 4.0</span>
                                </div>
                            </div>
                            <div className="space-y-5">
                                <ScoreBar label="Alur Materi" score={stats.q1} />
                                <ScoreBar label="Gaya Mengajar" score={stats.q2} />
                                <ScoreBar label="Demo & Praktik" score={stats.q3} />
                                <ScoreBar label="Teknis" score={stats.q4} />
                            </div>
                        </div>
                        <div className="lg:col-span-2 bg-white p-8 rounded-3xl border border-gray-100 shadow-sm min-h-[400px]">
                            <h3 className="text-sm font-black text-gray-900 uppercase tracking-widest mb-8 flex items-center gap-2">
                                Visualisasi Radar Aspek Pengajaran <TrendingUp size={18} className="text-amber-500" />
                            </h3>
                            <div className="h-[260px] w-full">
                                {filteredDocs.length > 0 ? (
                                    <ResponsiveContainer width="100%" height="100%">
                                        <RadarChart cx="50%" cy="50%" outerRadius="80%" data={radarData}>
                                            <PolarGrid stroke="#f3f4f6" />
                                            <PolarAngleAxis dataKey="subject" tick={{ fontSize: 10, fontWeight: 'bold', fill: '#9ca3af' }} />
                                            <Radar name="MT" dataKey="A" stroke="#dc2626" fill="#dc2626" fillOpacity={0.15} strokeWidth={3} />
                                            <Tooltip contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }} />
                                        </RadarChart>
                                    </ResponsiveContainer>
                                ) : (
                                    <div className="h-full flex flex-col items-center justify-center text-gray-300 italic">
                                        <AlertCircle size={40} className="mb-2 opacity-20" />
                                        <p className="text-sm">Belum ada data feedback.</p>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Satisfaction Rate */}
                    {satisfactionRate !== null && (
                        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
                            <div className="flex items-center justify-between mb-3">
                                <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Satisfaction Rate</p>
                                <span className={`text-2xl font-black tabular-nums ${satisfactionRate >= 75 ? 'text-emerald-500' : satisfactionRate >= 50 ? 'text-blue-500' : 'text-red-500'}`}>
                                    {satisfactionRate}%
                                </span>
                            </div>
                            <div className="h-3 bg-gray-100 rounded-full overflow-hidden">
                                <div className="h-full rounded-full transition-all duration-700"
                                    style={{ width: `${satisfactionRate}%`, background: satisfactionRate >= 75 ? '#10b981' : satisfactionRate >= 50 ? '#3b82f6' : '#ef4444' }} />
                            </div>
                            <p className="text-xs text-gray-400 mt-2">Dihitung dari rata-rata semua indikator Q1–Q4 peserta ({filteredDocs.length} responden)</p>
                        </div>
                    )}

                    {/* Tabel 7 Indikator */}
                    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                        <div className="px-6 py-4 border-b border-gray-50 flex items-center justify-between">
                            <h3 className="font-black text-gray-900 tracking-tight">I. RINGKASAN PERFORMA (7 INDIKATOR)</h3>
                            <button onClick={handleExport}
                                className="flex items-center gap-2 text-xs font-bold text-gray-600 bg-gray-50 hover:bg-gray-100 border border-gray-200 px-3 py-2 rounded-xl transition-all">
                                <Download size={14} /> Export DOCX
                            </button>
                        </div>
                        <div className="hidden sm:grid grid-cols-[40px_1fr_2fr_70px_90px_110px] px-6 py-2 bg-[#f9f5e7] border-b border-amber-100">
                            {['No', 'Indikator', 'Deskripsi', 'Bobot', 'Skor', 'Keterangan'].map(h => (
                                <p key={h} className="text-[10px] font-black text-[#8a6a00] uppercase tracking-wider">{h}</p>
                            ))}
                        </div>
                        <div className="divide-y divide-gray-50">
                            {INDIKATOR.map(ind => {
                                const score = ind.source ? indikatorScores[ind.source] : null;
                                const isManual = !ind.source;
                                return (
                                    <div key={ind.no} className={`px-6 py-4 ${isManual ? 'bg-amber-50/40' : ''}`}>
                                        <div className="hidden sm:grid grid-cols-[40px_1fr_2fr_70px_90px_110px] items-start gap-0">
                                            <span className="w-7 h-7 rounded-full bg-gray-100 text-gray-500 text-xs font-black flex items-center justify-center">{ind.no}</span>
                                            <div>
                                                <p className="font-black text-sm text-gray-800 leading-tight">{ind.label}</p>
                                                {!isManual && <span className="text-[9px] font-bold text-violet-500 bg-violet-50 px-1.5 py-0.5 rounded mt-1 inline-block">Auto ✓</span>}
                                            </div>
                                            <p className="text-xs text-gray-500 leading-relaxed pr-4">{ind.desc}</p>
                                            <p className="text-sm font-black text-gray-600">{ind.bobot}%</p>
                                            <ScoreBadge score={score} />
                                            <div>
                                                {isManual
                                                    ? <span className="text-[10px] font-bold text-amber-600 bg-amber-100 px-2 py-1 rounded-lg block text-center">Harus dinilai Oleh PIC Product</span>
                                                    : <span className="text-[10px] text-gray-400 italic">{score !== null ? `Rata-rata ${filteredDocs.length} peserta` : 'Belum ada data'}</span>
                                                }
                                            </div>
                                        </div>
                                        {/* Mobile layout */}
                                        <div className="sm:hidden space-y-2">
                                            <div className="flex items-center gap-2">
                                                <span className="w-6 h-6 rounded-full bg-gray-100 text-gray-500 text-xs font-black flex items-center justify-center shrink-0">{ind.no}</span>
                                                <p className="font-black text-gray-800 text-sm">{ind.label}</p>
                                                <span className="ml-auto text-xs font-bold text-gray-400">{ind.bobot}%</span>
                                            </div>
                                            <div className="pl-8 flex items-center gap-3">
                                                <ScoreBadge score={score} />
                                                {isManual && <span className="text-[10px] font-bold text-amber-600 bg-amber-100 px-2 py-0.5 rounded-full">[Harus dinilai Oleh PIC Product]</span>}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {/* ─── Section II: Strength & Improvement ─────────────────── */}
                    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                        {/* Header utama */}
                        <div className="px-6 py-4 bg-[#f9f5e7] border-b border-amber-100 flex items-center justify-between">
                            <h3 className="font-black text-[#8a6a00] text-sm uppercase tracking-widest">II. STRENGTH & IMPROVEMENT</h3>
                            {batchFilter !== 'Semua' && (
                                <span className="text-[10px] font-bold text-amber-700 bg-amber-100 px-3 py-1 rounded-full uppercase tracking-tighter shadow-sm border border-amber-200/50">Batch: {batchFilter}</span>
                            )}
                        </div>

                        {loadingAI ? (
                            <div className="p-16 flex flex-col items-center justify-center gap-3">
                                <RefreshCw size={24} className="animate-spin text-amber-500" />
                                <p className="text-xs text-gray-400 font-bold uppercase tracking-widest">Sinkronisasi Data AI...</p>
                            </div>
                        ) : !aiSummary ? (
                            <div className="flex flex-col items-center justify-center py-16 gap-3 text-center px-6 bg-gray-50/30">
                                <Sparkles size={24} className="text-gray-300" />
                                <p className="text-sm font-bold text-gray-400 italic">Analisis AI belum tersedia untuk {batchFilter === 'Semua' ? 'Keseluruhan' : `Batch ${batchFilter}`}.</p>
                                <button onClick={() => setActiveTab('summary')} className="text-[10px] font-black text-violet-600 hover:text-violet-700 underline uppercase tracking-widest transition-colors">
                                    Generate di Tab Summary
                                </button>
                            </div>
                        ) : (
                            <>
                                {/* ── I. STRENGTH ── */}
                                <div className="px-6 py-3 bg-[#f9f5e7]/60 border-b border-amber-50">
                                    <p className="font-bold text-[#5c3d00] text-sm">I. STRENGTH</p>
                                    <p className="text-xs text-[#8a6a00]">(Aspek yang Sudah Baik)</p>
                                </div>
                                <div className="hidden sm:grid grid-cols-[48px_1fr_1fr] px-6 py-2 bg-[#faf8f0] border-b border-amber-50">
                                    {['No', 'Aspek', 'Kutipan Feedback Peserta'].map(h => (
                                        <p key={h} className="text-[10px] font-black text-[#8a6a00] uppercase tracking-wider">{h}</p>
                                    ))}
                                </div>
                                <div className="divide-y divide-gray-50">
                                    {(aiSummary?.strengths || []).map((s, i) => (
                                        <div key={i} className="grid grid-cols-[48px_1fr_1fr] px-6 py-4 items-start hover:bg-emerald-50/5 transition-colors">
                                            <span className="text-sm font-bold text-gray-400">{i + 1}</span>
                                            <p className="text-sm text-gray-700 font-bold pr-4 leading-tight">{s.aspek}</p>
                                            <p className="text-xs text-gray-500 italic leading-relaxed">"{s.kutipan}"</p>
                                        </div>
                                    ))}
                                    {(!aiSummary?.strengths || aiSummary.strengths.length === 0) && (
                                        <div className="px-6 py-4 text-xs text-gray-300 italic">Data belum tersedia.</div>
                                    )}
                                </div>

                                {/* ── II. IMPROVEMENT ── */}
                                <div className="px-6 py-3 bg-[#f9f5e7]/60 border-t border-b border-amber-50 mt-2">
                                    <p className="font-bold text-[#5c3d00] text-sm">II. IMPROVEMENT</p>
                                    <p className="text-xs text-[#8a6a00]">(Aspek yang Perlu Ditingkatkan)</p>
                                </div>
                                <div className="hidden sm:grid grid-cols-[48px_1fr_1fr] px-6 py-2 bg-[#faf8f0] border-b border-amber-50">
                                    {['No', 'Aspek', 'Action Plan'].map(h => (
                                        <p key={h} className="text-[10px] font-black text-[#8a6a00] uppercase tracking-wider">{h}</p>
                                    ))}
                                </div>
                                <div className="divide-y divide-gray-50">
                                    {(aiSummary?.improvements || []).map((imp, i) => (
                                        <div key={i} className="grid grid-cols-[48px_1fr_1fr] px-6 py-4 items-start hover:bg-amber-50/5 transition-colors">
                                            <span className="text-sm font-bold text-gray-400">{i + 1}</span>
                                            <p className="text-sm text-gray-700 font-bold pr-4 leading-tight">{imp.aspek}</p>
                                            <p className="text-xs text-gray-600 leading-relaxed">{imp.action_plan}</p>
                                        </div>
                                    ))}
                                    {(!aiSummary?.improvements || aiSummary.improvements.length === 0) && (
                                        <div className="px-6 py-4 text-xs text-gray-300 italic">Data belum tersedia.</div>
                                    )}
                                </div>
                            </>
                        )}
                    </div>

                    {/* Komentar Peserta */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        {/* Hal yang Disukai */}
                        <div className="bg-white rounded-3xl shadow-sm border border-gray-100 flex flex-col min-h-[500px]">
                            <div className="p-6 border-b border-gray-100 flex items-center justify-between">
                                <h3 className="text-sm font-black text-gray-900 uppercase tracking-widest flex items-center gap-2">
                                    <CheckCircle2 size={18} className="text-emerald-500" /> ✅ Hal yang Disukai
                                </h3>
                                <span className="text-[10px] font-bold text-gray-400 bg-gray-50 px-3 py-1 rounded-full uppercase">{filteredDocs.filter(d => d.mentor_open1).length} Respon</span>
                            </div>
                            <div className="p-6 flex-1 overflow-y-auto max-h-[600px] space-y-4">
                                {filteredDocs.filter(d => d.mentor_open1).length === 0
                                    ? <div className="h-full flex flex-col items-center justify-center text-gray-300 italic py-20"><p className="text-sm">Belum ada pujian tertulis.</p></div>
                                    : filteredDocs.filter(d => d.mentor_open1).map((d, i) => (
                                        <div key={i} className="bg-emerald-50/30 p-4 rounded-2xl border border-emerald-100/50 hover:bg-emerald-50 transition-all">
                                            <div className="flex justify-between items-center mb-2">
                                                <div className="flex items-center gap-2">
                                                    <div className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center text-[8px] font-black uppercase">{d.Nama_Peserta?.charAt(0) || '?'}</div>
                                                    <span className="text-[10px] font-black text-gray-700 uppercase tracking-tighter">{d.Nama_Peserta || 'Anonim'}</span>
                                                </div>
                                                <span className="text-[9px] font-bold text-gray-400">{d.Timestamp?.toDate?.().toLocaleDateString('id-ID')}</span>
                                            </div>
                                            <p className="text-xs text-emerald-900 leading-relaxed italic">"{d.mentor_open1}"</p>
                                            <p className="text-[9px] font-bold text-emerald-600/50 mt-2 uppercase tracking-widest">{d.Kode_Kelas}</p>
                                        </div>
                                    ))
                                }
                            </div>
                        </div>
                        {/* Saran Perbaikan */}
                        <div className="bg-white rounded-3xl shadow-sm border border-gray-100 flex flex-col min-h-[500px]">
                            <div className="p-6 border-b border-gray-100 flex items-center justify-between">
                                <h3 className="text-sm font-black text-gray-900 uppercase tracking-widest flex items-center gap-2">
                                    <AlertCircle size={18} className="text-amber-500" /> 🛠️ Saran Perbaikan
                                </h3>
                                <span className="text-[10px] font-bold text-gray-400 bg-gray-50 px-3 py-1 rounded-full uppercase">{filteredDocs.filter(d => d.mentor_open2 || d.mentor_q1_followup || d.mentor_q2_followup || d.mentor_q3_followup || d.mentor_q4_followup).length} Respon</span>
                            </div>
                            <div className="p-6 flex-1 overflow-y-auto max-h-[600px] space-y-4">
                                {filteredDocs.filter(d => d.mentor_open2 || d.mentor_q1_followup || d.mentor_q2_followup || d.mentor_q3_followup || d.mentor_q4_followup).length === 0
                                    ? <div className="h-full flex flex-col items-center justify-center text-gray-300 italic py-20"><p className="text-sm">Belum ada saran tertulis.</p></div>
                                    : filteredDocs.filter(d => d.mentor_open2 || d.mentor_q1_followup || d.mentor_q2_followup || d.mentor_q3_followup || d.mentor_q4_followup).map((d, i) => (
                                        <div key={i} className="bg-amber-50/30 p-4 rounded-2xl border border-amber-100/50 hover:bg-amber-50 transition-all">
                                            <div className="flex justify-between items-center mb-2">
                                                <div className="flex items-center gap-2">
                                                    <div className="w-6 h-6 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center text-[8px] font-black uppercase">{d.Nama_Peserta?.charAt(0) || '?'}</div>
                                                    <span className="text-[10px] font-black text-gray-700 uppercase tracking-tighter">{d.Nama_Peserta || 'Anonim'}</span>
                                                </div>
                                                <span className="text-[9px] font-bold text-gray-400">{d.Timestamp?.toDate?.().toLocaleDateString('id-ID')}</span>
                                            </div>
                                            <div className="space-y-2">
                                                {d.mentor_open2 && <p className="text-xs text-amber-900 leading-relaxed italic">"{d.mentor_open2}"</p>}
                                                {d.mentor_q1_followup && <p className="text-[11px] text-amber-800 bg-white/50 p-2 rounded-lg border-l-2 border-amber-400"><strong>Alur:</strong> {d.mentor_q1_followup}</p>}
                                                {d.mentor_q2_followup && <p className="text-[11px] text-amber-800 bg-white/50 p-2 rounded-lg border-l-2 border-amber-400"><strong>Penyampaian:</strong> {d.mentor_q2_followup}</p>}
                                                {d.mentor_q3_followup && <p className="text-[11px] text-amber-800 bg-white/50 p-2 rounded-lg border-l-2 border-amber-400"><strong>Praktik:</strong> {d.mentor_q3_followup}</p>}
                                                {d.mentor_q4_followup && <p className="text-[11px] text-amber-800 bg-white/50 p-2 rounded-lg border-l-2 border-amber-400"><strong>Teknis:</strong> {d.mentor_q4_followup}</p>}
                                            </div>
                                            <p className="text-[9px] font-bold text-amber-600/50 mt-2 uppercase tracking-widest">{d.Kode_Kelas}</p>
                                        </div>
                                    ))
                                }
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ── TAB SUMMARY AI ───────────────────────────────────────── */}
            {activeTab === 'summary' && <TabSummaryAI mt={mt} />}
        </div>
    );
}
