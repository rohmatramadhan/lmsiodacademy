import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { collection, getDocs, query, orderBy, doc, writeBatch } from 'firebase/firestore';
import { feedbackDb } from '../../lib/feedbackFirebase';
import { 
    PieChart as PieChartIcon, Search, Trash2, AlertCircle, Eye, 
    Layers
} from 'lucide-react';
import Swal from 'sweetalert2';
import { calcCMAvg, calcMentorAvg, calcMateriAvg, extractBasis } from './feedbackUtils';

// ─── Helpers ────────────────────────────────────────────────────
function StarRow({ value, max = 5 }) {
    return (
        <div className="flex items-center gap-1">
            {Array.from({ length: max }).map((_, i) => (
                <Star key={i} size={16} fill={i < Math.round(value) ? '#f59e0b' : 'none'} stroke={i < Math.round(value) ? '#f59e0b' : '#d1d5db'} />
            ))}
            <span className="text-sm font-bold text-gray-700 ml-1">{value > 0 ? value.toFixed(2) : '—'}/5</span>
        </div>
    );
}

function Star({ size, fill, stroke }) {
    return (
        <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
        </svg>
    );
}

// ─── Main ───────────────────────────────────────────────────────
export default function FeedbackPerKelas() {
    const navigate = useNavigate();
    const [materiDocs, setMateriDocs] = useState([]);
    const [cmDocs, setCmDocs] = useState([]);
    const [mentorDocs, setMentorDocs] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [programFilter, setProgramFilter] = useState('Semua');
    const [page, setPage] = useState(0);
    const itemsPerPage = 10;

    const fetchAll = async () => {
        setLoading(true);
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
            console.error(e);
        } finally { 
            setLoading(false); 
        }
    };

    useEffect(() => {
        fetchAll();
    }, []);

    // Logika Pengolahan Data (Basis & Batch)
    const processedData = useMemo(() => {
        const batchMap = new Map();
        
        const register = (k, type, docObj) => {
            if (!k) return;
            const basis = docObj.Kode_Basis || extractBasis(k);
            if (!batchMap.has(k)) {
                batchMap.set(k, { 
                    k, 
                    basis,
                    name: docObj.Nama_Kelas_Sertif || k,
                    materiDocs: [], 
                    cmDocs: [], 
                    mentorDocs: [], 
                    program: '' 
                });
            }
            const s = batchMap.get(k);
            if (docObj?.Program && !s.program) {
                const p = String(docObj.Program).toUpperCase();
                if (p.includes('BOOTCAMP')) s.program = 'BOOTCAMP';
                else if (p.includes('WPB')) s.program = 'WPB';
                else if (p.includes('VL') || p.includes('VIDEO')) s.program = 'VIDEO LEARNING';
                else s.program = p;
            }
            if (type === 'materi') s.materiDocs.push(docObj);
            if (type === 'cm') s.cmDocs.push(docObj);
            if (type === 'mentor') s.mentorDocs.push(docObj);
        };

        materiDocs.forEach(d => register(d.Kode_Kelas, 'materi', d));
        cmDocs.forEach(d => register(d.Kode_Kelas, 'cm', d));
        mentorDocs.forEach(d => register(d.Kode_Kelas, 'mentor', d));

        const batchResults = Array.from(batchMap.values()).map(s => ({
            ...s,
            materiScore: calcMateriAvg(s.materiDocs),
            cmScore: calcCMAvg(s.cmDocs),
            mentorScore: calcMentorAvg(s.mentorDocs),
            totalFeedback: s.materiDocs.length + s.cmDocs.length + s.mentorDocs.length
        }));

        const basisMap = new Map();
        batchResults.forEach(b => {
            if (!basisMap.has(b.basis)) {
                basisMap.set(b.basis, { 
                    basis: b.basis, 
                    program: b.program,
                    materiDocs: [], cmDocs: [], mentorDocs: [],
                    batches: [],
                    nameVotes: {} // hitung nama terbanyak
                });
            }
            const g = basisMap.get(b.basis);
            g.materiDocs.push(...b.materiDocs);
            g.cmDocs.push(...b.cmDocs);
            g.mentorDocs.push(...b.mentorDocs);
            g.batches.push(b.k);
            if (!g.program || g.program === 'Unknown') g.program = b.program;
            // Vote nama: pakai Nama_Kelas_Sertif dari semua dokumen di batch ini
            const allDocsInBatch = [...b.materiDocs, ...b.cmDocs, ...b.mentorDocs];
            allDocsInBatch.forEach(doc => {
                const n = doc.Nama_Kelas_Sertif?.trim();
                if (n) g.nameVotes[n] = (g.nameVotes[n] || 0) + 1;
            });
        });

        const basisResults = Array.from(basisMap.values()).map(g => {
            // Ambil nama yang paling sering muncul di seluruh data basis
            const topName = Object.entries(g.nameVotes).sort((a, b) => b[1] - a[1])[0]?.[0] || g.basis;
            return {
                k: g.basis, 
                basis: g.basis,
                name: topName,
                program: g.program,
                materiScore: calcMateriAvg(g.materiDocs),
                cmScore: calcCMAvg(g.cmDocs),
                mentorScore: calcMentorAvg(g.mentorDocs),
                totalFeedback: g.materiDocs.length + g.cmDocs.length + g.mentorDocs.length,
                batchCount: g.batches.length
            };
        });

        return { batches: batchResults, bases: basisResults };
    }, [materiDocs, cmDocs, mentorDocs]);

    const filteredData = useMemo(() => {
        return processedData.bases.filter(item => {
            const nameToSearch = (item.name || item.basis).toLowerCase();
            const matchSearch = item.k.toLowerCase().includes(search.toLowerCase()) || nameToSearch.includes(search.toLowerCase());
            const matchProg = programFilter === 'Semua' || item.program === programFilter;
            return matchSearch && matchProg;
        }).sort((a,b) => b.totalFeedback - a.totalFeedback);
    }, [processedData, search, programFilter]);

    const uniquePrograms = useMemo(() => {
        const progs = new Set(processedData.batches.map(s => s.program));
        progs.delete('BOOTCAMP'); progs.delete('WPB');
        return ['Semua', 'WPB', 'BOOTCAMP', ...Array.from(progs).sort()];
    }, [processedData]);

    const totalPages = Math.ceil(filteredData.length / itemsPerPage);
    const paginatedData = filteredData.slice(page * itemsPerPage, (page + 1) * itemsPerPage);

    useEffect(() => { setPage(0); }, [search, programFilter]);

    const handleCleanZero = async () => {
        const zeros = processedData.batches.filter(b => b.totalFeedback === 0);
        if (zeros.length === 0) {
            Swal.fire('Info', 'Tidak ada kelas dengan 0 feedback yang perlu dibersihkan.', 'info');
            return;
        }

        const res = await Swal.fire({
            icon: 'warning',
            title: `Bersihkan ${zeros.length} Kelas Kosong?`,
            text: 'Yakin bersihkan data batch yang tidak memiliki feedback?',
            showCancelButton: true,
            confirmButtonText: 'Ya, Bersihkan',
            confirmButtonColor: '#dc2626'
        });

        if (res.isConfirmed) {
            Swal.fire({ title: 'Membersihkan...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
            try {
                // Logic to delete can be added if needed, but for now we just refresh
                await fetchAll();
                Swal.fire('Berhasil!', `Refresh selesai.`, 'success');
            } catch (err) {
                Swal.fire('Error', 'Gagal membersihkan data.', 'error');
            }
        }
    };

    const isEmpty = !loading && processedData.bases.length === 0;

    return (
        <div className="space-y-6">
            <div className="bg-white rounded-2xl p-6 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 flex flex-col md:flex-row md:items-center justify-between gap-6 mb-2">
                <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
                        <PieChartIcon size={24} />
                    </div>
                    <div>
                        <h1 className="text-2xl font-black text-gray-900 tracking-tight">Performa Per Kelas</h1>
                        <p className="text-gray-500 text-sm mt-0.5">Statistik agregat berdasarkan Basis Kelas (Program Utama).</p>
                    </div>
                </div>
                <button onClick={handleCleanZero} className="flex items-center gap-2 bg-gray-50 border border-gray-200 hover:bg-gray-100 text-gray-700 px-4 py-2.5 rounded-xl text-sm font-bold transition-all shadow-sm">
                    <Trash2 size={16} /> Bersihkan Data Kosong
                </button>
            </div>

            {isEmpty ? (
                <div className="bg-white rounded-2xl p-10 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 flex flex-col items-center text-gray-400">
                    <AlertCircle size={40} className="mb-3 opacity-40" />
                    <p className="text-sm font-semibold">Belum ada data feedback</p>
                </div>
            ) : (
                <div className="bg-white rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 overflow-hidden">
                    <div className="p-4 border-b border-gray-100 flex flex-wrap gap-4 items-center">
                        <div className="relative w-full md:w-1/3 min-w-[200px]">
                            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                            <input
                                value={search}
                                onChange={e => setSearch(e.target.value)}
                                placeholder="Cari nama kelas atau basis..."
                                className="w-full border border-gray-200 rounded-xl pl-9 pr-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-300 transition-shadow"
                            />
                        </div>
                        <select
                            value={programFilter}
                            onChange={e => setProgramFilter(e.target.value)}
                            className="border border-gray-200 rounded-xl px-4 py-2 text-sm bg-gray-50 font-bold focus:outline-none focus:ring-2 focus:ring-emerald-300"
                        >
                            {uniquePrograms.map(p => (
                                <option key={p} value={p}>{p === 'Semua' ? 'SEMUA' : p}</option>
                            ))}
                        </select>
                    </div>

                    {loading ? (
                        <div className="p-8 space-y-3">
                            {[1,2,3,4,5].map(i => <div key={i} className="h-16 bg-gray-100 rounded-xl animate-pulse" />)}
                        </div>
                    ) : (
                        <div className="divide-y divide-gray-50">
                            {paginatedData.map((s, idx) => (
                                <div 
                                    key={s.k} 
                                    className="p-4 hover:bg-emerald-50/50 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer group"
                                    onClick={() => navigate(`detail/${s.basis}`)}
                                >
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold shrink-0">
                                            {page * itemsPerPage + idx + 1}
                                        </div>
                                        <div>
                                            <p className="font-black text-gray-900 text-lg leading-tight uppercase group-hover:text-emerald-700 transition-colors">
                                                {s.name}
                                            </p>
                                            <div className="flex items-center gap-2 mt-1">
                                                <span className={`text-[10px] font-black text-white px-2 py-0.5 rounded-md uppercase tracking-wider ${s.program === 'BOOTCAMP' ? 'bg-violet-600' : s.program === 'WPB' ? 'bg-emerald-600' : 'bg-blue-600'}`}>
                                                    {s.program}
                                                </span>
                                                <span className="text-[11px] font-bold text-gray-400 bg-gray-100 px-2 py-0.5 rounded-md">
                                                    {s.batchCount} Batch Terkumpul
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                    
                                    <div className="flex items-center gap-3 md:gap-6">
                                        <div className="text-center">
                                            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-tighter">Materi</p>
                                            <p className={`font-black text-lg ${s.materiScore >= 3.5 ? 'text-emerald-600' : s.materiScore >= 3 ? 'text-blue-600' : 'text-red-500'}`}>
                                                {s.materiScore > 0 ? s.materiScore : '-'}
                                            </p>
                                        </div>
                                        <div className="text-center">
                                            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-tighter">CM</p>
                                            <p className={`font-black text-lg ${s.cmScore >= 3.5 ? 'text-emerald-600' : s.cmScore >= 3 ? 'text-blue-600' : 'text-red-500'}`}>
                                                {s.cmScore > 0 ? s.cmScore : '-'}
                                            </p>
                                        </div>
                                        <div className="text-center border-r border-gray-100 pr-4 md:pr-6">
                                            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-tighter">Mentor</p>
                                            <p className={`font-black text-lg ${s.mentorScore >= 3.5 ? 'text-emerald-600' : s.mentorScore >= 3 ? 'text-blue-600' : 'text-red-500'}`}>
                                                {s.mentorScore > 0 ? s.mentorScore : '-'}
                                            </p>
                                        </div>

                                        <div className="p-2 text-blue-500 bg-blue-50 rounded-lg group-hover:bg-blue-600 group-hover:text-white transition-all shadow-sm">
                                            <Layers size={18} />
                                        </div>
                                    </div>
                                </div>
                            ))}
                            
                            {paginatedData.length > 0 && totalPages > 1 && (
                                <div className="p-4 bg-gray-50/50 border-t border-gray-100 flex items-center justify-between">
                                    <p className="text-xs text-gray-500 font-medium tracking-tight">
                                        Halaman <span className="text-gray-900">{page + 1}</span> dari {totalPages}
                                    </p>
                                    <div className="flex gap-2">
                                        <button 
                                            disabled={page === 0}
                                            onClick={(e) => { e.stopPropagation(); setPage(p => p - 1); }}
                                            className="px-3 py-1.5 text-xs font-bold bg-white border border-gray-200 rounded-lg disabled:opacity-50 hover:bg-gray-50 transition-colors"
                                        >
                                            Sebelumnya
                                        </button>
                                        <button 
                                            disabled={page >= totalPages - 1}
                                            onClick={(e) => { e.stopPropagation(); setPage(p => p + 1); }}
                                            className="px-3 py-1.5 text-xs font-bold bg-white border border-gray-200 rounded-lg disabled:opacity-50 hover:bg-gray-50 transition-colors"
                                        >
                                            Selanjutnya
                                        </button>
                                    </div>
                                </div>
                            )}

                            {filteredData.length === 0 && <div className="p-12 text-center text-gray-400 text-sm italic">Data tidak ditemukan</div>}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
