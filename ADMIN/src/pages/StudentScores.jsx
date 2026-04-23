import { useState, useEffect } from 'react';
import { collection, getDocs, doc, updateDoc, deleteDoc, getDoc, setDoc, query, where, limit, startAfter, orderBy, Timestamp } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { showAlert } from '../utils/swal';
import {
    GraduationCap, Search, ChevronLeft, ChevronRight,
    Trash2, Edit3, X, Loader2, RefreshCw, Eye, AlertTriangle, ChevronDown, PlusCircle, Save
} from 'lucide-react';

// GAS Web App URL
const GAS_WEB_APP_URL = "https://script.google.com/macros/s/AKfycbwYS8bHqMEgMaXF7OMExSfSMCBxMd5MxS5WxH3qf8v22nQc2i_LRKJTuqLHfQsrYKRD/exec";

export default function StudentScores() {
    const [students, setStudents] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [saving, setSaving] = useState(false);
    const [emptyCount, setEmptyCount] = useState(0);
    const [deleting, setDeleting] = useState(false);
    const [merging, setMerging] = useState(false);

    // DB Search state
    const [searchResults, setSearchResults] = useState([]);
    const [isSearchMode, setIsSearchMode] = useState(false);
    const [searching, setSearching] = useState(false);

    // Manual Score Entry State
    const [showManualEntry, setShowManualEntry] = useState(false);
    const [manualSearch, setManualSearch] = useState('');
    const [manualSearching, setManualSearching] = useState(false);
    const [manualStudent, setManualStudent] = useState(null); // {Kode_Redeem, Kode_Basis, Kode_Kelas, Nama_Peserta, _collection}
    const [manualModules, setManualModules] = useState([]); // [{ID_Kompetensi, Tipe, KKM, ...}]
    const [manualScores, setManualScores] = useState({}); // {scoreKey: value}
    const [manualSaving, setManualSaving] = useState(false);
    
    // Modal & Edit States
    const [selectedStudent, setSelectedStudent] = useState(null);
    const [editingScore, setEditingScore] = useState(null);
    const [newScore, setNewScore] = useState('');

    // Pagination
    const [lastDoc, setLastDoc] = useState(null);
    const [hasMore, setHasMore] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const ITEMS_PER_PAGE = 10;

    // Custom Confirmation Dialog (Removed as we use SweetAlert)
    // const [confirmDialog, setConfirmDialog] = useState({ isOpen: false, title: '', message: '', onConfirm: null });

    // Fetch students from assessment_rekap_v2
    useEffect(() => {
        fetchStudents();
    }, []);

    const fetchStudents = async () => {
        setLoading(true);
        try {
            // PAGINATION READ: Only read 50 for the table
            // Kita menghapus getDocs tanpa limit yang melahap memori dan waktu load
            const q = query(
                collection(db, "assessment_rekap_v2"),
                orderBy("nama", "asc"),
                limit(ITEMS_PER_PAGE)
            );

            const finalSnap = await getDocs(q);

            if (finalSnap.docs.length > 0) {
                setLastDoc(finalSnap.docs[finalSnap.docs.length - 1]);
                setHasMore(finalSnap.docs.length === ITEMS_PER_PAGE);
            } else {
                setLastDoc(null);
                setHasMore(false);
            }

            const list = finalSnap.docs.map(d => ({
                id: d.id,
                ...d.data()
            }));
            
            setStudents(list);
        } catch (err) {
            console.error("Failed to fetch students:", err);
        } finally {
            setLoading(false);
        }
    };

    const loadMore = async () => {
        if (!hasMore || loadingMore || !lastDoc) return;
        setLoadingMore(true);
        try {
            const q = query(
                collection(db, "assessment_rekap_v2"),
                orderBy("nama", "asc"),
                startAfter(lastDoc),
                limit(ITEMS_PER_PAGE)
            );
            
            const snap = await getDocs(q);
            
            if (snap.docs.length > 0) {
                setLastDoc(snap.docs[snap.docs.length - 1]);
                setHasMore(snap.docs.length === ITEMS_PER_PAGE);
                
                const newData = snap.docs.map(d => ({
                    id: d.id,
                    ...d.data()
                }));
                
                setStudents(prev => [...prev, ...newData]);
            } else {
                setHasMore(false);
            }
        } catch (error) {
            console.error('Error loading more students:', error);
        } finally {
            setLoadingMore(false);
        }
    };

    // Auto-hapus dokumen kosong yang sudah > 7 hari (berjalan diam-diam)
    const autoCleanEmptyRecords = async (emptyDocs) => {
        if (!emptyDocs || emptyDocs.length === 0) return;
        const sevenDaysAgo = new Date();
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

        const toDelete = emptyDocs.filter(d => {
            if (!d.last_updated) return true; // Tidak ada timestamp = hapus langsung
            const lastUpdated = d.last_updated.toDate ? d.last_updated.toDate() : new Date(d.last_updated);
            return lastUpdated < sevenDaysAgo;
        });

        if (toDelete.length === 0) return;

        const deletePromises = toDelete.map(d => deleteDoc(doc(db, "assessment_rekap_v2", d.id)));
        await Promise.all(deletePromises);
        console.log(`[Auto-Clean] Berhasil hapus ${toDelete.length} dokumen kosong (> 7 hari).`);
    };

    // Pindai dan hapus semua dokumen kosong secara manual (tombol)
    const handleDeleteEmpty = async () => {
        const { isConfirmed } = await showAlert.confirmDanger(
            'Pindai & Hapus Data Kosong',
            `Sistem akan memindai seluruh data nilai dan menghapus baris yang tidak memiliki nama/identitas secara otomatis. Lanjutkan?`
        );
        
        if (!isConfirmed) return;

        setDeleting(true);
        try {
            // Lakukan scanning ketika tombol diklik saja, bukan saat load awal
            const snap = await getDocs(collection(db, "assessment_rekap_v2"));
            const emptyDocs = snap.docs.filter(d => {
                const docData = d.data();
                return !docData.nama || String(docData.nama).trim() === '' || docData.nama === '#N/A';
            });
            
            if (emptyDocs.length === 0) {
                 showAlert.info("Aman!", "Tidak ada data kosong yang ditemukan.");
                 return;
            }

            const deletePromises = emptyDocs.map(d => deleteDoc(d.ref));
            await Promise.all(deletePromises);
            
            showAlert.success("Berhasil", `Berhasil menghapus ${emptyDocs.length} data kosong.`);
            fetchStudents();
        } catch (err) {
            console.error("Failed to delete empty records:", err);
            showAlert.error("Gagal", "Gagal memindai: " + err.message);
        } finally {
            setDeleting(false);
        }
    };

    // Pindai dan gabungkan dokumen dengan kode_redeem yang sama
    const handleMergeDuplicates = async () => {
        const { isConfirmed } = await showAlert.confirmDanger(
            'Gabung Data Duplikat',
            'Sistem akan memindai seluruh data nilai, menggabungkan entri dengan Kode Redeem yang sama, lalu menghapus duplikat. Lanjutkan?'
        );
        if (!isConfirmed) return;

        setMerging(true);
        try {
            // Ambil semua dokumen assessment
            const snap = await getDocs(collection(db, 'assessment_rekap_v2'));
            
            // Kelompokkan dokumen berdasarkan kode_redeem
            const grouped = {};
            snap.docs.forEach(d => {
                const data = d.data();
                const redeem = (data.kode_redeem || '').trim();
                if (!redeem) return; // Lewati dokumen tanpa kode_redeem
                if (!grouped[redeem]) grouped[redeem] = [];
                grouped[redeem].push({ id: d.id, ref: d.ref, data });
            });

            // Filter hanya grup yang punya duplikat (> 1 dokumen)
            const duplicateGroups = Object.entries(grouped).filter(([, docs]) => docs.length > 1);

            if (duplicateGroups.length === 0) {
                showAlert.info('Aman!', 'Tidak ada duplikat yang ditemukan.');
                return;
            }

            let mergedCount = 0;
            let deletedCount = 0;

            for (const [, docs] of duplicateGroups) {
                // Urutkan: dokumen dengan paling banyak scores menjadi dokumen utama
                docs.sort((a, b) => Object.keys(b.data.scores || {}).length - Object.keys(a.data.scores || {}).length);
                
                const primary = docs[0];   // Dokumen utama (score terbanyak)
                const rest = docs.slice(1); // Dokumen redundan

                // Gabungkan semua scores dari dokumen lain ke primary
                let mergedScores = { ...(primary.data.scores || {}) };
                for (const dup of rest) {
                    const dupScores = dup.data.scores || {};
                    // Gabungkan — jika key sudah ada, ambil yang score-nya lebih tinggi
                    for (const [key, val] of Object.entries(dupScores)) {
                        if (!mergedScores[key] || (val.score ?? 0) > (mergedScores[key].score ?? 0)) {
                            mergedScores[key] = val;
                        }
                    }
                }

                // Update dokumen utama dengan scores gabungan
                await updateDoc(primary.ref, { scores: mergedScores });

                // Hapus dokumen redundan
                await Promise.all(rest.map(dup => deleteDoc(dup.ref)));
                
                mergedCount++;
                deletedCount += rest.length;
            }

            showAlert.success(
                'Berhasil!',
                `Berhasil menggabungkan ${mergedCount} grup duplikat dan menghapus ${deletedCount} dokumen redundan.`
            );
            fetchStudents();
        } catch (err) {
            console.error('Merge error:', err);
            showAlert.error('Gagal', 'Gagal menggabungkan duplikat: ' + err.message);
        } finally {
            setMerging(false);
        }
    };

    // ============================================================
    // MANUAL SCORE ENTRY
    // ============================================================
    const handleManualSearch = async () => {
        const redeem = manualSearch.trim().toUpperCase();
        if (!redeem) return;
        setManualSearching(true);
        setManualStudent(null);
        setManualModules([]);
        setManualScores({});
        try {
            // Cari di semua koleksi user
            const collections = ['users_bootcamp', 'users_wpb', 'users_vl'];
            let foundUser = null;
            let foundCollection = null;

            for (const col of collections) {
                const q = query(collection(db, col), where('Kode_Redeem', '==', redeem));
                const snap = await getDocs(q);
                if (!snap.empty) {
                    foundUser = snap.docs[0].data();
                    foundCollection = col;
                    break;
                }
            }

            if (!foundUser) {
                showAlert.error('Tidak Ditemukan', `Kode Redeem "${redeem}" tidak ditemukan di sistem.`);
                return;
            }

            // Load curriculum sesuai basis siswa
            const kodeBasis = foundUser.Kode_Basis || foundUser.basis;
            let modules = [];
            if (kodeBasis) {
                const currSnap = await getDoc(doc(db, 'curriculum_v2', kodeBasis));
                if (currSnap.exists()) {
                    modules = (currSnap.data().items || []).sort((a, b) =>
                        (parseInt(a.Urutan) || 0) - (parseInt(b.Urutan) || 0)
                    );
                }
            }

            // Load nilai existing
            const kodeKelas = foundUser.Kode_Kelas || foundUser.classCode || '-';
            const rekapPrefix = (kodeKelas && kodeKelas !== '-') ? kodeKelas : kodeBasis;
            const raporId = `${rekapPrefix}_${redeem}`.replace(/\s+/g, '_');
            const raporSnap = await getDoc(doc(db, 'assessment_rekap_v2', raporId));
            const existingScores = raporSnap.exists() ? (raporSnap.data().scores || {}) : {};

            // Pre-fill nilai yang sudah ada
            const prefilled = {};
            modules.forEach(mod => {
                const key = `${(mod.ID_Kompetensi || '').replace(/\s+/g, '')}_${(mod.Tipe || '').replace(/\s+/g, '')}`;
                if (existingScores[key]) {
                    prefilled[key] = String(existingScores[key].score ?? '');
                } else {
                    prefilled[key] = '';
                }
            });

            setManualStudent({ ...foundUser, _collection: foundCollection });
            setManualModules(modules);
            setManualScores(prefilled);
        } catch (err) {
            console.error('Manual search error:', err);
            showAlert.error('Error', 'Gagal mencari data: ' + err.message);
        } finally {
            setManualSearching(false);
        }
    };

    const handleManualSave = async () => {
        if (!manualStudent || manualModules.length === 0) return;

        const { isConfirmed } = await showAlert.confirmDanger(
            'Simpan Nilai Manual',
            `Simpan nilai untuk ${manualStudent.Nama_Peserta || manualStudent.name}? Nilai yang sudah ada akan diganti jika diisi nilainya.`
        );
        if (!isConfirmed) return;

        setManualSaving(true);
        try {
            const redeem = (manualStudent.Kode_Redeem || '').trim();
            const kodeBasis = manualStudent.Kode_Basis || manualStudent.basis || '';
            const kodeKelas = manualStudent.Kode_Kelas || manualStudent.classCode || '-';
            const rekapPrefix = (kodeKelas && kodeKelas !== '-') ? kodeKelas : kodeBasis;
            const raporId = `${rekapPrefix}_${redeem}`.replace(/\s+/g, '_');

            // Ambil data existing dulu (untuk merge)
            const raporRef = doc(db, 'assessment_rekap_v2', raporId);
            const existing = await getDoc(raporRef);
            const currentScores = existing.exists() ? (existing.data().scores || {}) : {};

            // Build updated scores
            const updatedScores = { ...currentScores };
            manualModules.forEach(mod => {
                const key = `${(mod.ID_Kompetensi || '').replace(/\s+/g, '')}_${(mod.Tipe || '').replace(/\s+/g, '')}`;
                const val = manualScores[key];
                if (val !== '' && val !== undefined && !isNaN(Number(val))) {
                    const numScore = Math.round(Number(val)); // Bulatkan ke integer
                    const kkm = Number(mod.KKM) || 70;
                    updatedScores[key] = {
                        ...currentScores[key], // Preserve existing metadata
                        score: numScore,
                        status: numScore >= kkm ? 'Lulus' : 'Belum Lulus',
                        attempts: currentScores[key]?.attempts || 1,
                        timestamp: new Date().toISOString(),
                        manual_entry: true,
                        last_edited_by: 'admin',
                        last_edited_at: new Date().toISOString()
                    };
                }
            });

            await setDoc(raporRef, {
                kode_redeem: redeem,
                kode_basis: kodeBasis,
                kode_kelas: kodeKelas,
                nama: manualStudent.Nama_Peserta || manualStudent.name || '-',
                last_updated: Timestamp.now(),
                scores: updatedScores
            }, { merge: true });

            showAlert.success('Berhasil!', `Nilai berhasil disimpan untuk ${manualStudent.Nama_Peserta || manualStudent.name}.`);
            setShowManualEntry(false);
            setManualStudent(null);
            setManualSearch('');
            fetchStudents();
        } catch (err) {
            console.error('Manual save error:', err);
            showAlert.error('Error', 'Gagal menyimpan: ' + err.message);
        } finally {
            setManualSaving(false);
        }
    };

    // Render Manual Score Entry Modal
    const renderManualEntryModal = () => {
        if (!showManualEntry) return null;
        return (
            <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col">
                    {/* Header */}
                    <div className="bg-gradient-to-r from-[#652f8e] to-[#2e1a47] p-5 rounded-t-2xl flex items-center justify-between">
                        <div>
                            <h2 className="text-lg font-bold text-white flex items-center gap-2"><PlusCircle size={18} /> Input Nilai Manual</h2>
                            <p className="text-white/70 text-xs mt-0.5">Cari siswa lalu isi nilai per modul</p>
                        </div>
                        <button onClick={() => { setShowManualEntry(false); setManualStudent(null); setManualSearch(''); }} className="p-2 hover:bg-white/20 rounded-xl text-white">
                            <X size={20} />
                        </button>
                    </div>

                    {/* Search Box */}
                    <div className="p-5 border-b border-gray-100">
                        <div className="flex gap-3">
                            <div className="flex-1 relative">
                                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                <input
                                    type="text"
                                    value={manualSearch}
                                    onChange={e => setManualSearch(e.target.value.toUpperCase())}
                                    onKeyDown={e => e.key === 'Enter' && handleManualSearch()}
                                    placeholder="Masukkan Kode Redeem siswa..."
                                    className="w-full pl-9 pr-4 py-2.5 border-2 border-gray-200 rounded-xl text-sm focus:border-[#652f8e] outline-none font-mono"
                                />
                            </div>
                            <button
                                onClick={handleManualSearch}
                                disabled={manualSearching || !manualSearch.trim()}
                                className="px-4 py-2.5 bg-[#652f8e] text-white rounded-xl text-sm font-bold hover:bg-[#502570] transition disabled:opacity-50 flex items-center gap-2"
                            >
                                {manualSearching ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
                                Cari
                            </button>
                        </div>
                    </div>

                    {/* Student Info */}
                    {manualStudent && (
                        <>
                            <div className="px-5 py-3 bg-purple-50 border-b border-purple-100 flex items-center gap-4">
                                <div className="w-10 h-10 rounded-full bg-[#652f8e] flex items-center justify-center text-white font-bold text-sm">
                                    {(manualStudent.Nama_Peserta || manualStudent.name || '?')[0]}
                                </div>
                                <div className="flex-1">
                                    <p className="font-bold text-[#2e1a47] text-sm">{manualStudent.Nama_Peserta || manualStudent.name}</p>
                                    <p className="text-xs text-gray-500">
                                        {manualStudent.Kode_Redeem} • Basis: <b>{manualStudent.Kode_Basis || '-'}</b> • Kelas: <b>{manualStudent.Kode_Kelas || '-'}</b>
                                    </p>
                                </div>
                                <span className="text-xs px-2 py-0.5 bg-purple-100 text-purple-700 rounded font-bold">
                                    {manualModules.length} modul
                                </span>
                            </div>

                            {/* Module Score Table */}
                            <div className="flex-1 overflow-y-auto p-5 space-y-2">
                                {manualModules.length === 0 ? (
                                    <div className="text-center py-10 text-gray-400 text-sm">Tidak ada kurikulum ditemukan untuk basis ini.</div>
                                ) : (
                                    manualModules.map(mod => {
                                        const key = `${(mod.ID_Kompetensi || '').replace(/\s+/g, '')}_${(mod.Tipe || '').replace(/\s+/g, '')}`;
                                        const val = manualScores[key] ?? '';
                                        const kkm = Number(mod.KKM) || 70;
                                        const numVal = Number(val);
                                        const isPassed = val !== '' && !isNaN(numVal) && numVal >= kkm;
                                        const isFailed = val !== '' && !isNaN(numVal) && numVal < kkm;

                                        return (
                                            <div key={key} className="flex items-center gap-3 p-3 rounded-xl border border-gray-100 hover:border-purple-200 hover:bg-purple-50/30 transition">
                                                <div className="flex-1">
                                                    <p className="text-sm font-semibold text-[#2e1a47]">{mod.Topik || mod.ID_Kompetensi}</p>
                                                    <p className="text-xs text-gray-400 mt-0.5">{mod.Tipe} • KKM: {kkm}</p>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    {isPassed && <span className="text-xs text-green-600 font-bold">Lulus</span>}
                                                    {isFailed && <span className="text-xs text-red-500 font-bold">Belum Lulus</span>}
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        max="100"
                                                        step="1"
                                                        value={val}
                                                        onChange={e => setManualScores(prev => ({ ...prev, [key]: e.target.value }))}
                                                        placeholder="—"
                                                        className={`w-20 text-center px-2 py-1.5 border-2 rounded-xl text-sm font-bold outline-none transition ${
                                                            isPassed ? 'border-green-400 bg-green-50 text-green-700' :
                                                            isFailed ? 'border-red-300 bg-red-50 text-red-600' :
                                                            'border-gray-200 focus:border-[#652f8e]'
                                                        }`}
                                                    />
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>

                            {/* Footer */}
                            <div className="p-4 border-t border-gray-100 flex justify-between items-center">
                                <p className="text-xs text-gray-400">Kolom kosong tidak akan mengubah nilai yang ada.</p>
                                <button
                                    onClick={handleManualSave}
                                    disabled={manualSaving}
                                    className="flex items-center gap-2 px-5 py-2.5 bg-[#652f8e] text-white rounded-xl text-sm font-bold hover:bg-[#502570] transition disabled:opacity-50"
                                >
                                    {manualSaving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                                    Simpan Nilai
                                </button>
                            </div>
                        </>
                    )}
                </div>
            </div>
        );
    };

    // Hapus satu dokumen siswa berdasarkan ID
    const handleDeleteStudent = async (student) => {
        const label = student.nama && student.nama !== '#N/A' ? student.nama : (student.kode_redeem || student.id);
        
        const { isConfirmed } = await showAlert.confirmDanger(
            'Hapus Data Siswa',
            `Hapus data nilai "${label}" dari sistem?<br/>Semua data nilai siswa ini akan terhapus permanen.`
        );
        
        if (!isConfirmed) return;

        try {
            await deleteDoc(doc(db, "assessment_rekap_v2", student.id));
            setStudents(prev => prev.filter(s => s.id !== student.id));
            setEmptyCount(prev => (!student.nama || student.nama === '#N/A') ? Math.max(0, prev - 1) : prev);
            if (selectedStudent?.id === student.id) setSelectedStudent(null);
        } catch (err) {
            console.error("Failed to delete student:", err);
            showAlert.error("Gagal", "Gagal menghapus: " + err.message);
        }
    };

    // Filtered students — gunakan searchResults jika mode search aktif
    const filteredStudents = isSearchMode ? searchResults : students.filter(s => {
        const term = searchTerm.toLowerCase();
        return (
            (s.nama || '').toLowerCase().includes(term) ||
            (s.kode_redeem || '').toLowerCase().includes(term) ||
            (s.kode_kelas || '').toLowerCase().includes(term)
        );
    });

    // Search langsung ke Firestore
    const handleSearch = async () => {
        const term = searchTerm.trim();
        if (!term) {
            setIsSearchMode(false);
            setSearchResults([]);
            return;
        }
        setSearching(true);
        setIsSearchMode(true);
        try {
            const results = new Map();

            // 1. Exact match kode_redeem
            const qRedeem = query(
                collection(db, 'assessment_rekap_v2'),
                where('kode_redeem', '==', term.toUpperCase())
            );
            const snapRedeem = await getDocs(qRedeem);
            snapRedeem.docs.forEach(d => results.set(d.id, { id: d.id, ...d.data() }));

            // 2. Prefix match nama (case-sensitive, Firestore limitation)
            const qNama = query(
                collection(db, 'assessment_rekap_v2'),
                where('nama', '>=', term.toUpperCase()),
                where('nama', '<=', term.toUpperCase() + '\uf8ff'),
                limit(20)
            );
            const snapNama = await getDocs(qNama);
            snapNama.docs.forEach(d => results.set(d.id, { id: d.id, ...d.data() }));

            // 3. Exact match kode_kelas
            const qKelas = query(
                collection(db, 'assessment_rekap_v2'),
                where('kode_kelas', '==', term.toUpperCase()),
                limit(20)
            );
            const snapKelas = await getDocs(qKelas);
            snapKelas.docs.forEach(d => results.set(d.id, { id: d.id, ...d.data() }));

            setSearchResults([...results.values()]);
        } catch (err) {
            console.error('Search error:', err);
        } finally {
            setSearching(false);
        }
    };

    const handleResetSearch = () => {
        setSearchTerm('');
        setIsSearchMode(false);
        setSearchResults([]);
    };

    // Get score summary
    const getScoreSummary = (scores) => {
        if (!scores || Object.keys(scores).length === 0) return { total: 0, passed: 0 };
        const keys = Object.keys(scores);
        const passed = keys.filter(k => scores[k]?.status === 'Lulus').length;
        return { total: keys.length, passed };
    };

    // Handle edit score
    const handleEditScore = async (studentId, scoreKey) => {
        if (!newScore || isNaN(Number(newScore))) {
            showAlert.error("Validasi Gagal", "Masukkan nilai yang valid!");
            return;
        }
        setSaving(true);
        try {
            const docRef = doc(db, "assessment_rekap_v2", studentId);
            const allStudents = [...students, ...searchResults];
            const student = allStudents.find(s => s.id === studentId);
            const updatedScores = { ...student.scores };

            // Hitung ulang status berdasarkan KKM
            // KKM diambil dari data score yang tersimpan, atau default 70
            const numScore = Number(newScore);
            const kkm = updatedScores[scoreKey]?.kkm || 70;
            const newStatus = numScore >= kkm ? 'Lulus' : 'Belum Lulus';

            // Update score value + recalculate status
            updatedScores[scoreKey] = {
                ...updatedScores[scoreKey],
                score: numScore,
                status: newStatus,          // ← Status dihitung ulang otomatis
                last_edited_by: 'admin',
                last_edited_at: new Date().toISOString()
            };

            await updateDoc(docRef, { scores: updatedScores });

            // Update local state
            setStudents(prev => prev.map(s =>
                s.id === studentId
                    ? { ...s, scores: updatedScores }
                    : s
            ));

            if (selectedStudent?.id === studentId) {
                setSelectedStudent(prev => ({ ...prev, scores: updatedScores }));
            }

            setEditingScore(null);
            setNewScore('');
            showAlert.success("Berhasil", "Nilai berhasil diupdate!");
        } catch (err) {
            console.error("Failed to update score:", err);
            showAlert.error("Gagal", "Gagal update nilai: " + err.message);
        } finally {
            setSaving(false);
        }
    };

    // Handle delete score
    const handleDeleteScore = async (studentId, scoreKey) => {
        const { isConfirmed } = await showAlert.confirmDanger(
            'Hapus Nilai Ujian',
            `Hapus nilai "${scoreKey}"?<br/>Ini akan menghapus data dari Firestore.`
        );
        
        if (!isConfirmed) return;

        setSaving(true);
        try {
            const docRef = doc(db, "assessment_rekap_v2", studentId);
            const allStudents = [...students, ...searchResults];
            const student = allStudents.find(s => s.id === studentId);
            const updatedScores = { ...student.scores };

            delete updatedScores[scoreKey];

            await updateDoc(docRef, { scores: updatedScores });

            // Update local state
            setStudents(prev => prev.map(s =>
                s.id === studentId
                    ? { ...s, scores: updatedScores }
                    : s
            ));

            if (selectedStudent?.id === studentId) {
                setSelectedStudent(prev => ({ ...prev, scores: updatedScores }));
            }

            showAlert.success("Berhasil", "Nilai berhasil dihapus!");
        } catch (err) {
            console.error("Failed to delete score:", err);
            showAlert.error("Gagal", "Gagal hapus nilai: " + err.message);
        } finally {
            setSaving(false);
        }
    };

    // Detail Modal
    const renderDetailModal = () => {
        if (!selectedStudent) return null;

        const scores = selectedStudent.scores || {};
        const scoreKeys = Object.keys(scores).sort();

        return (
            <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col">
                    {/* Header */}
                    <div className="bg-gradient-to-r from-[#652f8e] to-[#2e1a47] p-6 text-white">
                        <div className="flex justify-between items-start">
                            <div>
                                <h2 className="text-xl font-bold">{selectedStudent.nama || 'Siswa'}</h2>
                                <p className="text-white/80 text-sm mt-1">
                                    {selectedStudent.kode_redeem} • {selectedStudent.kode_kelas || '-'}
                                </p>
                            </div>
                            <button
                                onClick={() => setSelectedStudent(null)}
                                className="p-2 hover:bg-white/20 rounded-xl transition"
                            >
                                <X size={20} />
                            </button>
                        </div>
                    </div>

                    {/* Content */}
                    <div className="flex-1 overflow-y-auto p-6">
                        {scoreKeys.length === 0 ? (
                            <div className="text-center py-12 text-gray-400">
                                <GraduationCap size={48} className="mx-auto mb-4 opacity-50" />
                                <p>Belum ada data nilai</p>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {scoreKeys.map(key => {
                                    const data = scores[key];
                                    const isEditing = editingScore === key;

                                    return (
                                        <div key={key} className="border border-gray-200 rounded-xl p-4 hover:shadow-md transition">
                                            <div className="flex justify-between items-start mb-2">
                                                <div>
                                                    <h4 className="font-bold text-[#2e1a47]">{key}</h4>
                                                    <p className="text-xs text-gray-400 mt-0.5">
                                                        Attempt: {data.attempts || 1} • Status: <span className={data.status === 'Lulus' ? 'text-green-600' : 'text-red-500'}>{data.status || '-'}</span>
                                                    </p>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    {isEditing ? (
                                                        <>
                                                            <input
                                                                type="number"
                                                                value={newScore}
                                                                onChange={(e) => setNewScore(e.target.value)}
                                                                className="w-20 px-2 py-1 border rounded text-center"
                                                                placeholder="Nilai"
                                                                autoFocus
                                                            />
                                                            <button
                                                                onClick={() => handleEditScore(selectedStudent.id, key)}
                                                                disabled={saving}
                                                                className="px-3 py-1 bg-green-500 text-white text-sm rounded hover:bg-green-600 disabled:opacity-50"
                                                            >
                                                                {saving ? <Loader2 size={14} className="animate-spin" /> : 'Simpan'}
                                                            </button>
                                                            <button
                                                                onClick={() => { setEditingScore(null); setNewScore(''); }}
                                                                className="px-2 py-1 text-gray-500 text-sm hover:bg-gray-100 rounded"
                                                            >
                                                                Batal
                                                            </button>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <span className={`text-2xl font-bold ${data.status === 'Lulus' ? 'text-green-600' : 'text-red-500'}`}>
                                                                {data.score ?? '-'}
                                                            </span>
                                                            <button
                                                                onClick={() => { setEditingScore(key); setNewScore(String(data.score || '')); }}
                                                                className="p-1.5 text-gray-400 hover:text-blue-500 hover:bg-blue-50 rounded transition"
                                                                title="Edit nilai"
                                                            >
                                                                <Edit3 size={16} />
                                                            </button>
                                                            <button
                                                                onClick={() => handleDeleteScore(selectedStudent.id, key)}
                                                                className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded transition"
                                                                title="Hapus nilai"
                                                            >
                                                                <Trash2 size={16} />
                                                            </button>
                                                        </>
                                                    )}
                                                </div>
                                            </div>
                                            {data.timestamp && (
                                                <p className="text-xs text-gray-400">
                                                    Terakhir: {new Date(data.timestamp).toLocaleString('id-ID')}
                                                </p>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        );
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center h-64">
                <Loader2 size={32} className="animate-spin text-[#652f8e]" />
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-[#2e1a47] flex items-center gap-3">
                        <GraduationCap className="text-[#652f8e]" />
                        Nilai Siswa
                    </h1>
                    <p className="text-gray-500 text-sm mt-1">
                        Lihat dan kelola nilai assessment siswa
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        onClick={() => setShowManualEntry(true)}
                        className="flex items-center gap-2 px-4 py-2 bg-[#652f8e] text-white rounded-xl hover:bg-[#502570] transition text-sm font-bold shadow-sm"
                    >
                        <PlusCircle size={16} />
                        Input Nilai Manual
                    </button>
                    <button
                        onClick={handleMergeDuplicates}
                        disabled={merging}
                        className="flex items-center gap-2 px-4 py-2 bg-blue-50 border border-blue-200 text-blue-600 rounded-xl hover:bg-blue-100 transition text-sm font-medium disabled:opacity-50"
                    >
                        {merging ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
                        Gabung Duplikat
                    </button>
                    <button
                        onClick={handleDeleteEmpty}
                        disabled={deleting}
                        className="flex items-center gap-2 px-4 py-2 bg-red-50 border border-red-200 text-red-600 rounded-xl hover:bg-red-100 transition text-sm font-medium disabled:opacity-50"
                    >
                        {deleting ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
                        Pindai Data Kosong
                    </button>
                    <button
                        onClick={fetchStudents}
                        className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 rounded-xl hover:bg-gray-50 transition text-sm font-medium"
                    >
                        <RefreshCw size={16} />
                        Refresh
                    </button>
                </div>
            </div>

            {/* Search */}
            <div className="bg-white rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-200 p-4">
                <div className="flex gap-2">
                    <div className="relative flex-1">
                        <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
                        <input
                            type="text"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                            placeholder="Cari nama, kode redeem, atau kode kelas..."
                            className="w-full pl-12 pr-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#652f8e]/20 focus:border-[#652f8e] outline-none transition"
                        />
                    </div>
                    <button
                        onClick={handleSearch}
                        disabled={searching}
                        className="flex items-center gap-2 px-4 py-3 bg-[#652f8e] text-white rounded-xl text-sm font-bold hover:bg-[#502570] transition disabled:opacity-50"
                    >
                        {searching ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
                        Cari
                    </button>
                    {isSearchMode && (
                        <button
                            onClick={handleResetSearch}
                            className="flex items-center gap-2 px-4 py-3 bg-gray-100 text-gray-600 rounded-xl text-sm font-bold hover:bg-gray-200 transition"
                        >
                            <X size={16} /> Reset
                        </button>
                    )}
                </div>
                {isSearchMode && (
                    <p className="text-xs text-purple-600 mt-2 font-medium">
                        🔍 Menampilkan {searchResults.length} hasil pencarian untuk "{searchTerm}". Klik Reset untuk kembali ke list.
                    </p>
                )}
            </div>

            {/* Table */}
            <div className="bg-white rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-200 overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead className="bg-gray-50 border-b border-gray-200">
                            <tr>
                                <th className="px-4 py-3 text-left font-semibold text-gray-600">Nama</th>
                                <th className="px-4 py-3 text-left font-semibold text-gray-600">Kode Redeem</th>
                                <th className="px-4 py-3 text-left font-semibold text-gray-600">Kelas</th>
                                <th className="px-4 py-3 text-center font-semibold text-gray-600">Modul</th>
                                <th className="px-4 py-3 text-center font-semibold text-gray-600">Lulus</th>
                                <th className="px-4 py-3 text-center font-semibold text-gray-600">Aksi</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {filteredStudents.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="px-4 py-12 text-center text-gray-400">
                                        Tidak ada data siswa atau hasil pencarian tidak ditemukan.
                                    </td>
                                </tr>
                            ) : (
                                filteredStudents.map((student) => {
                                    const summary = getScoreSummary(student.scores);
                                    return (
                                        <tr key={student.id} className="hover:bg-gray-50 transition">
                                            <td className="px-4 py-3 font-medium text-gray-900">{student.nama || '-'}</td>
                                            <td className="px-4 py-3 font-mono text-xs text-gray-600">{student.kode_redeem || '-'}</td>
                                            <td className="px-4 py-3">
                                                <span className="px-2 py-0.5 bg-purple-100 text-purple-700 text-xs rounded font-medium">
                                                    {student.kode_kelas || '-'}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3 text-center font-bold">{summary.total}</td>
                                            <td className="px-4 py-3 text-center">
                                                <span className="px-2 py-0.5 bg-green-100 text-green-700 text-xs rounded font-bold">
                                                    {summary.passed}/{summary.total}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3 text-center">
                                                <div className="flex items-center justify-center gap-2">
                                                    <button
                                                        onClick={() => setSelectedStudent(student)}
                                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#652f8e] text-white text-xs font-bold rounded-xl hover:bg-[#502570] transition"
                                                    >
                                                        <Eye size={14} />
                                                        Detail
                                                    </button>
                                                    <button
                                                        onClick={() => handleDeleteStudent(student)}
                                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-red-50 border border-red-200 text-red-600 text-xs font-bold rounded-xl hover:bg-red-100 transition"
                                                        title="Hapus data nilai siswa ini"
                                                    >
                                                        <Trash2 size={14} />
                                                        Hapus
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Load More Button */}
                {hasMore && filteredStudents.length > 0 && (
                    <div className="flex justify-center mt-4 pt-2 pb-6">
                        <button 
                            onClick={loadMore} 
                            disabled={loadingMore}
                            className="flex items-center gap-2 px-8 py-3 bg-white border border-gray-100 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] rounded-2xl text-sm font-bold text-[#652f8e] hover:bg-purple-50 hover:scale-[1.02] active:scale-95 transition-all disabled:opacity-50"
                        >
                            {loadingMore ? (
                                <><Loader2 size={16} className="animate-spin" /> Memuat data...</>
                            ) : (
                                <><ChevronDown size={16} /> Muat {ITEMS_PER_PAGE} Data Berikutnya</>
                            )}
                        </button>
                    </div>
                )}
            </div>

            {/* Custom Confirm Dialog (Removed, using SweetAlert instead) */}

            {/* Manual Entry Modal */}
            {renderManualEntryModal()}

            {/* Detail Modal */}
            {renderDetailModal()}
        </div>
    );
}
