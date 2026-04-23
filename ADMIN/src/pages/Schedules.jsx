import { useState, useEffect, useRef } from 'react';
import { collection, getDocs, writeBatch, doc, query, limit, deleteDoc, orderBy } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { CalendarDays, Search, Loader2, ChevronRight, Upload, Download, FileSpreadsheet, X, CheckCircle2, XCircle, Trash2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import * as XLSX from 'xlsx';
import Swal from 'sweetalert2';

export default function Schedules() {
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const { user } = useAuth();
    const [batches, setBatches] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    
    const programFilter = searchParams.get('program') || 'ALL';
    const activeTab = searchParams.get('status') || 'ACTIVE';

    const handleSetProgram = (val) => {
        setSearchParams(prev => { prev.set('program', val); return prev; }, {replace: true});
    };
    
    const handleSetStatus = (val) => {
        setSearchParams(prev => { prev.set('status', val); return prev; }, {replace: true});
    };

    const [fetchError, setFetchError] = useState(null);

    const fileInputRef = useRef(null);
    const [importing, setImporting] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [importProgramTarget, setImportProgramTarget] = useState('');
    const [showImportModal, setShowImportModal] = useState(false);
    const [alertModal, setAlertModal] = useState(null); // { type: 'success'|'error', title: '', message: '' }
    const [currentPage, setCurrentPage] = useState(1);
    
    // Deletion states
    const [selectedBatches, setSelectedBatches] = useState([]);
    const [isDeleting, setIsDeleting] = useState(false);

    useEffect(() => {
        fetchBatches();
    }, []);

    useEffect(() => {
        setCurrentPage(1);
        setSelectedBatches([]);
    }, [searchTerm, programFilter, activeTab]);

    const fetchBatches = async () => {
        setLoading(true);
        try {
            const [wpbSnap, bcSnap] = await Promise.all([
                getDocs(query(collection(db, "Jadwal_WPB"), orderBy("Tanggal_Sesi_Terakhir", "desc"), limit(50))),
                getDocs(query(collection(db, "Jadwal_Bootcamp"), orderBy("Tanggal_Sesi_Terakhir", "desc"), limit(50)))
            ]);

            const wpbData = wpbSnap.docs.map(d => ({
                id: d.id, _collection: "Jadwal_WPB", ...d.data()
            }));
            const bcData = bcSnap.docs.map(d => ({
                id: d.id, _collection: "Jadwal_Bootcamp", ...d.data()
            }));

            const merged = [...wpbData, ...bcData].map(batch => {
                let firstDate = null;
                let lastDate = null;
                let dates = [];

                if (batch.sessions && Array.isArray(batch.sessions)) {
                    dates = batch.sessions
                        .map(s => s.tanggal)
                        .filter(d => Boolean(d))
                        .sort((a, b) => new Date(a).getTime() - new Date(b).getTime());
                    
                    if (dates.length > 0) {
                        firstDate = dates[0];
                        lastDate = dates[dates.length - 1];
                    }
                }
                
                return {
                    ...batch,
                    _firstSessionDate: firstDate,
                    _lastSessionDate: lastDate,
                    _sortDate: lastDate ? new Date(lastDate).getTime() : 0 // Fallback sort
                };
            });

            // Tentukan status arsip
            const today = new Date();
            today.setHours(0,0,0,0);

            const processed = merged.map(b => {
                let isArchived = false;
                if (b.status === 'CANCEL' || b.status === 'SELESAI') {
                    isArchived = true;
                } else if (b._lastSessionDate && new Date(b._lastSessionDate) < today) {
                    isArchived = true; // Sesi terakhir sudah lewat
                }
                return { ...b, _isArchived: isArchived };
            });

            setBatches(processed);
        } catch (err) {
            console.error(err);
            setFetchError(err.message);
        } finally {
            setLoading(false);
        }
    };

    const handleExportExcel = async () => {
        setExporting(true);
        try {
            const rows = [];
            batches.forEach(b => {
                const sessions = b.sessions || [];
                if (sessions.length === 0) {
                    rows.push({
                        Program: b.Program || '',
                        Kode_Basis: b.Kode_Basis || '',
                        Kode_Kelas: b.Kode_Kelas || '',
                        Judul_Kelas: b.Judul_Kelas || '',
                        Sesi: '',
                        Tanggal_Sesi: '',
                        Jam_Mulai: '',
                        Jam_Selesai: ''
                    });
                } else {
                    sessions.forEach(s => {
                        rows.push({
                            Program: b.Program || '',
                            Kode_Basis: b.Kode_Basis || '',
                            Kode_Kelas: b.Kode_Kelas || '',
                            Judul_Kelas: b.Judul_Kelas || '',
                            Sesi: s.sesi_ke,
                            Tanggal_Sesi: s.tanggal,
                            Jam_Mulai: s.jam_mulai,
                            Jam_Selesai: s.jam_selesai
                        });
                    });
                }
            });
            
            const ws = XLSX.utils.json_to_sheet(rows);
            ws['!cols'] = [{wch:10}, {wch:15}, {wch:15}, {wch:35}, {wch:8}, {wch:15}, {wch:10}, {wch:10}];
            
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, "Jadwal_Sesi");
            XLSX.writeFile(wb, "Data_Master_Jadwal.xlsx");
            setAlertModal({
                type: 'success',
                title: 'Export Berhasil',
                message: 'Data Master Jadwal telah sukses tersimpan di komputer Anda.'
            });
        } catch (err) {
            console.error(err);
            setAlertModal({
                type: 'error',
                title: 'Gagal Ekspor',
                message: "Gagal mengekspor data Excel: " + err.message
            });
        } finally {
            setExporting(false);
        }
    };

    const normalizeDate = (d) => {
        if (!d) return "";
        let str = String(d).trim();
        // Coba handle DD/MM/YYYY atau MM/DD/YYYY dari Excel "09/04/2026"
        if (str.includes('/')) {
            const parts = str.split('/');
            if (parts.length === 3) {
                // Biasanya format indo adalah DD/MM/YYYY
                if (parts[2].length === 4) {
                   return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
                } else if (parts[0].length === 4) {
                   return `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
                } else if (parts[2].length === 2) {
                   // Format M/D/YY (contoh: 5/6/26 -> 5=Bulan, 6=Tanggal, 26=Tahun)
                   const year = `20${parts[2]}`;
                   const month = parts[0].padStart(2, '0');
                   const day = parts[1].padStart(2, '0');
                   return `${year}-${month}-${day}`;
                }
            }
        }
        // Handle raw Excel float serial number (e.g. 46853)
        if (!isNaN(str) && Number(str) > 40000) {
            const date = new Date((Number(str) - 25569) * 86400 * 1000);
            return date.toISOString().split('T')[0];
        }
        str = str.replace(/\./g, '-');
        return str;
    };

    const normalizeTime = (t) => {
        if (!t) return "";
        let str = String(t).trim();
        str = str.replace(/\./g, ':');
        const parts = str.split(':');
        if (parts.length >= 2) {
            return `${parts[0].padStart(2, '0')}:${parts[1].padStart(2, '0')}`;
        }
        if (!isNaN(str) && Number(str) < 1) {
            const totalMinutes = Math.floor(Number(str) * 24 * 60);
            const h = Math.floor(totalMinutes / 60);
            const m = totalMinutes % 60;
            return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
        }
        return str; // Fallback
    };

    const handleInitiateImport = () => {
        fileInputRef.current?.click();
    };

    const handleImportExcel = (e) => {
        const file = e.target.files[0];
        if (!file) return;

        // Reset input state agar bisa upload file yang sama berkali-kali
        e.target.value = null;

        setImporting(true);
        const reader = new FileReader();
        reader.onload = async (evt) => {
            try {
                const bstr = evt.target.result;
                const wb = XLSX.read(bstr, { type: 'binary' });
                const wsname = wb.SheetNames[0];
                const ws = wb.Sheets[wsname];
                // {raw: false} ensures it reads formatted dates like "09/04/2026" as string
                const rawData = XLSX.utils.sheet_to_json(ws, { raw: false });

                if (rawData.length === 0) {
                    throw new Error("File Excel kosong atau format tidak sesuai template.");
                }

                const grouped = {};
                rawData.forEach(row => {
                    const kodeKelas = row.Kode_Kelas;
                    if (!kodeKelas) return;

                    let programValue = String(row.Program || '').toUpperCase().trim();
                    if (programValue !== 'WPB' && programValue !== 'BOOTCAMP') {
                        throw new Error(`Data Kelas ${kodeKelas} Gagal Diimpor: Kolom "Program" di Excel wajib diisi dengan WPB atau BOOTCAMP secara konsisten.`);
                    }

                    if (!grouped[kodeKelas]) {
                        grouped[kodeKelas] = {
                            Kode_Basis: row.Kode_Basis ? String(row.Kode_Basis) : "",
                            Kode_Kelas: String(kodeKelas),
                            Judul_Kelas: row.Judul_Kelas ? String(row.Judul_Kelas) : "",
                            Program: programValue,
                            sessions: []
                        };
                    }
                    
                    if (row.Sesi !== undefined && row.Sesi !== null && row.Sesi !== '') {
                        grouped[kodeKelas].sessions.push({
                            sesi_ke: String(row.Sesi),
                            label: `Sesi ${row.Sesi}`,
                            tanggal: normalizeDate(row.Tanggal_Sesi),
                            jam_mulai: normalizeTime(row.Jam_Mulai || "19:00"),
                            jam_selesai: normalizeTime(row.Jam_Selesai || "21:00")
                        });
                    }
                });

                const batch = writeBatch(db);
                let count = 0;
                
                for (const kode in grouped) {
                    const classData = grouped[kode];
                    classData.sessions.sort((a,b) => parseInt(a.sesi_ke) - parseInt(b.sesi_ke));
                    classData.Total_Sesi = classData.sessions.length;

                    // ✅ Auto-compute Tanggal_Sesi_Terakhir dari sesi terakhir
                    const lastSession = classData.sessions[classData.sessions.length - 1];
                    classData.Tanggal_Sesi_Terakhir = lastSession?.tanggal || '';

                    const collectionName = classData.Program === 'WPB' ? 'Jadwal_WPB' : 'Jadwal_Bootcamp';
                    const docRef = doc(db, collectionName, kode);
                    batch.set(docRef, classData, { merge: true });
                    count++;
                }

                if (count > 0) {
                    await batch.commit();
                    setAlertModal({
                        type: 'success',
                        title: 'Sinkronisasi Sukses!',
                        message: `${count} kelas telah di tambahkan`
                    });
                    fetchBatches();
                } else {
                    setAlertModal({
                        type: 'error',
                        title: 'Data Kosong',
                        message: 'Tidak ada baris data bermuatan Kode_Kelas valid yang dapat disinkronkan.'
                    });
                }

            } catch (err) {
                console.error(err);
                setAlertModal({
                    type: 'error',
                    title: 'Gagal Memproses Excel',
                    message: err.message
                });
            } finally {
                setImporting(false);
                setImportProgramTarget('');
            }
        };
        reader.onerror = () => {
             setImporting(false);
             setAlertModal({
                 type: 'error',
                 title: 'Kesalahan Berkas',
                 message: 'Browser Anda gagal membaca file Excel yang diberikan.'
             });
        };
        reader.readAsBinaryString(file);
    };

    const handleDownloadTemplate = () => {
        const wb = XLSX.utils.book_new();

        // Data Sheet
        const templateData = [
            {
                Program: "BOOTCAMP",
                Kode_Basis: "BLG",
                Kode_Kelas: "BLG81",
                Judul_Kelas: "Corporate Legal",
                Sesi: 1,
                Tanggal_Sesi: "09/04/2026",
                Jam_Mulai: "19.30",
                Jam_Selesai: "21.30"
            }
        ];
        const wsData = XLSX.utils.json_to_sheet(templateData);
        wsData['!cols'] = [{wch:15}, {wch:15}, {wch:15}, {wch:30}, {wch:8}, {wch:15}, {wch:12}, {wch:12}];
        XLSX.utils.book_append_sheet(wb, wsData, "Data_Jadwal");

        // Petunjuk Sheet
        const petunjuk = [
            { "PETUNJUK_PENGISIAN": "PANDUAN MENGISI TEMPLATE IMPORT JADWAL" },
            { "PETUNJUK_PENGISIAN": "" },
            { "PETUNJUK_PENGISIAN": "PENTING: Jangan ubah nama-nama kolom pada baris pertama di sheet Data_Jadwal." },
            { "PETUNJUK_PENGISIAN": "" },
            { "PETUNJUK_PENGISIAN": "1. Program        : Diisi sesuai programnya (WPB atau BOOTCAMP)" },
            { "PETUNJUK_PENGISIAN": "2. Kode_Basis     : Kode induk/batch (Contoh: BLG, BHR, OSS dst.) Harus sama persis dengan yang ada di file MASTERSHEET B2C IODA ACADEMY sheet BRIEF & PRICE." },
            { "PETUNJUK_PENGISIAN": "3. Kode_Kelas     : kode kelas per bact. (Contoh: BLG81, BHR91, OSS14 dst). Harus sama persis dengan data di file IODA - Config n8n." },
            { "PETUNJUK_PENGISIAN": "4. Judul_Kelas    : Nama kelas (Contoh: Corporate Legal). Harus sama persis dengan yang ada di file MASTERSHEET B2C IODA ACADEMY sheet BRIEF & PRICE dan data di file IODA - Config n8n." },
            { "PETUNJUK_PENGISIAN": "5. Sesi           : Urutan angka mulai dari 1, 2, 3, dst." },
            { "PETUNJUK_PENGISIAN": "6. Tanggal_Sesi   : Bebas. Excel style DD/MM/YYYY (09/04/2026) atau GSheet YYYY-MM-DD. Sistem otomatis normalisasi." },
            { "PETUNJUK_PENGISIAN": "7. Jam_Mulai      : Format jam 24H. Bebas titik (19.30) atau titik dua (19:30). Sistem otomatis mengubah ke baku (:)." },
            { "PETUNJUK_PENGISIAN": "8. Jam_Selesai    : Sama seperti Jam_Mulai." }
        ];
        const wsPetunjuk = XLSX.utils.json_to_sheet(petunjuk);
        wsPetunjuk['!cols'] = [{wch:150}];
        XLSX.utils.book_append_sheet(wb, wsPetunjuk, "PETUNJUK_PENGISIAN");

        XLSX.writeFile(wb, "Template_Import_Jadwal.xlsx");
    };

    // --- ONGOING CLASSES TODAY LOGIC ---
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    const todayString = `${yyyy}-${mm}-${dd}`;

    const ongoingClassesToday = batches.reduce((acc, b) => {
        if (!b.sessions || b.status === 'CANCEL') return acc;
        const todaySession = b.sessions.find(s => s.tanggal === todayString);
        if (todaySession) {
            acc.push({
                ...b,
                _todaySession: todaySession
            });
        }
        return acc;
    }, []);

    const filteredBatches = batches.filter(b => {
        const matchesSearch = b.id.toLowerCase().includes(searchTerm.toLowerCase()) || 
                              b.Kode_Kelas?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                              b.Judul_Kelas?.toLowerCase().includes(searchTerm.toLowerCase());
        const matchesProgram = programFilter === 'ALL' || b.Program === programFilter;
        const matchesTab = activeTab === 'ARCHIVE' ? b._isArchived : !b._isArchived;

        return matchesSearch && matchesProgram && matchesTab;
    }).sort((a, b) => {
        const timeA = a._firstSessionDate ? new Date(a._firstSessionDate).getTime() : 0;
        const timeB = b._firstSessionDate ? new Date(b._firstSessionDate).getTime() : 0;

        if (activeTab === 'ARCHIVE') {
            // Arsip: Sesi 1 terbaru di atas (yang paling dekat dengan hari ini dari masa lalu)
            return timeB - timeA;
        } else {
            // Aktif: Sesi 1 terdekat di atas (masa depan terdekat)
            const getFutureTime = (t) => t > 0 ? t : 8640000000000000;
            return getFutureTime(timeA) - getFutureTime(timeB);
        }
    });

    const ITEMS_PER_PAGE = 10;
    const totalPages = Math.max(1, Math.ceil(filteredBatches.length / ITEMS_PER_PAGE));
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    const currentBatches = filteredBatches.slice(startIndex, startIndex + ITEMS_PER_PAGE);

    const handleSelectAll = (e) => {
        if (e.target.checked) {
            const pageIDs = currentBatches.map(b => b.id);
            setSelectedBatches(prev => [...new Set([...prev, ...pageIDs])]);
        } else {
            const pageIDs = currentBatches.map(b => b.id);
            setSelectedBatches(prev => prev.filter(id => !pageIDs.includes(id)));
        }
    };

    const handleSelectOne = (e, id) => {
        e.stopPropagation();
        if (e.target.checked) {
            setSelectedBatches(prev => [...prev, id]);
        } else {
            setSelectedBatches(prev => prev.filter(item => item !== id));
        }
    };

    const handleDelete = async (idsToDelete, isBulk = false) => {
        const textStr = isBulk ? `menghapus ${idsToDelete.length} jadwal secara permanen` : `menghapus jadwal ini secara permanen`;
        
        const result = await Swal.fire({
            title: 'Hapus Jadwal?',
            text: `Anda yakin ingin ${textStr}? Data ini tidak bisa dikembalikan. (Menghapus tidak akan memberikan notifikasi kepada siswa).`,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#d33',
            cancelButtonColor: '#6b7280',
            confirmButtonText: 'Ya, Hapus!',
            cancelButtonText: 'Batal'
        });

        if (!result.isConfirmed) return;

        setIsDeleting(true);
        try {
            if (!isBulk && idsToDelete.length === 1) {
                const batchObj = batches.find(b => b.id === idsToDelete[0]);
                if (batchObj) {
                    await deleteDoc(doc(db, batchObj._collection, batchObj.id));
                }
            } else {
                const batch = writeBatch(db);
                let count = 0;
                
                for (const id of idsToDelete) {
                    const batchObj = batches.find(b => b.id === id);
                    if (batchObj) {
                        const docRef = doc(db, batchObj._collection, batchObj.id);
                        batch.delete(docRef);
                        count++;
                        
                        if (count % 450 === 0) {
                            await batch.commit();
                        }
                    }
                }
                
                if (count % 450 !== 0 && count > 0) {
                    await batch.commit();
                }
            }

            Swal.fire({
                title: 'Berhasil',
                text: `${isBulk ? idsToDelete.length + ' Jadwal' : 'Jadwal'} berhasil dihapus permanen.`,
                icon: 'success',
                timer: 2000,
                showConfirmButton: false
            });
            
            setSelectedBatches([]);
            fetchBatches(); // Refresh otomatis
        } catch (error) {
            console.error("Error Delete:", error);
            Swal.fire('Gagal', 'Terjadi kesalahan saat menghapus: ' + error.message, 'error');
        } finally {
            setIsDeleting(false);
        }
    };    return (
        <>
            <div className="max-w-7xl mx-auto space-y-6 pb-12 px-4 md:px-6">
              {/* Header Section - No Container Card */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mt-4 px-2">
                <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-2xl bg-white text-amber-500 flex items-center justify-center shrink-0 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100">
                        <CalendarDays size={24} />
                    </div>
                    <div>
                        <h1 className="text-2xl font-black text-gray-900 tracking-tighter uppercase leading-none">Manajemen Jadwal</h1>
                        <p className="text-gray-400 text-[11px] font-medium mt-1.5 uppercase tracking-wider">Kelola angkatan & sinkronisasi operasional</p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 bg-white/50 p-1.5 rounded-[2rem] border border-gray-100/50 backdrop-blur-sm shadow-sm">
                    <input 
                        type="file" 
                        ref={fileInputRef} 
                        onChange={handleImportExcel} 
                        accept=".xlsx,.xls" 
                        className="hidden" 
                    />
                    <button 
                        onClick={handleDownloadTemplate}
                        className="flex items-center gap-2 px-5 py-2.5 bg-emerald-50 text-emerald-700 font-black text-[10px] uppercase tracking-wider rounded-[1.25rem] hover:bg-emerald-100 transition-all border border-emerald-100 shadow-sm"
                    >
                        <FileSpreadsheet size={14}/> Template
                    </button>
                    <button 
                        onClick={handleInitiateImport}
                        disabled={importing || loading}
                        className="flex items-center gap-2 px-5 py-2.5 bg-white border border-gray-100 text-gray-600 font-black text-[10px] uppercase tracking-wider rounded-[1.25rem] hover:bg-gray-50 transition-all disabled:opacity-50 shadow-sm"
                    >
                        {importing ? <Loader2 size={14} className="animate-spin text-violet-600"/> : <Upload size={14} className="text-violet-600"/>}
                        {importing ? "..." : "Import"}
                    </button>
                    <button 
                        onClick={handleExportExcel}
                        disabled={exporting || loading}
                        className="flex items-center gap-2 px-6 py-2.5 bg-gray-900 text-white font-black text-[10px] uppercase tracking-wider rounded-[1.25rem] hover:bg-black transition-all disabled:opacity-50 shadow-lg"
                    >
                        {exporting ? <Loader2 size={14} className="animate-spin"/> : <Download size={14}/>}
                        {exporting ? "..." : "Export Data"}
                    </button>
                </div>
            </div>

                {/* --- KELAS BERLANGSUNG HARI INI --- */}
                <div className="space-y-4">
                    <div className="flex items-center gap-2 px-1">
                        <div className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse shadow-[0_0_8px_rgba(239,68,68,0.5)]"></div>
                        <h3 className="text-xs font-black text-gray-800 uppercase tracking-widest">Sesi Berlangsung Hari Ini</h3>
                        <span className="px-2 py-0.5 bg-red-50 text-red-600 text-[9px] font-black rounded-full border border-red-100">
                            {ongoingClassesToday.length}
                        </span>
                    </div>

                    {ongoingClassesToday.length === 0 ? (
                        <div className="p-8 bg-white border border-gray-100 rounded-3xl text-center text-[11px] text-gray-400 italic shadow-[0px_12px_32px_rgba(0,0,0,0.04)]">
                            Tidak ada jadwal sesi untuk hari ini.
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4">
                            {ongoingClassesToday.map((cls, idx) => (
                                <div 
                                    key={`ongoing-${cls.id}-${idx}`} 
                                    onClick={() => navigate(`/schedules/${cls._collection}/${cls.id}/matrix`)} 
                                    className="bg-white border border-gray-100 p-4 rounded-2xl shadow-[0px_8px_24px_rgba(0,0,0,0.03)] hover:shadow-lg hover:-translate-y-0.5 transition-all cursor-pointer group relative overflow-hidden"
                                >
                                    <div className={`absolute top-0 left-0 w-1 h-full ${cls.Program === 'WPB' ? 'bg-amber-400' : 'bg-violet-600'}`}></div>
                                    <div className="flex justify-between items-start mb-3">
                                        <span className={`text-[8px] font-black px-2 py-0.5 rounded-lg uppercase tracking-widest ${
                                            cls.Program === 'BOOTCAMP' ? 'bg-violet-50 text-violet-600' : 'bg-amber-50 text-amber-700'
                                        }`}>
                                            {cls.Program}
                                        </span>
                                        <span className="text-[8px] font-bold text-gray-400 bg-gray-50 px-2 py-0.5 rounded-lg">
                                            {cls.Kode_Kelas}
                                        </span>
                                    </div>
                                    <h4 className="font-black text-gray-800 text-[11px] leading-tight mb-3 group-hover:text-violet-600 transition-colors line-clamp-2 uppercase">
                                        {cls.Judul_Kelas || "Tanpa Judul"}
                                    </h4>
                                    <div className="flex items-center justify-between pt-3 border-t border-gray-50">
                                        <span className="text-[9px] font-black text-violet-600 uppercase tracking-tighter">
                                            {cls._todaySession.label}
                                        </span>
                                        <span className="text-[9px] text-gray-400 font-bold">
                                            {cls._todaySession.jam_mulai} — {cls._todaySession.jam_selesai}
                                        </span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

            {/* --- DAFTAR JADWAL KELAS --- */}
            <div className="space-y-6">
                {/* Filter & Search Bar */}
                <div className="bg-white rounded-3xl p-4 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 flex flex-col lg:flex-row gap-4 items-center">
                    <div className="relative flex-1 w-full">
                        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                        <input
                            type="text"
                            placeholder="Cari Kode atau Nama Kelas..."
                            className="w-full pl-12 pr-4 py-3 bg-gray-50/50 border border-gray-100 rounded-2xl text-sm font-medium text-gray-700 focus:outline-none focus:ring-2 focus:ring-violet-200 transition-all"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                        />
                    </div>

                    <div className="flex bg-gray-100/50 p-1.5 border border-gray-100 rounded-2xl w-full lg:w-auto">
                        <button 
                            className={`flex-1 lg:px-6 py-2 text-xs font-black uppercase tracking-widest rounded-xl transition-all ${programFilter === 'ALL' ? 'bg-indigo-50 text-indigo-700 shadow-sm border border-indigo-100' : 'text-gray-400 hover:text-gray-600'}`}
                            onClick={() => handleSetProgram('ALL')}
                        >
                            Semua
                        </button>
                        <button 
                            className={`flex-1 lg:px-6 py-2 text-xs font-black uppercase tracking-widest rounded-xl transition-all ${programFilter === 'BOOTCAMP' ? 'bg-violet-50 text-violet-700 shadow-sm border border-violet-100' : 'text-gray-400 hover:text-gray-600'}`}
                            onClick={() => handleSetProgram('BOOTCAMP')}
                        >
                            Bootcamp
                        </button>
                        <button 
                            className={`flex-1 lg:px-6 py-2 text-xs font-black uppercase tracking-widest rounded-xl transition-all ${programFilter === 'WPB' ? 'bg-amber-50 text-amber-700 shadow-sm border border-amber-100' : 'text-gray-400 hover:text-gray-600'}`}
                            onClick={() => handleSetProgram('WPB')}
                        >
                            WPB
                        </button>
                    </div>

                    <div className="flex bg-gray-100/50 p-1.5 border border-gray-100 rounded-2xl w-full lg:w-auto">
                        <button 
                            className={`flex-1 lg:px-6 py-2 text-xs font-black uppercase tracking-widest rounded-xl transition-all ${activeTab === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700 shadow-sm border border-emerald-100' : 'text-gray-400 hover:text-gray-600'}`}
                            onClick={() => handleSetStatus('ACTIVE')}
                        >
                            Aktif
                        </button>
                        <button 
                            className={`flex-1 lg:px-6 py-2 text-xs font-black uppercase tracking-widest rounded-xl transition-all ${activeTab === 'ARCHIVE' ? 'bg-blue-50 text-blue-700 shadow-sm border border-blue-100' : 'text-gray-400 hover:text-gray-600'}`}
                            onClick={() => handleSetStatus('ARCHIVE')}
                        >
                            Arsip
                        </button>
                    </div>
                </div>

                {/* Batch Actions */}
                <AnimatePresence>
                    {selectedBatches.length > 0 && (
                        <motion.div 
                            initial={{ opacity: 0, y: -20 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -20 }}
                            className="bg-red-50 text-red-700 px-6 py-4 rounded-3xl border border-red-100 flex justify-between items-center shadow-lg shadow-red-100/50"
                        >
                            <div className="flex items-center gap-3">
                                <AlertCircle size={20} className="text-red-500" />
                                <span className="font-bold text-sm uppercase tracking-tight">{selectedBatches.length} Jadwal Angkatan Terpilih</span>
                            </div>
                            <button
                                onClick={() => handleDelete(selectedBatches, true)}
                                disabled={isDeleting}
                                className="flex items-center gap-2 bg-red-600 hover:bg-red-700 text-white px-5 py-2.5 rounded-2xl text-xs font-black uppercase tracking-widest transition-all disabled:opacity-50 shadow-md shadow-red-200"
                            >
                                <Trash2 size={16} /> 
                                {isDeleting ? "Menghapus..." : "Hapus Permanen"}
                            </button>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* Table Section */}
                <div className="bg-white rounded-[2rem] border border-gray-100 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] overflow-hidden">
                    {loading ? (
                        <div className="p-24 text-center text-gray-400 flex flex-col items-center">
                            <Loader2 size={48} className="animate-spin text-violet-600 mb-4 opacity-50" />
                            <span className="font-black uppercase tracking-widest text-xs">Menyinkronkan Data...</span>
                        </div>
                    ) : filteredBatches.length === 0 ? (
                        <div className="p-24 text-center text-gray-400 border-2 border-dashed border-gray-50 m-4 rounded-[2rem] flex flex-col items-center">
                            <Search size={48} className="mb-4 opacity-10" />
                            <p className="font-bold uppercase tracking-widest text-xs">Jadwal tidak ditemukan</p>
                            <p className="text-[10px] mt-1 font-medium italic opacity-50">Coba ubah filter atau kata kunci pencarian Anda.</p>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                                <table className="w-full text-left border-separate border-spacing-0">
                                    <thead>
                                        <tr className="bg-gray-50/50 border-b border-gray-100 text-[9px] text-gray-400 uppercase font-black tracking-widest whitespace-nowrap">
                                            {user?.role === 'admin' && (
                                                <th className="px-4 py-3 w-10 text-center border-b border-gray-100">
                                                    <div className="flex items-center justify-center">
                                                        <input 
                                                            type="checkbox"
                                                            disabled={currentBatches.length === 0}
                                                            checked={currentBatches.length > 0 && currentBatches.every(b => selectedBatches.includes(b.id))}
                                                            onChange={handleSelectAll}
                                                            className="w-3.5 h-3.5 text-violet-600 rounded border-gray-300 focus:ring-violet-500 transition-all cursor-pointer"
                                                        />
                                                    </div>
                                                </th>
                                            )}
                                            <th className="px-2 py-3 border-b border-gray-100">Program</th>
                                            <th className="px-3 py-3 border-b border-gray-100">Kode</th>
                                            <th className="px-4 py-3 border-b border-gray-100 min-w-[180px]">Angkatan</th>
                                            <th className="px-4 py-3 text-center border-b border-gray-100">Mulai</th>
                                            <th className="px-4 py-3 text-center border-b border-gray-100">Selesai</th>
                                            <th className="px-4 py-3 text-center border-b border-gray-100">Status</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-50">
                                        {currentBatches.map((b) => (
                                            <tr 
                                                key={b.id} 
                                                onClick={() => navigate(`/schedules/${b._collection}/${b.id}`)}
                                                className="hover:bg-violet-50/30 transition-all cursor-pointer group"
                                            >
                                                {user?.role === 'admin' && (
                                                    <td className="px-4 py-2.5 text-center" onClick={e => e.stopPropagation()}>
                                                        <div className="flex items-center justify-center">
                                                            <input 
                                                                type="checkbox"
                                                                checked={selectedBatches.includes(b.id)}
                                                                onChange={(e) => handleSelectOne(e, b.id)}
                                                                className="w-3.5 h-3.5 text-violet-600 rounded border-gray-300 focus:ring-violet-500 cursor-pointer"
                                                            />
                                                        </div>
                                                    </td>
                                                )}
                                                <td className="px-2 py-2.5 whitespace-nowrap">
                                                    <span className={`text-[8px] font-black px-2 py-0.5 rounded-lg uppercase tracking-wider border ${
                                                        b.Program === 'BOOTCAMP' ? 'bg-violet-50 text-violet-600 border-violet-100' : 'bg-amber-50 text-amber-700 border-amber-100'
                                                    }`}>
                                                        {b.Program}
                                                    </span>
                                                </td>
                                                <td className="px-3 py-2.5 font-black text-gray-900 whitespace-nowrap text-[11px] tracking-tighter uppercase">{b.Kode_Kelas}</td>
                                                <td className="px-4 py-2.5">
                                                    <div className="flex flex-col">
                                                        <span className="text-[11px] font-black text-gray-800 uppercase tracking-tight group-hover:text-violet-600 transition-colors leading-tight line-clamp-1">
                                                            {b.Judul_Kelas || "Tanpa Judul"}
                                                        </span>
                                                        <span className="text-[8px] font-bold text-gray-400 mt-0.5 flex items-center gap-1 uppercase tracking-tighter">
                                                            {b.Total_Sesi || 0} Sesi
                                                        </span>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-2.5 text-center whitespace-nowrap">
                                                    <span className="text-[10px] font-bold text-gray-500">
                                                        {b._firstSessionDate ? new Date(b._firstSessionDate).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-2.5 text-center whitespace-nowrap">
                                                    <span className="text-[10px] font-bold text-gray-500">
                                                        {b._lastSessionDate ? new Date(b._lastSessionDate).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-2.5 text-center whitespace-nowrap" onClick={e => e.stopPropagation()}>
                                                    <div className="flex items-center justify-center gap-1.5">
                                                        {b.status === 'CANCEL' ? (
                                                            <span className="text-[8px] font-black bg-red-50 text-red-600 border border-red-100 px-2 py-1 rounded-lg uppercase tracking-widest">Batal</span>
                                                        ) : b._isArchived ? (
                                                            <span className="text-[8px] font-black bg-gray-100 text-gray-500 border border-gray-200 px-2 py-1 rounded-lg uppercase tracking-widest">Arsip</span>
                                                        ) : (
                                                            <div className="flex items-center gap-1.5">
                                                                <span className="text-[8px] font-black bg-emerald-50 text-emerald-600 border border-emerald-100 px-2.5 py-1 rounded-lg uppercase tracking-widest flex items-center gap-1">
                                                                    <div className="w-1 h-1 rounded-full bg-emerald-500"></div>
                                                                    Aktif
                                                                </span>
                                                                {user?.role === 'admin' && (
                                                                    <>
                                                                        <button
                                                                            onClick={() => navigate(`/schedules/${b._collection}/${b.id}`, { state: { autoOpenCancel: true } })}
                                                                            className="text-[8px] font-black bg-white text-red-600 border border-red-100 px-2 py-1 rounded-lg uppercase tracking-widest hover:bg-red-50 transition-all"
                                                                        >
                                                                            Batal
                                                                        </button>
                                                                        <button
                                                                            onClick={() => handleDelete([b.id], false)}
                                                                            disabled={isDeleting}
                                                                            className="p-1.5 bg-white text-gray-400 border border-gray-100 rounded-lg hover:bg-red-50 hover:text-red-600 transition-all"
                                                                            title="Hapus"
                                                                        >
                                                                            <Trash2 size={12} />
                                                                        </button>
                                                                    </>
                                                                )}
                                                            </div>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                        </div>
                    )}
                </div>

                {/* Pagination Section */}
                {!loading && filteredBatches.length > 0 && totalPages > 1 && (
                    <div className="bg-white rounded-2xl p-4 shadow-sm border border-gray-100 flex items-center justify-between">
                        <p className="text-xs font-bold text-gray-400 uppercase tracking-widest">
                            Halaman <span className="text-gray-900">{currentPage}</span> dari {totalPages}
                        </p>
                        <div className="flex gap-2">
                            <button
                                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                                disabled={currentPage === 1}
                                className="px-4 py-2 text-xs font-black uppercase tracking-widest text-violet-600 bg-violet-50 border border-violet-100 rounded-xl disabled:opacity-50 hover:bg-violet-100 transition-all"
                            >
                                Sebelumnya
                            </button>
                            <button
                                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                                disabled={currentPage === totalPages}
                                className="px-4 py-2 text-xs font-black uppercase tracking-widest text-violet-600 bg-violet-50 border border-violet-100 rounded-xl disabled:opacity-50 hover:bg-violet-100 transition-all"
                            >
                                Selanjutnya
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
            {/* Alert / Success Modal */}
            <AnimatePresence>
                {alertModal && (
                    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-gray-900/40 backdrop-blur-md">
                        <motion.div
                            initial={{ opacity: 0, scale: 0.9, y: 20 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.9, y: 20 }}
                            className="bg-white rounded-[2.5rem] shadow-2xl w-full max-w-sm overflow-hidden text-center p-8 border border-gray-100"
                        >
                            <div className={`w-20 h-20 rounded-3xl flex items-center justify-center mx-auto mb-6 shadow-lg ${
                                alertModal.type === 'success' ? 'bg-emerald-50 text-emerald-500 shadow-emerald-100' : 'bg-red-50 text-red-500 shadow-red-100'
                            }`}>
                                {alertModal.type === 'success' ? <CheckCircle2 size={40}/> : <XCircle size={40}/>}
                            </div>
                            <h3 className="text-2xl font-black text-gray-900 mb-2 uppercase tracking-tighter">{alertModal.title}</h3>
                            <p className="text-gray-500 text-sm font-medium leading-relaxed mb-8">
                                {alertModal.message}
                            </p>
                            <button
                                onClick={() => setAlertModal(null)}
                                className={`w-full py-4 text-white font-black uppercase tracking-widest text-xs rounded-2xl transition-all shadow-lg ${
                                    alertModal.type === 'success' ? 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-200' : 'bg-red-600 hover:bg-red-700 shadow-red-200'
                                }`}
                            >
                                Tutup Jendela
                            </button>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </>
    );
}
