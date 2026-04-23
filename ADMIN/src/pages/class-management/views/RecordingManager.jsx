import React, { useState, useEffect } from 'react';
import { useParams, useOutletContext } from 'react-router-dom';
import { doc, getDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../../../lib/firebase';
import { Video, Plus, Edit3, Trash2, Loader2, ChevronDown, ChevronUp, X, ExternalLink, Search, Filter, AlertCircle } from 'lucide-react';
import Swal from 'sweetalert2';
import { motion, AnimatePresence } from 'framer-motion';
import { collection, query, where, getDocs } from 'firebase/firestore';

/**
 * RecordingManager
 * Membaca dan menulis data ke materials_v2 (sama seperti MaterialManager),
 * namun hanya menampilkan item dengan Kategori === "Rekaman".
 * Data TIDAK dipindah ke collection lain — hanya difilter di UI.
 */
export default function RecordingManager() {
    const { kodeBasis } = useParams();
    const { classInfo } = useOutletContext();

    // allModules: seluruh modules dari Firestore (termasuk non-Rekaman)
    const [allModules, setAllModules] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const [filterKelas, setFilterKelas] = useState('ALL');
    const [expandedSessions, setExpandedSessions] = useState({});
    const [validClassCodes, setValidClassCodes] = useState([]);

    // Modal untuk tambah/edit rekaman
    const [modal, setModal] = useState({
        isOpen: false,
        type: 'add',         // 'add' | 'edit'
        modIndex: -1,        // index modul di allModules
        itemIndex: -1,       // index item di mod.items (hanya untuk edit)
        data: {
            Judul: '',
            URL: '',
            Kode_Kelas: '',
            Kategori: 'Video Rekaman',
            Tipe: 'rekaman'
        }
    });
    
    const prog = classInfo?.program?.toUpperCase() || '';
    const collectionTarget = (prog.includes('VL') || prog.includes('VIDEO LEARNING')) ? 'materials_vl' : 'materials_v2';

    useEffect(() => {
        if (!classInfo?.program) return;
        fetchData();
        fetchValidClassCodes();
    }, [kodeBasis, classInfo, collectionTarget]);

    const fetchValidClassCodes = async () => {
        try {
            const prog = classInfo?.program?.toUpperCase() || '';
            let targetCol = '';
            
            if (prog.includes('BOOTCAMP')) targetCol = 'Jadwal_Bootcamp';
            else if (prog.includes('WPB')) targetCol = 'Jadwal_WPB';
            else return;

            const q = query(collection(db, targetCol), where('Kode_Basis', '==', kodeBasis));
            const snap = await getDocs(q);
            
            const now = new Date();
            now.setHours(0, 0, 0, 0); // Reset time for comparison

            const activeCodes = snap.docs
                .map(doc => {
                    const data = doc.data();
                    let isExpired = false;
                    
                    if (data.Tanggal_Sesi_Terakhir) {
                        // Handle both Timestamp and String YYYY-MM-DD
                        const endDate = data.Tanggal_Sesi_Terakhir.toDate ? data.Tanggal_Sesi_Terakhir.toDate() : new Date(data.Tanggal_Sesi_Terakhir);
                        endDate.setHours(0, 0, 0, 0);
                        if (endDate < now) isExpired = true;
                    }

                    return isExpired ? null : (data.Kode_Kelas || '').toUpperCase();
                })
                .filter(Boolean);

            const uniqueCodes = [...new Set(activeCodes)];
            setValidClassCodes(uniqueCodes);
        } catch (err) {
            console.error("Error fetching class codes from schedule:", err);
        }
    };

    const fetchData = async () => {
        setLoading(true);
        try {
            const snap = await getDoc(doc(db, collectionTarget, kodeBasis));
            if (snap.exists()) {
                const modules = snap.data().modules || [];
                setAllModules(modules);

                // Auto-expand semua sesi di mode Edit agar mempermudah admin
                const expanded = {};
                modules.forEach((mod, idx) => {
                    expanded[idx] = true;
                });
                setExpandedSessions(expanded);
            }
        } catch (err) {
            Swal.fire('Error', 'Gagal memuat data.', 'error');
        } finally {
            setLoading(false);
        }
    };

    // Simpan seluruh modules ke Firestore
    const saveModulesToFirestore = async (newModules) => {
        setSaving(true);
        try {
            await updateDoc(doc(db, collectionTarget, kodeBasis), {
                modules: newModules,
                updatedAt: serverTimestamp()
            });
            return { success: true };
        } catch (err) {
            console.error("saveModulesToFirestore error:", err);
            Swal.fire('Error', 'Gagal menyimpan ke database: ' + err.message, 'error');
            return { success: false, error: err.message };
        } finally {
            setSaving(false);
        }
    };

    const handleSaveModal = async (e) => {
        e.preventDefault();
        const { modIndex, itemIndex, data, type } = modal;

        // Validasi Kode Kelas
        const inputCode = (data.Kode_Kelas || '').trim().toUpperCase();
        if (!inputCode) {
            return Swal.fire('Gagal', 'Kode Kelas wajib diisi!', 'error');
        }
        
        try {
            Swal.fire({ title: 'Memvalidasi...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

            let finalValidCodes = validClassCodes;
            
            // Jika validClassCodes belum terisi, coba fetch sekarang
            if (finalValidCodes.length === 0) {
                const prog = classInfo?.program?.toUpperCase() || '';
                let targetCol = '';
                if (prog.includes('BOOTCAMP')) targetCol = 'Jadwal_Bootcamp';
                else if (prog.includes('WPB')) targetCol = 'Jadwal_WPB';

                if (targetCol) {
                    const q = query(collection(db, targetCol), where('Kode_Basis', '==', kodeBasis));
                    const snap = await getDocs(q);
                    finalValidCodes = snap.docs.map(doc => doc.data().Kode_Kelas).filter(Boolean).map(c => c.toUpperCase());
                    setValidClassCodes(finalValidCodes);
                }
            }

            Swal.close();

            if (finalValidCodes.length > 0 && !finalValidCodes.includes(inputCode)) {
                return Swal.fire({
                    title: 'Kode Kelas Tidak Valid',
                    text: `Kode "${inputCode}" tidak terdaftar untuk basis "${kodeBasis}".`,
                    icon: 'error',
                    confirmButtonColor: '#652f8e'
                });
            } else if (finalValidCodes.length === 0) {
                // Kasus jika database memang kosong
                const confirm = await Swal.fire({
                    title: 'Database Kelas Kosong',
                    text: `Tidak ditemukan data kelas untuk basis ini. Tetap simpan?`,
                    icon: 'question',
                    showCancelButton: true,
                    confirmButtonText: 'Ya, Simpan'
                });
                if (!confirm.isConfirmed) return;
            }
        } catch (err) {
            Swal.close();
            console.error("Validation error:", err);
            // Jika validasi gagal karena teknis (misal koneksi), beri pilihan lanjut atau batal
            const confirm = await Swal.fire({
                title: 'Gagal Validasi',
                text: 'Sistem gagal menghubungi database untuk validasi. Tetap simpan?',
                icon: 'warning',
                showCancelButton: true,
                confirmButtonText: 'Tetap Simpan'
            });
            if (!confirm.isConfirmed) return;
        }

        const newModules = allModules.map((mod, i) => {
            if (i !== modIndex) return mod;
            if (type === 'add') {
                return {
                    ...mod,
                    items: [...(mod.items || []), { ...data, Kategori: 'Video Rekaman', Tipe: 'rekaman', _dndId: `${Date.now()}_${Math.random().toString(36).substr(2, 9)}` }]
                };
            } else {
                const items = [...(mod.items || [])];
                items[itemIndex] = { ...items[itemIndex], ...data };
                return { ...mod, items };
            }
        });

        const res = await saveModulesToFirestore(newModules);
        if (res.success) {
            setAllModules(newModules);
            setModal(p => ({ ...p, isOpen: false }));
            Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Berhasil disimpan!', showConfirmButton: false, timer: 2000 });
        }
    };

    const handleDelete = (modIndex, itemIndex, judul) => {
        Swal.fire({
            title: `Hapus rekaman "${judul}"?`,
            text: 'Item ini akan dihapus dari modul.',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#d33',
            confirmButtonText: 'Ya, Hapus'
        }).then(async result => {
            if (!result.isConfirmed) return;
            
            const newModules = allModules.map((mod, i) => {
                if (i !== modIndex) return mod;
                return { ...mod, items: (mod.items || []).filter((_, idx) => idx !== itemIndex) };
            });

            const res = await saveModulesToFirestore(newModules);
            if (res.success) {
                setAllModules(newModules);
                Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Berhasil dihapus!', showConfirmButton: false, timer: 2000 });
            }
        });
    };

    const toggleSession = (idx) => setExpandedSessions(p => ({ ...p, [idx]: !p[idx] }));

    if (loading) return (
        <div className="flex justify-center h-52 items-center">
            <Loader2 className="animate-spin text-[#652f8e]" size={32} />
        </div>
    );

    // Hitung total rekaman untuk header stats
    const totalRekaman = allModules.reduce((sum, mod) => {
        return sum + (mod.items || []).filter(i => {
            const k = (i.Kategori || i.Tipe || '').toLowerCase();
            return k.includes('rekaman');
        }).length;
    }, 0);

    const totalSesi = allModules.filter(mod =>
        (mod.items || []).some(i => {
            const k = (i.Kategori || i.Tipe || '').toLowerCase();
            return k.includes('rekaman');
        })
    ).length;

    // Kumpulkan semua kode kelas unik untuk dropdown filter
    const allKelas = [...new Set(
        allModules.flatMap(mod =>
            (mod.items || [])
                .filter(i => {
                    const k = (i.Kategori || i.Tipe || '').toLowerCase();
                    return k.includes('rekaman');
                })
                .map(i => i.Kode_Kelas)
                .filter(Boolean)
        )
    )].sort();

    return (
        <div className="space-y-6 pb-20">
            {/* Filter Bar */}
            <div className="flex gap-3 flex-wrap">
                <div className="flex flex-1 min-w-[200px] bg-white rounded-xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 p-2 items-center">
                    <div className="pl-3 text-gray-400"><Search size={18} /></div>
                    <input
                        type="text"
                        placeholder="Cari judul rekaman..."
                        value={searchTerm}
                        onChange={e => setSearchTerm(e.target.value)}
                        className="flex-1 px-3 py-2 outline-none text-sm bg-transparent"
                    />
                </div>
                <div className="flex items-center gap-2 bg-white rounded-xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 px-4 py-2">
                    <Filter size={16} className="text-gray-400" />
                    <select
                        value={filterKelas}
                        onChange={e => setFilterKelas(e.target.value)}
                        className="outline-none text-sm bg-transparent text-gray-700 font-medium cursor-pointer pr-1"
                    >
                        <option value="ALL">Semua Kode Kelas</option>
                        {allKelas.map(k => (
                            <option key={k} value={k}>{k}</option>
                        ))}
                    </select>
                </div>
            </div>

            {/* Content — grouped per module/sesi */}
            {allModules.length === 0 ? (
                <div className="text-center py-16 bg-white rounded-2xl border border-dashed border-gray-200">
                    <Video size={32} className="mx-auto mb-3 text-gray-300" />
                    <p className="text-gray-500">Belum ada data materi untuk kelas ini.</p>
                </div>
            ) : (
                <div className="space-y-4">
                    {allModules.map((mod, modIdx) => {
                        // Filter hanya item Rekaman dari modul ini
                        const rekamanItems = (mod.items || [])
                            .map((item, originalIdx) => ({ ...item, _originalIdx: originalIdx }))
                            .filter(item => {
                                const k = (item.Kategori || item.Tipe || '').toLowerCase();
                                return k.includes('rekaman');
                            })
                            .filter(item => filterKelas === 'ALL' || item.Kode_Kelas === filterKelas)
                            .filter(item =>
                                !searchTerm ||
                                (item.Judul || '').toLowerCase().includes(searchTerm.toLowerCase())
                            );

                        // Semua modul dimunculkan agar bisa ditambah rekaman
                        // Jika ada filter aktif dan tidak ada hasil di modul ini, sembunyikan
                        const isFiltering = searchTerm || filterKelas !== 'ALL';
                        if (isFiltering && rekamanItems.length === 0) return null;

                        const isExpanded = expandedSessions[modIdx];

                        // Logika Nama UI: Cari item dengan Kategori "PPT"
                        const pptItem = (mod.items || []).find(i => (i.Kategori || '').toUpperCase() === 'PPT');
                        const moduleTitle = pptItem && pptItem.Judul ? pptItem.Judul : (mod.name || `Sesi ${modIdx + 1}`);

                        return (
                            <div key={modIdx} className="card-group">
                                {/* Session Header */}
                                <div className="card-group-header">
                                    <button
                                        onClick={() => toggleSession(modIdx)}
                                        className="flex items-center gap-2 font-bold text-[#2e1a47] text-base hover:text-[#652f8e] transition-colors text-left"
                                    >
                                        {isExpanded ? <ChevronUp size={18} className="shrink-0" /> : <ChevronDown size={18} className="shrink-0" />}
                                        <span className="line-clamp-2">{moduleTitle}</span>
                                        <span className="bg-[#f5f3ff] text-[#652f8e] text-xs px-2 py-0.5 rounded-md font-semibold shrink-0">
                                            {rekamanItems.length} Video
                                        </span>
                                    </button>
                                    <button
                                        onClick={() => {
                                            const defaultCode = validClassCodes.length === 1 ? validClassCodes[0] : '';
                                            setModal({
                                                isOpen: true, 
                                                type: 'add', 
                                                modIndex: modIdx, 
                                                itemIndex: -1,
                                                data: { Judul: '', URL: '', Kode_Kelas: defaultCode, Kategori: 'Video Rekaman', Tipe: 'rekaman' }
                                            });
                                        }}
                                        className="flex items-center gap-2 px-3 py-1.5 bg-[#652f8e] text-white text-sm font-bold rounded-lg hover:bg-[#502570] transition-colors"
                                    >
                                        <Plus size={15} /> Tambah Rekaman
                                    </button>
                                </div>

                                {/* Rekaman List */}
                                {isExpanded && (
                                    <div className="p-4">
                                        {rekamanItems.length === 0 ? (
                                            <div className="text-center py-8 text-gray-400 border-2 border-dashed border-gray-100 rounded-xl">
                                                <Video size={22} className="mx-auto mb-2 opacity-50" />
                                                <p className="text-sm">Belum ada rekaman di sesi ini.</p>
                                            </div>
                                        ) : (
                                            <div className="space-y-3">
                                                {rekamanItems.map(rec => (
                                                    <div key={rec._originalIdx} className="flex justify-between items-center p-4 border border-gray-100 rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] hover:shadow-[0px_16px_48px_rgba(0,0,0,0.08)] hover:border-[#652f8e]/30 hover:bg-purple-50/30 transition-all group">
                                                        <div className="flex gap-4 items-center flex-1 min-w-0">
                                                            <div className="w-10 h-10 bg-[#f5f3ff] rounded-xl flex items-center justify-center text-[#652f8e] shrink-0">
                                                                <Video size={18} />
                                                            </div>
                                                            <div className="flex-1 min-w-0">
                                                                <div className="flex items-center gap-2 mb-1">
                                                                    <h4 className="font-bold text-[#2e1a47] truncate">{rec.Judul}</h4>
                                                                    {rec.URL && (
                                                                        <a href={rec.URL} target="_blank" rel="noreferrer" className="text-gray-400 hover:text-blue-500 transition-colors shrink-0" title="Buka Link">
                                                                            <ExternalLink size={14} />
                                                                        </a>
                                                                    )}
                                                                </div>
                                                                <div className="flex items-center gap-3 text-xs text-gray-500 font-medium">
                                                                    {rec.Kode_Kelas && (
                                                                        <span className="bg-[#fff8e1] text-[#b45309] px-2 py-0.5 rounded-md uppercase tracking-wider">
                                                                            {rec.Kode_Kelas}
                                                                        </span>
                                                                    )}
                                                                    {rec.URL && (
                                                                        <span className="text-gray-400 truncate max-w-xs">{rec.URL}</span>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                                                            <button
                                                                onClick={() => setModal({
                                                                    isOpen: true, type: 'edit',
                                                                    modIndex: modIdx,
                                                                    itemIndex: rec._originalIdx,
                                                                    data: { Judul: rec.Judul, URL: rec.URL || '', Kode_Kelas: rec.Kode_Kelas || '', Kategori: 'Video Rekaman', Tipe: 'rekaman' }
                                                                })}
                                                                className="p-2 text-gray-400 hover:text-[#ffc107] hover:bg-amber-50 rounded-lg transition-colors"
                                                            >
                                                                <Edit3 size={16} />
                                                            </button>
                                                            <button
                                                                onClick={() => handleDelete(modIdx, rec._originalIdx, rec.Judul)}
                                                                className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                                                            >
                                                                <Trash2 size={16} />
                                                            </button>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        );
                    })}

                    {/* Tidak ada rekaman sama sekali */}
                    {allModules.every(mod => !(mod.items || []).some(i => {
                        const k = (i.Kategori || i.Tipe || '').toLowerCase();
                        return k.includes('rekaman');
                    })) && (
                        <div className="text-center py-16 bg-white rounded-2xl border border-dashed border-gray-200 shadow-[0px_12px_32px_rgba(0,0,0,0.04)]">
                            <div className="w-16 h-16 bg-purple-50 flex items-center justify-center rounded-2xl mx-auto mb-4 text-[#652f8e]"><Video size={32} /></div>
                            <h3 className="font-bold text-[#2e1a47] text-lg mb-1">Belum ada Rekaman</h3>
                            <p className="text-gray-500 text-sm">Klik tombol "Tambah Rekaman" di tiap sesi untuk menambahkan link rekaman Zoom.</p>
                        </div>
                    )}
                </div>
            )}

            {/* Floating button removed as requested */}

            {/* Modal Tambah / Edit Rekaman (Slide Box) */}
            <AnimatePresence>
                {modal.isOpen && (
                    <div className="fixed inset-0 z-50 flex justify-end">
                        <motion.div 
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={() => setModal(p => ({ ...p, isOpen: false }))}
                            className="absolute inset-0 bg-black/40 backdrop-blur-sm"
                        />
                        
                        <motion.div 
                            initial={{ x: '100%' }}
                            animate={{ x: 0 }}
                            exit={{ x: '100%' }}
                            transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                            className="relative w-full max-w-md bg-white h-full shadow-2xl flex flex-col"
                        >
                            <div className="flex justify-between items-center p-6 border-b border-gray-100">
                                <div>
                                    <h3 className="font-bold text-[#2e1a47] text-xl">
                                        {modal.type === 'add' ? 'Tambah Rekaman' : 'Edit Rekaman'}
                                    </h3>
                                    <p className="text-xs text-gray-500 mt-1 font-medium">Lengkapi informasi rekaman di bawah ini.</p>
                                </div>
                                <button onClick={() => setModal(p => ({ ...p, isOpen: false }))} className="text-gray-400 hover:text-red-500 transition-colors p-2 hover:bg-red-50 rounded-xl">
                                    <X size={20} />
                                </button>
                            </div>

                            <form onSubmit={handleSaveModal} className="flex-1 flex flex-col overflow-hidden">
                                <div className="flex-1 overflow-y-auto p-6 space-y-6">
                                    <div>
                                        <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-2">Judul Rekaman <span className="text-red-500">*</span></label>
                                        <input
                                            required autoFocus
                                            type="text"
                                            value={modal.data.Judul}
                                            onChange={e => setModal(p => ({ ...p, data: { ...p.data, Judul: e.target.value } }))}
                                            placeholder="Contoh: Rekaman Pertemuan 1 - Intro AI"
                                            className="w-full border border-gray-200 rounded-2xl px-4 py-3 text-sm focus:border-[#652f8e] focus:ring-1 focus:ring-[#652f8e] outline-none transition-all"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-2">URL Rekaman (YouTube) <span className="text-red-500">*</span></label>
                                        <input
                                            required
                                            type="url"
                                            value={modal.data.URL}
                                            onChange={e => setModal(p => ({ ...p, data: { ...p.data, URL: e.target.value } }))}
                                            placeholder="https://www.youtube.com/watch?v=..."
                                            className="w-full border border-gray-200 rounded-2xl px-4 py-3 text-sm focus:border-[#652f8e] focus:ring-1 focus:ring-[#652f8e] outline-none transition-all"
                                        />
                                    </div>

                                <div>
                                    <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-2 flex justify-between items-center">
                                        <span>Kode Kelas <span className="text-red-500">*</span></span>
                                        {validClassCodes.length > 0 && (
                                            <span className="text-[10px] text-[#652f8e] lowercase font-medium bg-purple-50 px-2 py-0.5 rounded-full">
                                                {validClassCodes.length} Kelas Tersedia
                                            </span>
                                        )}
                                    </label>
                                    <select
                                        required
                                        value={modal.data.Kode_Kelas}
                                        onChange={e => setModal(p => ({ ...p, data: { ...p.data, Kode_Kelas: e.target.value } }))}
                                        className="w-full border border-gray-200 rounded-2xl px-4 py-3 text-sm focus:border-[#652f8e] focus:ring-1 focus:ring-[#652f8e] outline-none transition-all bg-white cursor-pointer"
                                    >
                                        <option value="">-- Pilih Kode Kelas --</option>
                                        {validClassCodes.map(code => (
                                            <option key={code} value={code}>{code}</option>
                                        ))}
                                    </select>
                                    {validClassCodes.length === 0 && (
                                        <div className="mt-2 flex items-start gap-2 bg-amber-50 p-3 rounded-xl">
                                            <AlertCircle size={14} className="text-amber-600 mt-0.5 shrink-0" />
                                            <p className="text-[11px] text-amber-700 leading-relaxed">
                                                Tidak ditemukan kode kelas untuk basis ini di database jadwal. Pastikan jadwal kelas sudah dibuat.
                                            </p>
                                        </div>
                                    )}
                                </div>
                                </div>

                                <div className="p-6 border-t border-gray-100 flex gap-3 bg-gray-50/50">
                                    <button type="button" onClick={() => setModal(p => ({ ...p, isOpen: false }))} className="flex-1 py-3 text-gray-600 font-bold rounded-2xl hover:bg-gray-200 transition-colors text-sm">
                                        Batal
                                    </button>
                                    <button type="submit" disabled={saving} className="flex-[2] py-3 bg-[#652f8e] text-white font-bold rounded-2xl hover:bg-[#502570] transition-all flex items-center justify-center gap-2 text-sm shadow-[0px_8px_24px_rgba(101,47,142,0.2)]">
                                        {saving ? <><Loader2 size={18} className="animate-spin" /> Menyimpan...</> : <>Simpan Rekaman</>}
                                    </button>
                                </div>
                            </form>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
}
