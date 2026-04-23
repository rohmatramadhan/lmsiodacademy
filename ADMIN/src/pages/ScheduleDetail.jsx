import { useState, useEffect } from 'react';
import { collection, doc, getDoc, updateDoc, setDoc, query, where, getDocs } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { 
    CalendarDays, Users, Clock, ArrowLeft, ArrowRight,
    UsersRound, Plus, Edit2, Trash2, Save, X, Loader2,
    CheckCircle2, XCircle, Minus, ClipboardList, Search, ChevronLeft, ChevronRight, AlertTriangle, FileSpreadsheet
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { motion, AnimatePresence } from 'framer-motion';
import { showAlert } from '../utils/swal';

export default function ScheduleDetail() {
    const { collectionId, batchId, tab } = useParams();
    const navigate = useNavigate();
    const location = useLocation();
    const { user } = useAuth();

    const [selectedBatch, setSelectedBatch] = useState(null);
    const [loading, setLoading] = useState(true);
    const [fetchError, setFetchError] = useState(null);

    // Tab state (schedules / attendance / matrix)
    const activeTab = tab || 'schedules';
    
    const setActiveTab = (tabValue) => {
        navigate(`/schedules/${collectionId}/${batchId}/${tabValue}`, { replace: true });
    };
    
    // Details
    const [sessions, setSessions] = useState([]);

    // Attendance State
    const [attendanceData, setAttendanceData] = useState([]);
    const [loadingAttendance, setLoadingAttendance] = useState(false);
    const [selectedSessionAttendance, setSelectedSessionAttendance] = useState(null);

    // Matrix State
    const [students, setStudents] = useState([]);
    const [loadingStudents, setLoadingStudents] = useState(false);
    const [matrixSearch, setMatrixSearch] = useState('');
    const [matrixPage, setMatrixPage] = useState(1);
    const MATRIX_PER_PAGE = 20;

    // Editing State
    const [editMode, setEditMode] = useState(false);
    const [editingSessions, setEditingSessions] = useState([]);
    const [isSaving, setIsSaving] = useState(false);

    // Cancel State
    const [showCancelModal, setShowCancelModal] = useState(false);
    const [cancelConfirmation, setCancelConfirmation] = useState('');
    const [recommendedClasses, setRecommendedClasses] = useState([]);
    const [selectedRecommendations, setSelectedRecommendations] = useState([]);
    const [isCancelling, setIsCancelling] = useState(false);
    const [cancelLoadingMsg, setCancelLoadingMsg] = useState(''); // pesan progress di popup
    const [webhookUrl, setWebhookUrl] = useState('https://ioda.app.n8n.cloud/webhook/batal-kelas'); // Fallback sementara
    const [isFetchingRecommendations, setIsFetchingRecommendations] = useState(false);

    // Auto-refresh timer constraint
    const [currentTime, setCurrentTime] = useState(new Date());

    const fetchRecommendationsForCancel = async () => {
        if (!selectedBatch) return;
        setIsFetchingRecommendations(true);
        setShowCancelModal(true);
        try {
            const colRef = collection(db, selectedBatch._collection);
            const qRef = query(colRef, where("Program", "==", selectedBatch.Program));
            const snap = await getDocs(qRef);
            
            const options = [];
            snap.forEach(d => {
                const data = d.data();
                // Avoid current class and cancelled classes
                if (data.Kode_Kelas !== selectedBatch.Kode_Kelas && data.status !== 'CANCEL') {
                    // Cek jika kelas dimulai di masa depan (sesi 1 > hari ini)
                    if (data.sessions && data.sessions.length > 0) {
                         const firstSesi = data.sessions[0].tanggal;
                         const today = new Date().toISOString().split('T')[0];
                         if (firstSesi >= today) {
                             options.push({ id: d.id, ...data });
                         }
                    }
                }
            });
            setRecommendedClasses(options);
        } catch (err) {
            console.error("Error fetching recommendations:", err);
            showAlert.error("Gagal", "Gagal mengambil rekomendasi kelas pengganti.");
        } finally {
            setIsFetchingRecommendations(false);
        }
    };

    const toggleRecommendation = (kode_kelas) => {
        if (selectedRecommendations.includes(kode_kelas)) {
            setSelectedRecommendations(selectedRecommendations.filter(k => k !== kode_kelas));
        } else {
            setSelectedRecommendations([...selectedRecommendations, kode_kelas]);
        }
    };

    const handleExecuteCancel = async () => {
        if (cancelConfirmation !== selectedBatch.Kode_Kelas) {
            showAlert.error("Validasi Gagal", "Kode kelas tidak cocok. Silakan ketik ulang kode kelas yang benar.");
            return;
        }
        setIsCancelling(true);
        try {
            // ── STEP 0: Fetch data siswa dari Firestore ─────────────────────
            setCancelLoadingMsg('ðŸ“‹ Menyiapkan daftar siswa...');
            let dataSiswaFirestore = [];
            try {
                const colName = "users_" + (selectedBatch.Program || 'bootcamp').toLowerCase();
                const q = query(
                    collection(db, colName), 
                    where("Kode_Kelas", "==", selectedBatch.Kode_Kelas)
                );
                const snap = await getDocs(q);
                dataSiswaFirestore = snap.docs.map(doc => ({
                    id: doc.id,
                    Nama_Peserta: doc.data().Nama_Peserta || doc.data().Nama_Mentor || '',
                    Email: doc.data().Email || '',
                    No_WA: doc.data().No_WA || '',
                    Kode_Redeem: doc.data().Kode_Redeem || '',
                }));
            } catch(fetchErr) {
                console.warn('Gagal fetch data siswa dari firestore sebelum cancel', fetchErr);
            }

            // ── STEP 1: Lookup Link Grup WA dari Sheet Config via GAS ───────
            // GAS bisa baca Google Sheet, React tidak bisa langsung.
            // Ini pakai mode biasa (bukan no-cors) karena kita butuh respons balik.
            setCancelLoadingMsg('ðŸ”— Mengambil link grup WhatsApp kelas pengganti...');
            let rekomendasiEnriched = selectedRecommendations.map(k => ({ kode_kelas: k, link_grup: '' }));
            if (selectedRecommendations.length > 0) {
                try {
                    const gasLinkGrupRes = await fetch(webhookUrl, {
                        method:  'POST',
                        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                        body: JSON.stringify({
                            action: 'get-link-grup',
                            kode_kelas_list: selectedRecommendations
                        })
                    });
                    if (gasLinkGrupRes.ok) {
                        const gasJson = await gasLinkGrupRes.json();
                        if (gasJson.success && Array.isArray(gasJson.data)) {
                            rekomendasiEnriched = gasJson.data;
                            console.log('Link grup berhasil diambil:', rekomendasiEnriched);
                        }
                    }
                } catch(lgErr) {
                    console.warn('Gagal ambil link grup dari GAS, lanjut tanpa link:', lgErr);
                }
            }

            // ── STEP 2: Update status & rekomendasi ke Firestore ────────────
            setCancelLoadingMsg('Menyimpan ke database...');
            const docRef = doc(db, selectedBatch._collection, selectedBatch.id);
            await updateDoc(docRef, { 
                status: 'CANCEL', 
                last_updated: new Date().toISOString(),
                rekomendasi_cancel: rekomendasiEnriched // Array of {kode_kelas, link_grup}
            });
            
            // ── STEP 3: Blast notifikasi WA & Email via GAS ─────────────────
            setCancelLoadingMsg('Mengirim notifikasi ke peserta...');
            const payload = {
                action:           'cancel-class',
                kode_kelas_batal: selectedBatch.Kode_Kelas,
                program:          selectedBatch.Program,
                judul_kelas:      selectedBatch.Judul_Kelas,
                rekomendasi:      rekomendasiEnriched.map(r => r.kode_kelas), // array kode saja untuk template teks
                data_siswa:       dataSiswaFirestore,
                timestamp:        new Date().toISOString()
            };

            console.log('Mengirim payload ke GAS:', JSON.stringify(payload));
            console.log('URL tujuan:', webhookUrl);
            
            try {
                await fetch(webhookUrl, {
                    method:  'POST',
                    mode:    'no-cors',
                    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                    body:    JSON.stringify(payload)
                });
                console.log('Fetch ke GAS selesai dikirim (no-cors = tidak ada balasan)');
            } catch(webhookErr) {
                console.error('GAS webhook trigger gagal:', webhookErr);
            }

            setSelectedBatch(prev => ({...prev, status: 'CANCEL'}));
            setShowCancelModal(false);
            showAlert.success("Berhasil", "Kelas berhasil dibatalkan dan GAS telah dipicu untuk memproses notifikasi.");
        } catch (err) {
            console.error(err);
            showAlert.error("Gagal", "Gagal membatalkan kelas: " + err.message);
        } finally {
            setIsCancelling(false);
            setCancelConfirmation('');
        }
    };

    // ================================================================
    // UNDO CANCEL — Hanya untuk keperluan testing / koreksi admin
    // Mengembalikan status kelas dari CANCEL â†’ AKTIF
    // ================================================================
    const [isUndoing, setIsUndoing] = useState(false);

    const handleUndoCancel = async () => {
        const { isConfirmed } = await showAlert.confirmAction(
            'Aktifkan Kembali Kelas?',
            `Aktifkan kembali kelas "<strong>${selectedBatch.Kode_Kelas}</strong>"? Status akan kembali ke AKTIF.`,
            'Ya, Aktifkan'
        );
        if (!isConfirmed) return;
        setIsUndoing(true);
        try {
            const docRef = doc(db, selectedBatch._collection, selectedBatch.id);
            await updateDoc(docRef, { status: 'AKTIF', last_updated: new Date().toISOString() });
            setSelectedBatch(prev => ({ ...prev, status: 'AKTIF' }));
            showAlert.success("Berhasil", 'Kelas berhasil diaktifkan kembali.');
        } catch (err) {
            console.error(err);
            showAlert.error("Gagal", 'Gagal mengaktifkan kembali: ' + err.message);
        } finally {
            setIsUndoing(false);
        }
    };

    useEffect(() => {
        const timer = setInterval(() => setCurrentTime(new Date()), 60000); // 1 menit
        return () => clearInterval(timer);
    }, []);

    // Ambil URL GAS Web App dari Firestore system_config
    // Dokumen: system_config/n8n_webhooks â†’ field: batal_kelas
    // Jika Firestore tidak bisa diakses, gunakan URL fallback di atas
    useEffect(() => {
        const fetchWebhookConfig = async () => {
            try {
                const configRef = doc(db, 'system_config', 'n8n_webhooks');
                const configSnap = await getDoc(configRef);
                if (configSnap.exists() && configSnap.data().batal_kelas) {
                    setWebhookUrl(configSnap.data().batal_kelas);
                }
            } catch (err) {
                console.warn('Tidak bisa baca webhook config dari Firestore, pakai URL fallback:', err.message);
            }
        };
        fetchWebhookConfig();
    }, []);

    useEffect(() => {
        if (collectionId && batchId) {
            fetchBatchDetail();
        }
    }, [collectionId, batchId]);

    const fetchBatchDetail = async () => {
        setLoading(true);
        try {
            const docRef = doc(db, collectionId, batchId);
            const snap = await getDoc(docRef);
            if (snap.exists()) {
                const data = { id: snap.id, _collection: collectionId, ...snap.data() };
                setSelectedBatch(data);
                setSessions(data.sessions || []);
            } else {
                setFetchError("Data kelas tidak ditemukan.");
            }
        } catch (err) {
            console.error(err);
            setFetchError(err.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (!selectedBatch) return;
        setSessions(selectedBatch.sessions || []);
        // Copy to editing state
        setEditingSessions(selectedBatch.sessions ? JSON.parse(JSON.stringify(selectedBatch.sessions)) : []);
        setEditMode(false);
        setActiveTab('schedules');
        setSelectedSessionAttendance(null);

        // Auto-open cancel modal if routed from Schedules (Batalkan button shortcut)
        if (location.state?.autoOpenCancel && selectedBatch.status !== 'CANCEL') {
            fetchRecommendationsForCancel();
            window.history.replaceState({}, document.title);
        }
    }, [selectedBatch, location.state]);

    useEffect(() => {
        if ((activeTab === 'attendance' || activeTab === 'matrix') && selectedBatch) {
            fetchAttendance();
        }
        if (activeTab === 'matrix' && selectedBatch && students.length === 0) {
            fetchStudents();
        }
    }, [activeTab, selectedBatch]);

    const fetchStudents = async () => {
        setLoadingStudents(true);
        try {
            const colName = "users_" + selectedBatch.Program.toLowerCase();
            const q = query(
                collection(db, colName), 
                where("Kode_Kelas", "==", selectedBatch.Kode_Kelas)
            );
            const snap = await getDocs(q);
            const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            
            // Sort by name
            data.sort((a,b) => {
                const nameA = a.Nama_Peserta || a.name || "";
                const nameB = b.Nama_Peserta || b.name || "";
                return nameA.localeCompare(nameB);
            });
            
            setStudents(data);
        } catch (err) {
            console.error("Error fetching students:", err);
        } finally {
            setLoadingStudents(false);
        }
    };

    const fetchAttendance = async () => {
        if (!selectedBatch) return;
        setLoadingAttendance(true);
        try {
            const colName = "presensi_" + selectedBatch.Program.toLowerCase();
            const docId = `${selectedBatch.Kode_Basis}_${selectedBatch.Kode_Kelas}`;
            const presensiRef = doc(db, colName, docId);
            const snap = await getDoc(presensiRef);
            
            let data = [];
            if (snap.exists() && snap.data().sessions) {
                data = Object.values(snap.data().sessions);
            }
            setAttendanceData(data);
        } catch (err) {
            console.error("Error fetching attendance:", err);
        } finally {
            setLoadingAttendance(false);
        }
    };

    const handleOverrideChange = async (sesi, value) => {
        const colName = "presensi_" + selectedBatch.Program.toLowerCase();
        const docId = `${selectedBatch.Kode_Basis}_${selectedBatch.Kode_Kelas}`;
        const presensiRef = doc(db, colName, docId);
        
        try {
            const updatePayload = {
                Kode_Basis: selectedBatch.Kode_Basis,
                Kode_Kelas: selectedBatch.Kode_Kelas,
                Program: selectedBatch.Program,
                sessions: {
                    [sesi.sesi_ke]: {
                        sesi_ke: sesi.sesi_ke,
                        label: sesi.label,
                        tanggal: sesi.tanggal,
                        manual_override: value === 'AUTO' ? null : value
                    }
                }
            };

            if (value === 'OPEN') {
                updatePayload.sessions[sesi.sesi_ke].expires_at = new Date(new Date().getTime() + 60 * 60 * 1000).toISOString();
            } else {
                updatePayload.sessions[sesi.sesi_ke].expires_at = null;
            }

            await setDoc(presensiRef, updatePayload, { merge: true });
            
            fetchAttendance();
        } catch (err) {
            console.error(err);
            showAlert.error("Gagal", "Gagal mengubah status presensi: " + err.message);
        }
    };

    const handleSave = async () => {
        if (!selectedBatch) return;
        setIsSaving(true);
        try {
            const docRef = doc(db, selectedBatch._collection, selectedBatch.id);
            const sortedSessions = [...editingSessions].sort((a, b) => Number(a.sesi_ke) - Number(b.sesi_ke));
            
            sortedSessions.forEach((s, idx) => {
                s.sesi_ke = idx + 1;
            });

            await updateDoc(docRef, { 
                sessions: sortedSessions,
                Total_Sesi: sortedSessions.length,
                // ✅ Auto-compute Tanggal_Sesi_Terakhir dari sesi terakhir
                Tanggal_Sesi_Terakhir: sortedSessions[sortedSessions.length - 1]?.tanggal || '',
                last_updated: new Date().toISOString()
            });

            setSessions(sortedSessions);
            setSelectedBatch(prev => ({
                ...prev,
                sessions: sortedSessions,
                Total_Sesi: sortedSessions.length
            }));
            
            setEditMode(false);
            showAlert.success("Berhasil", "Jadwal sukses disimpan!");
        } catch (err) {
            console.error(err);
            showAlert.error("Gagal", "Gagal menyimpan jadwal: " + err.message);
        } finally {
            setIsSaving(false);
        }
    };

    const addSessionRow = () => {
        setEditingSessions([
            ...editingSessions,
            {
                sesi_ke: editingSessions.length + 1,
                label: `Sesi ${editingSessions.length + 1}`,
                tanggal: "",
                jam_mulai: "19:00",
                jam_selesai: "21:00"
            }
        ]);
    };

    const deleteSessionRow = (index) => {
        const updated = [...editingSessions];
        updated.splice(index, 1);
        setEditingSessions(updated);
    };

    const handleSessionChange = (index, field, value) => {
        const updated = [...editingSessions];
        updated[index][field] = value;
        setEditingSessions(updated);
    };

    const renderSchedulesTable = () => {
        const activeData = editMode ? editingSessions : sessions;

        return (
            <div className="space-y-6">
                <div className="flex justify-between items-center px-1">
                    <div className="flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-violet-500 shadow-[0_0_8px_rgba(139,92,246,0.5)]"></div>
                        <h3 className="text-[10px] font-black text-gray-800 uppercase tracking-widest">Detail Sesi Pembelajaran</h3>
                    </div>
                    {!editMode ? (
                        <button 
                            onClick={() => setEditMode(true)}
                            className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-100 text-gray-600 font-black text-[10px] uppercase tracking-wider rounded-xl hover:bg-gray-50 transition-all shadow-sm"
                        >
                            <Edit2 size={12}/> Edit Jadwal
                        </button>
                    ) : (
                        <div className="flex items-center gap-2">
                            <button 
                                onClick={() => setEditMode(false)}
                                className="px-4 py-2 text-gray-400 font-black text-[10px] uppercase tracking-wider hover:text-gray-600 transition-all"
                            >
                                Batal
                            </button>
                            <button 
                                onClick={handleSave}
                                disabled={isSaving}
                                className="flex items-center gap-2 px-5 py-2 bg-emerald-600 text-white font-black text-[10px] uppercase tracking-wider rounded-xl hover:bg-emerald-700 transition-all shadow-lg shadow-emerald-200 disabled:opacity-50"
                            >
                                {isSaving ? <Loader2 size={12} className="animate-spin"/> : <Save size={12}/>}
                                Simpan Perubahan
                            </button>
                        </div>
                    )}
                </div>

                {activeData.length === 0 && !editMode ? (
                    <div className="p-20 text-center space-y-4 bg-white rounded-[2rem] border border-gray-100 shadow-[0px_12px_32px_rgba(0,0,0,0.04)]">
                        <CalendarDays className="w-12 h-12 text-gray-100 mx-auto" />
                        <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Belum ada sesi terjadwal</p>
                    </div>
                ) : (
                    <div className="bg-white rounded-[2rem] border border-gray-100 overflow-hidden shadow-[0px_12px_32px_rgba(0,0,0,0.04)]">
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-separate border-spacing-0">
                                <thead>
                                    <tr className="bg-gray-50/50 border-b border-gray-100 text-[9px] text-[#652f8e] uppercase font-black tracking-widest whitespace-nowrap">
                                        <th className="px-6 py-4 w-20 text-center">Sesi</th>
                                        <th className="px-6 py-4">Topik / Label Materi</th>
                                        <th className="px-6 py-4">Tanggal Pelaksanaan</th>
                                        <th className="px-6 py-4 text-center">Waktu Mulai</th>
                                        <th className="px-6 py-4 text-center">Waktu Selesai</th>
                                        {editMode && <th className="px-6 py-4 text-center w-20">Aksi</th>}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-50">
                                    {activeData.map((sesi, i) => (
                                        <tr key={i} className="group hover:bg-violet-50/30 transition-all">
                                            <td className="px-6 py-4 text-center">
                                                <div className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-violet-50 text-violet-600 text-[10px] font-black border border-violet-100 shadow-inner">
                                                    {sesi.sesi_ke || i + 1}
                                                </div>
                                            </td>
                                            <td className="px-6 py-4">
                                                {editMode ? (
                                                    <input 
                                                        value={sesi.label || ''} 
                                                        onChange={(e) => handleSessionChange(i, 'label', e.target.value)}
                                                        className="w-full bg-gray-50 border border-gray-100 rounded-xl px-4 py-2 text-[11px] font-bold text-gray-800 focus:ring-2 focus:ring-violet-500/20 outline-none transition-all"
                                                        placeholder="Contoh: Pengenalan Dasar..."
                                                    />
                                                ) : (
                                                    <span className="text-[11px] font-black text-gray-900 uppercase tracking-tight">{sesi.label || "Tanpa Label"}</span>
                                                )}
                                            </td>
                                            <td className="px-6 py-4">
                                                {editMode ? (
                                                    <input 
                                                        type="date"
                                                        value={sesi.tanggal || ''} 
                                                        onChange={(e) => handleSessionChange(i, 'tanggal', e.target.value)}
                                                        className="w-full bg-gray-50 border border-gray-100 rounded-xl px-4 py-2 text-[11px] font-mono text-gray-800 focus:ring-2 focus:ring-violet-500/20 outline-none transition-all"
                                                    />
                                                ) : (
                                                    <div className="flex items-center gap-2">
                                                        <CalendarDays size={12} className="text-gray-300" />
                                                        <span className="text-[10px] font-bold text-gray-500 uppercase tracking-tight">{formatDateFull(sesi.tanggal)}</span>
                                                    </div>
                                                )}
                                            </td>
                                            <td className="px-6 py-4 text-center">
                                                {editMode ? (
                                                    <input 
                                                        type="time"
                                                        value={sesi.jam_mulai || ''} 
                                                        onChange={(e) => handleSessionChange(i, 'jam_mulai', e.target.value)}
                                                        className="w-24 bg-gray-50 border border-gray-100 rounded-xl px-3 py-2 text-[11px] font-mono text-gray-800 focus:ring-2 focus:ring-violet-500/20 outline-none transition-all mx-auto block"
                                                    />
                                                ) : (
                                                    <span className="inline-block text-[10px] font-black bg-gray-100 text-gray-600 px-3 py-1 rounded-lg border border-gray-200 font-mono">{sesi.jam_mulai || "--:--"}</span>
                                                )}
                                            </td>
                                            <td className="px-6 py-4 text-center">
                                                {editMode ? (
                                                    <input 
                                                        type="time"
                                                        value={sesi.jam_selesai || ''} 
                                                        onChange={(e) => handleSessionChange(i, 'jam_selesai', e.target.value)}
                                                        className="w-24 bg-gray-50 border border-gray-100 rounded-xl px-3 py-2 text-[11px] font-mono text-gray-800 focus:ring-2 focus:ring-violet-500/20 outline-none transition-all mx-auto block"
                                                    />
                                                ) : (
                                                    <span className="inline-block text-[10px] font-black bg-gray-100 text-gray-600 px-3 py-1 rounded-lg border border-gray-200 font-mono">{sesi.jam_selesai || "--:--"}</span>
                                                )}
                                            </td>
                                            {editMode && (
                                                <td className="px-6 py-4 text-center">
                                                    <button 
                                                        onClick={() => deleteSessionRow(i)}
                                                        className="p-2 text-red-300 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all"
                                                    >
                                                        <Trash2 size={14}/>
                                                    </button>
                                                </td>
                                            )}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        
                        {editMode && (
                            <div className="p-4 bg-gray-50/50 border-t border-gray-100">
                                <button 
                                    onClick={addSessionRow}
                                    className="flex items-center gap-2 px-4 py-3 text-violet-600 hover:bg-violet-100/50 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all w-full justify-center border-2 border-dashed border-violet-100"
                                >
                                    <Plus size={14}/> Tambah Sesi Pembelajaran Baru
                                </button>
                            </div>
                        )}
                    </div>
                )}
            </div>
        );
    };

    const formatDateFull = (dateStr) => {
        if (!dateStr) return "-";
        const parts = dateStr.split('-');
        if (parts.length === 3) {
            const d = new Date(parts[0], parts[1] - 1, parts[2]);
            return d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
        }
        return dateStr;
    };

    const renderAttendance = () => {
        if (loadingAttendance) {
            return (
                <div className="p-20 text-center space-y-4">
                    <Loader2 size={32} className="animate-spin text-violet-600 mx-auto" />
                    <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Sinkronisasi Presensi...</p>
                </div>
            );
        }

        if (selectedSessionAttendance) {
            const attDoc = attendanceData.find(a => String(a.sesi_ke) === String(selectedSessionAttendance.sesi_ke));
            const attendees = attDoc?.attendees || [];
            
            return (
                <div className="space-y-6">
                    <div className="flex items-center justify-between px-1">
                        <div className="flex items-center gap-4">
                            <button 
                                onClick={() => setSelectedSessionAttendance(null)}
                                className="w-10 h-10 rounded-xl bg-white border border-gray-100 text-gray-400 hover:text-violet-600 flex items-center justify-center transition-all shadow-sm"
                            >
                                <ArrowLeft size={18}/>
                            </button>
                            <div>
                                <h3 className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Daftar Kehadiran</h3>
                                <h2 className="text-sm font-black text-gray-900 uppercase tracking-tighter">
                                    Sesi {selectedSessionAttendance.sesi_ke}: {selectedSessionAttendance.label}
                                </h2>
                            </div>
                        </div>
                        <div className="px-4 py-2 bg-emerald-50 rounded-xl border border-emerald-100">
                            <span className="text-[10px] font-black text-emerald-600 uppercase tracking-wider">{attendees.length} Siswa Hadir</span>
                        </div>
                    </div>

                    <div className="bg-white rounded-[2rem] border border-gray-100 overflow-hidden shadow-[0px_12px_32px_rgba(0,0,0,0.04)]">
                        {attendees.length === 0 ? (
                            <div className="p-20 text-center space-y-4">
                                <UsersRound className="w-12 h-12 text-gray-100 mx-auto" />
                                <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Belum ada data kehadiran</p>
                            </div>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left border-separate border-spacing-0">
                                    <thead>
                                        <tr className="bg-gray-50/50 border-b border-gray-100 text-[9px] text-[#652f8e] uppercase font-black tracking-widest whitespace-nowrap">
                                            <th className="px-6 py-4 w-16 text-center">No</th>
                                            <th className="px-6 py-4">Nama Peserta</th>
                                            <th className="px-6 py-4">Kode Redeem</th>
                                            <th className="px-6 py-4 text-center">Status</th>
                                            <th className="px-6 py-4 text-right">Waktu Klaim (WIB)</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-50">
                                        {attendees.map((siswa, idx) => (
                                            <tr key={idx} className="group hover:bg-violet-50/30 transition-all">
                                                <td className="px-6 py-4 text-center">
                                                    <span className="text-[10px] font-black text-gray-300 group-hover:text-violet-400 transition-colors">{idx + 1}</span>
                                                </td>
                                                <td className="px-6 py-4">
                                                    <div className="flex items-center gap-3">
                                                        <div className="w-8 h-8 rounded-lg bg-gray-50 text-gray-400 flex items-center justify-center text-[10px] font-black border border-gray-100 shadow-inner group-hover:bg-violet-100 group-hover:text-violet-600 group-hover:border-violet-200 transition-all">
                                                            {(siswa.nama || "S").substring(0,1).toUpperCase()}
                                                        </div>
                                                        <span className="text-[11px] font-black text-gray-900 uppercase tracking-tight">{siswa.nama || "-"}</span>
                                                    </div>
                                                </td>
                                                <td className="px-6 py-4 font-mono text-[10px] text-gray-400 group-hover:text-violet-500 transition-colors">
                                                    {siswa.Kode_Redeem || "-"}
                                                </td>
                                                <td className="px-6 py-4 text-center">
                                                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[8px] font-black uppercase tracking-widest border ${siswa.status?.includes('Manual') ? 'bg-blue-50 text-blue-600 border-blue-100' : 'bg-emerald-50 text-emerald-600 border-emerald-100'}`}>
                                                        <div className={`w-1 h-1 rounded-full ${siswa.status?.includes('Manual') ? 'bg-blue-500' : 'bg-emerald-500'}`}></div>
                                                        {siswa.status}
                                                    </span>
                                                </td>
                                                <td className="px-6 py-4 text-right">
                                                    <span className="text-[10px] font-bold text-gray-400 flex items-center justify-end gap-1.5">
                                                        <Clock size={12} className="opacity-30" />
                                                        {new Date(siswa.waktu_absen).toLocaleString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                                                    </span>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
            );
        }

        return (
            <div className="space-y-6">
                <div className="flex items-center gap-2 px-1">
                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]"></div>
                    <h3 className="text-[10px] font-black text-gray-800 uppercase tracking-widest">Kontrol Akses Presensi Sesi</h3>
                </div>

                {sessions.length === 0 ? (
                    <div className="p-20 text-center space-y-4 bg-white rounded-[2rem] border border-gray-100 shadow-[0px_12px_32px_rgba(0,0,0,0.04)]">
                        <ClipboardList className="w-12 h-12 text-gray-100 mx-auto" />
                        <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Silakan buat jadwal sesi terlebih dahulu</p>
                    </div>
                ) : (
                    <div className="bg-white rounded-[2rem] border border-gray-100 overflow-hidden shadow-[0px_12px_32px_rgba(0,0,0,0.04)]">
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-separate border-spacing-0">
                                <thead>
                                    <tr className="bg-gray-50/50 border-b border-gray-100 text-[9px] text-[#652f8e] uppercase font-black tracking-widest whitespace-nowrap">
                                        <th className="px-6 py-4 w-20 text-center">Sesi</th>
                                        <th className="px-6 py-4">Waktu Pelaksanaan</th>
                                        <th className="px-6 py-4 text-center">Status</th>
                                        <th className="px-6 py-4 text-center">Peserta Hadir</th>
                                        <th className="px-6 py-4 text-center">Kontrol Presensi</th>
                                        <th className="px-6 py-4 text-right">Aksi</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-50">
                                    {sessions.map((sesi, idx) => {
                                        const attDoc = attendanceData.find(a => String(a.sesi_ke) === String(sesi.sesi_ke));
                                        const attendeesCount = attDoc?.attendees?.length || 0;

                                        const now = currentTime;
                                        const wibOpts = { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false };
                                        const parts = new Intl.DateTimeFormat('en-GB', wibOpts).formatToParts(now);
                                        const wib = {};
                                        parts.forEach(p => wib[p.type] = p.value);
                                        const currentYMD = `${wib.year}-${wib.month}-${wib.day}`;
                                        const currentHM = `${wib.hour}:${wib.minute}`;

                                        const isToday = sesi.tanggal === currentYMD;
                                        const start = sesi.jam_mulai || "00:00";
                                        const end = sesi.jam_selesai || "23:59";
                                        const isTimeValid = currentHM >= start && currentHM <= end;

                                        let override = attDoc?.manual_override;
                                        if (override === 'OPEN' && attDoc?.expires_at) {
                                            const expiryTime = new Date(attDoc.expires_at).getTime();
                                            if (now.getTime() > expiryTime) override = null;
                                        }

                                        const isOpenedNow = override === 'OPEN' ? true : override === 'CLOSE' ? false : (isToday && isTimeValid);
                                        const isPast = sesi.tanggal < currentYMD || (isToday && currentHM > end);

                                        let badgeText = "";
                                        let badgeClass = "";
                                        
                                        if (override === 'OPEN') {
                                            badgeText = "DIBUKA (MANUAL)";
                                            badgeClass = "bg-emerald-50 text-emerald-600 border-emerald-100";
                                            if (attDoc?.expires_at) {
                                                const timeLeft = Math.max(0, Math.floor((new Date(attDoc.expires_at).getTime() - now.getTime()) / 60000));
                                                badgeText += ` - ${timeLeft}m`;
                                            }
                                        } else if (override === 'CLOSE') {
                                            badgeText = "DITUTUP (MANUAL)";
                                            badgeClass = "bg-red-50 text-red-600 border-red-100";
                                        } else {
                                            if (isOpenedNow) {
                                                badgeText = "TERBUKA (OTOMATIS)";
                                                badgeClass = "bg-emerald-50 text-emerald-600 border-emerald-100";
                                            } else if (isPast) {
                                                badgeText = "SELESAI (SISTEM)";
                                                badgeClass = "bg-gray-100 text-gray-400 border-gray-200";
                                            } else {
                                                badgeText = "BELUM MULAI";
                                                badgeClass = "bg-amber-50 text-amber-600 border-amber-100";
                                            }
                                        }

                                        return (
                                            <tr key={idx} className="group hover:bg-gray-50/50 transition-all">
                                                <td className="px-6 py-4 text-center">
                                                    <div className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-white border border-gray-100 text-[10px] font-black text-gray-400 shadow-sm group-hover:border-violet-200 group-hover:text-violet-600 transition-all">
                                                        {sesi.sesi_ke}
                                                    </div>
                                                </td>
                                                <td className="px-6 py-4 whitespace-nowrap">
                                                    <div className="flex flex-col">
                                                        <span className="text-[11px] font-black text-gray-900 uppercase tracking-tight">{formatDateFull(sesi.tanggal)}</span>
                                                        <span className="text-[9px] font-bold text-gray-400 font-mono">{sesi.jam_mulai} - {sesi.jam_selesai}</span>
                                                    </div>
                                                </td>
                                                <td className="px-6 py-4 text-center">
                                                    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-[8px] font-black uppercase tracking-widest border ${badgeClass}`}>
                                                        {badgeText}
                                                    </span>
                                                </td>
                                                <td className="px-6 py-4 text-center">
                                                    <span className="text-[11px] font-black text-gray-800">{attendeesCount} Siswa</span>
                                                </td>
                                                <td className="px-6 py-4">
                                                    <div className="flex bg-gray-100/50 p-1 rounded-2xl w-full max-w-[200px] mx-auto border border-gray-100">
                                                        {[
                                                            { id: 'AUTO', label: 'Auto', color: 'text-gray-500' },
                                                            { id: 'OPEN', label: 'Buka', color: 'text-emerald-600' },
                                                            { id: 'CLOSE', label: 'Tutup', color: 'text-red-600' }
                                                        ].map(btn => (
                                                            <button
                                                                key={btn.id}
                                                                onClick={() => handleOverrideChange(sesi, btn.id)}
                                                                className={`flex-1 text-[8px] py-2 rounded-xl font-black uppercase tracking-widest transition-all ${
                                                                    (btn.id === 'AUTO' && (!override || override === 'AUTO')) || override === btn.id
                                                                        ? 'bg-white text-gray-900 shadow-sm border border-gray-100'
                                                                        : `${btn.color} opacity-40 hover:opacity-100`
                                                                }`}
                                                            >
                                                                {btn.label}
                                                            </button>
                                                        ))}
                                                    </div>
                                                </td>
                                                <td className="px-6 py-4 text-right">
                                                    <button 
                                                        onClick={() => setSelectedSessionAttendance(sesi)}
                                                        className="inline-flex items-center gap-1.5 px-4 py-2 text-[10px] font-black uppercase tracking-widest text-violet-600 bg-white border border-violet-100 rounded-xl hover:bg-violet-50 hover:border-violet-200 transition-all shadow-sm"
                                                    >
                                                        Detail Hadir <ArrowRight size={12} />
                                                    </button>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}
            </div>
        );
    };

    const toggleStudentAttendance = async (siswa, sesi, isCurrentlyAttended) => {
        const colName = "presensi_" + selectedBatch.Program.toLowerCase();
        const docId = `${selectedBatch.Kode_Basis}_${selectedBatch.Kode_Kelas}`;
        const presensiRef = doc(db, colName, docId);
        
        try {
            const snap = await getDoc(presensiRef);
            let currentAttendees = [];
            
            if (snap.exists() && snap.data().sessions && snap.data().sessions[sesi.sesi_ke]) {
                currentAttendees = snap.data().sessions[sesi.sesi_ke].attendees || [];
            }
            
            const redeemSiswa = siswa.Kode_Redeem || siswa.redeemCode || "";
            
            if (isCurrentlyAttended) {
                currentAttendees = currentAttendees.filter(a => (a.Kode_Redeem || a.redeemCode) !== redeemSiswa);
            } else {
                currentAttendees.push({
                    Kode_Redeem: redeemSiswa,
                    email: siswa.email || "",
                    nama: siswa.Nama_Peserta || siswa.name || "Siswa",
                    waktu_absen: new Date().toISOString(),
                    status: "Hadir (Manual Admin)",
                    catatan: "Diupdate manual oleh admin"
                });
            }
            
            await setDoc(presensiRef, {
                Kode_Basis: selectedBatch.Kode_Basis,
                Kode_Kelas: selectedBatch.Kode_Kelas,
                Program: selectedBatch.Program,
                sessions: {
                    [sesi.sesi_ke]: {
                        sesi_ke: sesi.sesi_ke,
                        label: sesi.label,
                        tanggal: sesi.tanggal,
                        attendees: currentAttendees
                    }
                }
            }, { merge: true });
            
            fetchAttendance();
        } catch (err) {
            console.error(err);
            showAlert.error("Gagal", "Gagal merubah status: " + err.message);
        }
    };

    const handleExportAttendanceFull = () => {
        if (!selectedBatch || students.length === 0) return;
        
        const now = new Date();
        const year = now.getFullYear();
        const month = String(now.getMonth() + 1).padStart(2, '0');
        const day = String(now.getDate()).padStart(2, '0');
        const hours = String(now.getHours()).padStart(2, '0');
        const minutes = String(now.getMinutes()).padStart(2, '0');
        const timestamp = `${year}-${month}-${day}_${hours}-${minutes}`;

        // Prepare data
        const exportData = students.map(siswa => {
            const row = {
                'Nama Peserta': siswa.Nama_Peserta || siswa.name || "Siswa",
                'Kode Redeem': siswa.Kode_Redeem || siswa.redeemCode || "-"
            };

            sessions.forEach(sesi => {
                const attDoc = attendanceData.find(a => String(a.sesi_ke) === String(sesi.sesi_ke));
                const redeemArr = [siswa.Kode_Redeem, siswa.redeemCode].filter(Boolean);
                const hasAttended = attDoc?.attendees?.some(a => redeemArr.includes(a.Kode_Redeem) || redeemArr.includes(a.redeemCode));

                // Check if session is past or future
                const wibOpts = { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false };
                const parts = new Intl.DateTimeFormat('en-GB', wibOpts).formatToParts(now);
                const wib = {};
                parts.forEach(p => wib[p.type] = p.value);
                const currentYMD = `${wib.year}-${wib.month}-${wib.day}`;
                const currentHM = `${wib.hour}:${wib.minute}`;
                const end = sesi.jam_selesai || "23:59";
                const isPast = sesi.tanggal < currentYMD || (sesi.tanggal === currentYMD && currentHM > end);

                let status = "";
                if (hasAttended) {
                    status = "Hadir";
                } else if (isPast) {
                    status = "Tidak Hadir";
                }
                
                row[`Sesi ${sesi.sesi_ke}`] = status;
            });

            return row;
        });

        const ws = XLSX.utils.json_to_sheet(exportData);
        
        // Auto-size columns (rough estimate)
        const wscols = [
            { wch: 30 }, // Nama Peserta
            { wch: 20 }, // Kode Redeem
            ...sessions.map(() => ({ wch: 12 })) // Sesi cols
        ];
        ws['!cols'] = wscols;

        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Rekap Presensi");
        XLSX.writeFile(wb, `Rekap_Presensi_${selectedBatch.Kode_Kelas}_${timestamp}.xlsx`);
    };

    const handleExportAttendanceBasic = () => {
        if (!selectedBatch || students.length === 0) return;

        const exportData = students.map(siswa => ({
            'Nama Peserta': siswa.Nama_Peserta || siswa.name || "Siswa",
            'Kode Redeem': siswa.Kode_Redeem || siswa.redeemCode || "-"
        }));

        const ws = XLSX.utils.json_to_sheet(exportData);
        ws['!cols'] = [{ wch: 30 }, { wch: 20 }];

        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Data Siswa");
        XLSX.writeFile(wb, `Data_Siswa_${selectedBatch.Kode_Kelas}.xlsx`);
    };

    const renderMatrix = () => {
        if (loadingStudents || loadingAttendance) {
            return (
                <div className="p-20 text-center space-y-4">
                    <Loader2 size={32} className="animate-spin text-violet-600 mx-auto" />
                    <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Memproses Matriks Kehadiran...</p>
                </div>
            );
        }

        if (students.length === 0 && matrixSearch === '') {
            return (
                <div className="p-20 text-center space-y-4 bg-white rounded-[2rem] border border-gray-100 shadow-[0px_12px_32px_rgba(0,0,0,0.04)]">
                    <Users className="w-12 h-12 text-gray-100 mx-auto" />
                    <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Belum ada siswa terdaftar</p>
                </div>
            );
        }

        const filteredStudents = students.filter(s => {
            const nama = (s.Nama_Peserta || s.name || "").toLowerCase();
            const redeem = (s.Kode_Redeem || s.redeemCode || "").toLowerCase();
            const query = matrixSearch.toLowerCase();
            return nama.includes(query) || redeem.includes(query);
        });

        const totalPages = Math.max(1, Math.ceil(filteredStudents.length / MATRIX_PER_PAGE));
        const startIndex = (matrixPage - 1) * MATRIX_PER_PAGE;
        const currentStudents = filteredStudents.slice(startIndex, startIndex + MATRIX_PER_PAGE);

        return (
            <div className="space-y-6">
                <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center gap-6 px-1">
                    <div className="flex flex-wrap items-center gap-3">
                        <button
                            onClick={handleExportAttendanceFull}
                            disabled={students.length === 0}
                            className="flex items-center gap-2 px-5 py-2.5 bg-emerald-600 text-white font-black text-[10px] uppercase tracking-wider rounded-xl hover:bg-emerald-700 transition-all shadow-lg shadow-emerald-100 disabled:opacity-50"
                        >
                            <FileSpreadsheet size={14}/> Eksport Rekap Full
                        </button>
                        <button
                            onClick={handleExportAttendanceBasic}
                            disabled={students.length === 0}
                            className="flex items-center gap-2 px-5 py-2.5 bg-white border border-gray-100 text-gray-600 font-black text-[10px] uppercase tracking-wider rounded-xl hover:bg-gray-50 transition-all shadow-sm disabled:opacity-50"
                        >
                            <FileSpreadsheet size={14}/> Eksport Data Siswa
                        </button>
                    </div>
                    <div className="relative w-full xl:w-80 group">
                        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 group-focus-within:text-[#652f8e] transition-colors" size={16}/>
                        <input 
                            type="text" 
                            placeholder="Cari nama atau Kode Redeem..." 
                            value={matrixSearch}
                            onChange={(e) => {
                                setMatrixSearch(e.target.value);
                                setMatrixPage(1);
                            }}
                            className="w-full bg-white border border-gray-200 rounded-2xl pl-11 pr-5 py-3 text-[11px] font-bold text-gray-900 placeholder:text-gray-400 focus:ring-4 focus:ring-violet-500/10 focus:border-[#652f8e] outline-none transition-all shadow-md shadow-gray-100/50"
                        />
                    </div>
                </div>

                <div className="bg-white rounded-[2rem] border border-gray-100 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] overflow-hidden">
                    <div className="w-full">
                        <table className="w-full text-left border-separate border-spacing-0">
                            <thead>
                                <tr className="bg-gray-50/30 border-b border-gray-100 text-[9px] text-[#652f8e] uppercase font-black tracking-widest whitespace-nowrap">
                                    <th className="px-6 py-5 w-40">Peserta Terdaftar</th>
                                    <th className="px-6 py-5 w-32">Kode Redeem</th>
                                    {sessions.map(s => (
                                        <th key={s.sesi_ke} className="px-2 py-5 text-center min-w-[60px]">
                                            Sesi {s.sesi_ke}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50">
                                {currentStudents.map((siswa) => {
                                    const nama = siswa.Nama_Peserta || siswa.name || "Siswa";
                                    const initials = nama.substring(0,2).toUpperCase();
                                    const redeem = siswa.Kode_Redeem || siswa.redeemCode || "-";
                                    
                                    return (
                                        <tr key={siswa.id} className="group hover:bg-violet-50/30 transition-all">
                                            <td className="px-6 py-4 w-40">
                                                <div className="flex flex-col">
                                                    <span className="text-[11px] font-black text-gray-900 uppercase tracking-tight whitespace-normal leading-tight">{nama}</span>
                                                </div>
                                            </td>
                                            <td className="px-6 py-4 w-32">
                                                <span className="font-mono text-[10px] font-bold text-gray-400 bg-gray-50 px-2 py-1 rounded-lg border border-gray-100 group-hover:text-violet-500 group-hover:border-violet-100 transition-all block truncate max-w-[120px]" title={redeem}>{redeem}</span>
                                            </td>
                                            
                                            {sessions.map(sesi => {
                                                const attDoc = attendanceData.find(a => String(a.sesi_ke) === String(sesi.sesi_ke));
                                                const hasAttended = attDoc?.attendees?.some(a => (a.Kode_Redeem || a.redeemCode) === redeem);
                                                
                                                const now = new Date();
                                                const wibOpts = { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false };
                                                const parts = new Intl.DateTimeFormat('en-GB', wibOpts).formatToParts(now);
                                                const wib = {};
                                                parts.forEach(p => wib[p.type] = p.value);
                                                const currentYMD = `${wib.year}-${wib.month}-${wib.day}`;
                                                const currentHM = `${wib.hour}:${wib.minute}`;
                                                const end = sesi.jam_selesai || "23:59";
                                                const isPast = sesi.tanggal < currentYMD || (sesi.tanggal === currentYMD && currentHM > end);

                                                return (
                                                    <td key={sesi.sesi_ke} className="px-2 py-4 text-center">
                                                        <button 
                                                            title={`Toggle kehadiran untuk Sesi ${sesi.sesi_ke}`}
                                                            onClick={() => toggleStudentAttendance(siswa, sesi, hasAttended)}
                                                            className={`mx-auto w-8 h-8 rounded-xl flex items-center justify-center transition-all ${
                                                                hasAttended 
                                                                    ? 'bg-emerald-50 text-emerald-600 border border-emerald-100 shadow-sm' 
                                                                    : isPast 
                                                                        ? 'bg-red-50 text-red-600 border border-red-200 shadow-sm' 
                                                                        : 'bg-gray-100 text-gray-400 border border-gray-200'
                                                            } hover:scale-110`}
                                                        >
                                                            {hasAttended ? (
                                                                <CheckCircle2 size={14} strokeWidth={3}/>
                                                            ) : isPast ? (
                                                                <XCircle size={14} strokeWidth={3}/>
                                                            ) : (
                                                                <Minus size={14} strokeWidth={3}/>
                                                            )}
                                                        </button>
                                                    </td>
                                                );
                                            })}
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                    
                    <div className="bg-gray-50/50 border-t border-gray-100 p-6 flex flex-col md:flex-row justify-between items-center gap-6">
                        <div className="flex items-center gap-6 text-[10px] font-black text-gray-400 uppercase tracking-widest w-full md:w-auto">
                            <span>{filteredStudents.length} Peserta Terdata</span>
                            <div className="hidden sm:flex items-center gap-4 border-l border-gray-200 pl-6">
                                <span className="flex items-center gap-1.5 text-emerald-600"><div className="w-1.5 h-1.5 rounded-full bg-emerald-500"></div> Hadir</span>
                                <span className="flex items-center gap-1.5 text-red-500"><div className="w-1.5 h-1.5 rounded-full bg-red-500"></div> Absen</span>
                                <span className="flex items-center gap-1.5 text-gray-300"><div className="w-1.5 h-1.5 rounded-full bg-gray-200"></div> Pending</span>
                            </div>
                        </div>

                        {totalPages > 1 && (
                            <div className="flex items-center gap-2 bg-white p-1 rounded-2xl border border-gray-100 shadow-sm">
                                <button 
                                    onClick={() => setMatrixPage(p => Math.max(1, p - 1))}
                                    disabled={matrixPage === 1}
                                    className="w-9 h-9 flex items-center justify-center rounded-xl hover:bg-gray-50 disabled:opacity-30 transition-all text-gray-400"
                                >
                                    <ChevronLeft size={18}/>
                                </button>
                                {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                                    let pageNum = i + 1;
                                    if (totalPages > 5 && matrixPage > 3) {
                                        pageNum = matrixPage - 2 + i;
                                        if (pageNum > totalPages) pageNum = totalPages - 4 + i;
                                    }
                                    return (
                                        <button 
                                            key={pageNum}
                                            onClick={() => setMatrixPage(pageNum)}
                                            className={`w-9 h-9 flex justify-center items-center rounded-xl text-[10px] font-black transition-all ${matrixPage === pageNum ? 'bg-violet-600 text-white shadow-lg shadow-violet-200' : 'text-gray-400 hover:bg-gray-50'}`}
                                        >
                                            {pageNum}
                                        </button>
                                    );
                                })}
                                <button 
                                    onClick={() => setMatrixPage(p => Math.min(totalPages, p + 1))}
                                    disabled={matrixPage === totalPages}
                                    className="w-9 h-9 flex items-center justify-center rounded-xl hover:bg-gray-50 disabled:opacity-30 transition-all text-gray-400"
                                >
                                    <ChevronRight size={18}/>
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        );
    };

    if (loading) {
        return (
            <div className="flex-1 flex flex-col items-center justify-center text-gray-400 p-8 h-full bg-white rounded-2xl border border-gray-200 shadow-[0px_12px_32px_rgba(0,0,0,0.04)]">
                <Loader2 size={32} className="animate-spin text-[#652f8e] mb-4" />
                <p>Memuat detail kelas...</p>
            </div>
        );
    }

    if (fetchError || !selectedBatch) {
        return (
            <div className="flex-1 flex flex-col items-center justify-center p-8 h-full bg-white rounded-2xl border border-gray-200 shadow-[0px_12px_32px_rgba(0,0,0,0.04)]">
                <div className="p-4 bg-red-50 text-red-600 rounded-2xl mb-4 font-bold border border-red-200">
                    {fetchError || "Kelas tidak ditemukan"}
                </div>
                <button 
                    onClick={() => navigate('/schedules')}
                    className="flex items-center gap-2 px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-sm font-bold transition-all"
                >
                    <ArrowLeft size={16}/> Kembali ke Jadwal
                </button>
            </div>
        );
    }

    return (
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden min-h-[50vh] md:h-[calc(100vh-2rem)] relative">
            {/* Header Details */}
            <div className="p-4 md:p-6 pb-0">
                <button 
                    onClick={() => navigate('/schedules')}
                    className="flex items-center gap-2 text-sm text-[#652f8e] font-bold hover:underline mb-3"
                >
                    <ArrowLeft size={16}/> Kembali ke Daftar Kelas
                </button>
                <div className="flex justify-between items-start">
                    <div>
                        <h1 className="font-bold text-[#2e1a47] text-lg md:text-2xl">
                            {selectedBatch.Kode_Kelas}
                        </h1>
                        <p className="text-gray-500 font-medium text-sm mt-1">
                            {selectedBatch.Judul_Kelas || "Tidak Ada Judul"}
                        </p>
                        <div className="flex items-center gap-3 mt-2">
                            <span className="text-[10px] bg-purple-100 text-purple-700 px-2 py-0.5 rounded-md font-bold uppercase">
                                {selectedBatch.Kode_Basis}
                            </span>
                            <span className="text-[10px] bg-blue-100 text-blue-700 px-2 py-0.5 rounded-md font-bold uppercase">
                                {selectedBatch.Program}
                            </span>
                        </div>
                    </div>
                    <div className="text-right flex flex-col items-end gap-2">
                        {selectedBatch.status === 'CANCEL' ? (
                            <div className="flex flex-col items-end gap-2">
                                <div className="p-2 bg-red-50 rounded-2xl border border-red-200 flex items-center gap-2 shadow-sm">
                                    <AlertTriangle className="text-red-600" size={16}/>
                                    <span className="text-xs font-bold text-red-700">DIBATALKAN</span>
                                </div>
                                {user?.role === 'admin' && (
                                    <button
                                        onClick={handleUndoCancel}
                                        disabled={isUndoing}
                                        className="px-3 py-1.5 bg-white text-green-600 border border-green-200 hover:bg-green-50 hover:border-green-300 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 disabled:opacity-50"
                                    >
                                        {isUndoing
                                            ? <><Loader2 size={13} className="animate-spin"/> Memproses...</>
                                            : <>Aktifkan Kembali</>
                                        }
                                    </button>
                                )}
                            </div>
                        ) : (
                            <div className="p-2 bg-green-50 rounded-2xl border border-green-100 flex items-center gap-2 shadow-sm">
                                <Users className="text-green-600" size={16}/>
                                <span className="text-xs font-bold text-green-700">AKTIF</span>
                            </div>
                        )}
                        
                        {selectedBatch.status !== 'CANCEL' && user?.role === 'admin' && (
                            <button
                                onClick={fetchRecommendationsForCancel}
                                className="px-3 py-1.5 bg-white text-red-600 border border-red-200 hover:bg-red-50 hover:border-red-300 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100"
                            >
                                <Trash2 size={14}/> Batalkan Kelas
                            </button>
                        )}
                    </div>
                </div>

                {/* TABS */}
                <div className="flex gap-2 mt-6 overflow-x-auto scrollbar-hide">
                    <button
                        onClick={() => setActiveTab('schedules')}
                        className={`px-4 py-2 shrink-0 rounded-xl font-black text-[11px] uppercase tracking-wider transition-all border ${
                            activeTab === 'schedules' 
                            ? 'bg-purple-50 text-[#652f8e] border-purple-100 shadow-sm' 
                            : 'bg-white text-gray-400 hover:bg-gray-50 border-gray-100'
                        }`}
                    >
                        Jadwal Kelas
                    </button>
                    <button
                        onClick={() => setActiveTab('attendance')}
                        className={`px-4 py-2 shrink-0 rounded-xl font-black text-[11px] uppercase tracking-wider transition-all border ${
                            activeTab === 'attendance' 
                            ? 'bg-amber-50 text-amber-700 border-amber-100 shadow-sm' 
                            : 'bg-white text-gray-400 hover:bg-gray-50 border-gray-100'
                        }`}
                    >
                        Kontrol Presensi
                    </button>
                    <button
                        onClick={() => setActiveTab('matrix')}
                        className={`px-4 py-2 shrink-0 rounded-xl font-black text-[11px] uppercase tracking-wider transition-all border ${
                            activeTab === 'matrix' 
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-100 shadow-sm' 
                            : 'bg-white text-gray-400 hover:bg-gray-50 border-gray-100'
                        }`}
                    >
                        Matrix Presensi
                    </button>
                </div>
            </div>

            {/* Scrolling Content Area */}
            <div className="flex-1 overflow-y-auto p-4 md:p-6">
                <AnimatePresence mode="wait">
                    <motion.div
                        key={activeTab}
                        initial={{ opacity: 0, y: 5 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -5 }}
                        transition={{ duration: 0.15 }}
                        className="max-w-5xl mx-auto"
                    >
                        {activeTab === 'schedules' && renderSchedulesTable()}
                        {activeTab === 'attendance' && renderAttendance()}
                        {activeTab === 'matrix' && renderMatrix()}
                    </motion.div>
                </AnimatePresence>
            </div>

            {/* Cancel Class Modal */}
            <AnimatePresence>
                {showCancelModal && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm overflow-y-auto">
                        <motion.div
                            initial={{ opacity: 0, scale: 0.95, y: 10 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95, y: 10 }}
                            className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden flex flex-col"
                            style={{ maxHeight: '90vh' }}
                        >
                            <div className="bg-red-600 text-white p-4 flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <AlertTriangle size={20}/>
                                    <h3 className="font-bold text-lg">Konfirmasi Pembatalan Kelas</h3>
                                </div>
                                <button
                                    onClick={() => setShowCancelModal(false)}
                                    className="p-1 hover:bg-white/20 rounded-full transition-colors"
                                >
                                    <X size={20}/>
                                </button>
                            </div>

                            <div className="p-5 flex-1 overflow-y-auto">
                                {isCancelling ? (
                                    /* ── Progress Popup saat Proses Berlangsung ── */
                                    <div className="flex flex-col items-center justify-center py-10 gap-6">
                                        <div className="w-16 h-16 rounded-full bg-purple-100 flex items-center justify-center">
                                            <Loader2 size={32} className="animate-spin text-[#652f8e]" />
                                        </div>
                                        <div className="text-center">
                                            <p className="text-base font-bold text-[#2e1a47] mb-1">Sedang Memproses Pembatalan</p>
                                            <p className="text-sm text-purple-700 font-medium">{cancelLoadingMsg || 'Mohon tunggu...'}</p>
                                        </div>
                                        <div className="w-full max-w-xs bg-purple-100 rounded-full h-1.5">
                                            <div className="bg-[#652f8e] h-1.5 rounded-full animate-pulse" style={{width: '60%'}} />
                                        </div>
                                        <p className="text-xs text-gray-400 text-center">
                                            Jangan tutup halaman ini. Proses ini mengambil data dari beberapa sumber.
                                        </p>
                                    </div>
                                ) : (
                                    /* ── Form Konfirmasi Normal ── */
                                    <>
                                        <p className="text-gray-700 text-sm mb-4 leading-relaxed">
                                            Anda akan membatalkan kelas <strong>{selectedBatch.Kode_Kelas} - {selectedBatch.Judul_Kelas}</strong>. 
                                            Semua siswa terdampak akan diubah statusnya menjadi CANCEL dan sistem akan menembakkan webhook untuk blast pengumuman pindah/refund.
                                        </p>

                                        <div className="mb-5 bg-purple-50 p-4 rounded-2xl border border-purple-100">
                                            <h4 className="text-sm font-bold text-[#652f8e] mb-2 flex items-center gap-2">
                                                Rekomendasi Kelas Pengganti
                                            </h4>
                                            <p className="text-xs text-purple-700/80 mb-3">
                                                Pilih kelas alternatif berprogram {selectedBatch.Program} yang belum dimulai untuk direkomendasikan. Sistem akan menyisipkan opsi ini di Portal Siswa.
                                            </p>
                                            
                                            {isFetchingRecommendations ? (
                                                <div className="flex items-center gap-2 text-sm text-purple-600">
                                                    <Loader2 size={16} className="animate-spin" /> Sedang mencari data kelas...
                                                </div>
                                            ) : recommendedClasses.length === 0 ? (
                                                <div className="bg-white/50 p-3 rounded-lg border border-purple-100/50 text-xs text-purple-800 text-center font-medium">
                                                    Tidak ada kelas setara yang jadwalnya belum dimulai.
                                                </div>
                                            ) : (
                                                <div className="flex flex-col gap-2 max-h-48 overflow-y-auto pr-1">
                                                    {recommendedClasses.map(cls => (
                                                        <label key={cls.id} className="flex gap-3 items-start p-2.5 bg-white border border-purple-200 rounded-lg cursor-pointer hover:border-[#652f8e] transition-colors">
                                                            <input 
                                                                type="checkbox" 
                                                                className="mt-1 w-4 h-4 text-[#652f8e] rounded border-gray-300 focus:ring-[#652f8e]"
                                                                checked={selectedRecommendations.includes(cls.Kode_Kelas)}
                                                                onChange={() => toggleRecommendation(cls.Kode_Kelas)}
                                                            />
                                                            <div className="flex-1 min-w-0">
                                                                <div className="text-sm font-bold text-[#2e1a47] truncate">{cls.Kode_Kelas}</div>
                                                                <div className="text-xs text-gray-500 truncate">{cls.Judul_Kelas}</div>
                                                                <div className="text-[10px] text-purple-600 mt-0.5">Mulai: {cls.sessions[0]?.tanggal || '-'}</div>
                                                            </div>
                                                        </label>
                                                    ))}
                                                </div>
                                            )}
                                        </div>

                                        <div className="space-y-2">
                                            <label className="text-xs font-bold text-gray-700">Ketik ulang kode kelas <span className="text-red-500">{selectedBatch.Kode_Kelas}</span> untuk konfirmasi:</label>
                                            <input 
                                                type="text"
                                                placeholder={`Ketik: ${selectedBatch.Kode_Kelas}`}
                                                value={cancelConfirmation}
                                                onChange={e => setCancelConfirmation(e.target.value)}
                                                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-red-500 focus:border-red-500 outline-none transition-all font-mono"
                                            />
                                        </div>
                                    </>
                                )}
                            </div>
                            
                            {!isCancelling && (
                                <div className="p-4 border-t border-gray-100 bg-gray-50 flex justify-end gap-3">
                                    <button 
                                        onClick={() => setShowCancelModal(false)}
                                        className="px-4 py-2 text-sm font-bold text-gray-600 bg-white border border-gray-300 rounded-lg hover:bg-gray-100 transition-colors"
                                    >
                                        Batal
                                    </button>
                                    <button 
                                        onClick={handleExecuteCancel}
                                        disabled={cancelConfirmation !== selectedBatch.Kode_Kelas}
                                        className="px-4 py-2 text-sm font-bold text-white bg-red-600 border border-transparent rounded-lg hover:bg-red-700 transition-colors disabled:bg-gray-300 flex items-center gap-2 shadow-sm"
                                    >
                                        <Trash2 size={16} />
                                        Ya, Batalkan Sekarang
                                    </button>
                                </div>
                            )}
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
}
