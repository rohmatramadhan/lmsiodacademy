import { useState, useEffect } from 'react';
import {
    Search, Filter, MoreHorizontal, ChevronLeft, ChevronRight,
    Edit, Trash2, Shield, User, Download, Upload, Save, X, FileSpreadsheet, CheckCircle, AlertCircle, History, RefreshCw,
    Users2, CalendarCog
} from 'lucide-react';
import {
    collection, query, where, getDocs, limit, startAfter, orderBy,
    doc, updateDoc, deleteDoc, writeBatch, setDoc, addDoc
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { motion, AnimatePresence } from 'framer-motion';
import * as XLSX from 'xlsx';
import { parseSmartDate, formatDisplayDate, toInputDateFormat } from '../utils/dateUtils';
import { updateDashboardStats } from '../utils/dashboardStats';
import ImportExportSuccessModal from '../components/ImportExportSuccessModal';
import { showAlert } from '../utils/swal';

// === COLLECTION MAPPING ===
const COLLECTION_MAP = {
    BOOTCAMP: "users_bootcamp",
    WPB: "users_wpb",
    VL: "users_vl",
    MENTOR: "users_staff"
};

const ALL_PARTICIPANT_COLLECTIONS = ["users_bootcamp", "users_wpb", "users_vl"];
const ALL_COLLECTIONS = [...ALL_PARTICIPANT_COLLECTIONS, "users_staff"];

const getCollectionForProgram = (program) => {
    const p = (program || "").toUpperCase().trim();
    // Handle aliases
    if (p === "VIDEO LEARNING" || p === "VIDEO_LEARNING") return COLLECTION_MAP.VL;
    if (p === "COMMON") return "users_bootcamp"; // COMMON defaults to bootcamp
    return COLLECTION_MAP[p] || "users_bootcamp";
};

// Must match GAS FirestoreHelper.makeSafeDocId exactly
const makeSafeDocId = (text) => {
    if (!text) return "unknown_" + Date.now();
    return String(text)
        .replace(/[\/\\?#\[\]@!$&'()*+,;="<>:{}|]/g, "-")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 150);
};
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

export default function Users() {
    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(false);
    const [currentPage, setCurrentPage] = useState(1);
    const ITEMS_PER_PAGE = 50;
    const [searchTerm, setSearchTerm] = useState('');
    const [roleFilter, setRoleFilter] = useState('all'); // all, student, mentor
    const [projectFilter, setProjectFilter] = useState('all'); // all, has_project, no_project
    const [lastDoc, setLastDoc] = useState(null);
    const [isSearching, setIsSearching] = useState(false);

    // Edit Modal State
    const [editingUser, setEditingUser] = useState(null);
    const [isSaving, setIsSaving] = useState(false);

    // Export Modal State
    const [showExportModal, setShowExportModal] = useState(false);
    const [exportConfig, setExportConfig] = useState({
        format: 'xlsx', // xlsx, csv
        program: 'all', // all, BOOTCAMP, WPB, VL
        kodeBasis: '',
        kodeKelas: ''
    });
    const [isExporting, setIsExporting] = useState(false);

    // Import Modal State
    const [showImportModal, setShowImportModal] = useState(false);
    const [importFile, setImportFile] = useState(null);
    const [importPreview, setImportPreview] = useState([]);
    const [isImporting, setIsImporting] = useState(false);
    const [importLog, setImportLog] = useState(null);

    // Add User Modal State
    const [showAddModal, setShowAddModal] = useState(false);
    const [isCreating, setIsCreating] = useState(false);
    const [newUser, setNewUser] = useState({
        redeemCode: '',
        name: '',
        email: '',
        noWa: '',
        role: 'participant', // participant, mentor, admin
        program: 'BOOTCAMP',
        classCode: '',
        className: '',
        basis: 'ONLINE',
        projectCount: 0,
        tanggalSesiTerakhir: '' // Field baru untuk deadline project
    });

    // Success Modal State
    const [showSuccessModal, setShowSuccessModal] = useState(false);

    // Delete Modal State
    const [userToDelete, setUserToDelete] = useState(null);
    const [isDeleting, setIsDeleting] = useState(false);

    // Toast State
    const [toastMessage, setToastMessage] = useState(null);

    // Import/Export Success Modal State
    const [showImportSuccessModal, setShowImportSuccessModal] = useState(false);
    const [showExportSuccessModal, setShowExportSuccessModal] = useState(false);
    const [successModalData, setSuccessModalData] = useState({ totalRecords: 0, timestamp: null, fileName: '' });

    // Filter Kode Kelas
    const [kodeKelasFilter, setKodeKelasFilter] = useState('');

    // Bulk Edit Modal State
    const [showBulkEditModal, setShowBulkEditModal] = useState(false);
    const [bulkEditKodeKelas, setBulkEditKodeKelas] = useState('');
    const [bulkEditDate, setBulkEditDate] = useState('');
    const [isBulkSaving, setIsBulkSaving] = useState(false);
    const [bulkEditPreview, setBulkEditPreview] = useState([]);
    const [isLoadingPreview, setIsLoadingPreview] = useState(false);
    const [bulkEditResult, setBulkEditResult] = useState(null);

    // Navigation
    const navigate = useNavigate();
    const { user: currentUser } = useAuth();

    const fetchUsers = async (isNext = false) => {
        setLoading(true);
        try {
            // Determine which collections to query
            const targetCollections = (roleFilter === 'mentor' || roleFilter === 'admin' || roleFilter === 'class_manager')
                ? ["users_staff"]
                : (roleFilter === 'student')
                    ? ALL_PARTICIPANT_COLLECTIONS
                    : ALL_COLLECTIONS;

            let fetchedDocs = [];

            if (searchTerm) {
                setIsSearching(true);
                const termLower = searchTerm.toLowerCase();
                const searchLimit = 20;

                // Search across all target collections
                const searchPromises = targetCollections.flatMap(col => [
                    getDocs(query(collection(db, col),
                        where("Nama_Lower", ">=", termLower),
                        where("Nama_Lower", "<=", termLower + '\uf8ff'),
                        limit(searchLimit))),
                    getDocs(query(collection(db, col),
                        where("Kode_Redeem_Lower", ">=", termLower),
                        where("Kode_Redeem_Lower", "<=", termLower + '\uf8ff'),
                        limit(searchLimit)))
                ]);

                const snapshots = await Promise.all(searchPromises);

                // Merge and Deduplicate across all collections
                const seen = new Set();
                for (const snap of snapshots) {
                    for (const d of snap.docs) {
                        const uniqueKey = d.ref.path; // collection/docId is unique
                        if (!seen.has(uniqueKey)) {
                            seen.add(uniqueKey);
                            fetchedDocs.push(d);
                        }
                    }
                }

            } else {
                setIsSearching(false);

                // STRATEGI QUERY:
                // Jika kodeKelasFilter aktif: hanya kirim 1 where("Kode_Kelas") ke Firestore.
                // Filter lainnya (project, role) dilakukan client-side setelah data masuk.
                // Ini menghindari Firestore composite index error (equality + range pada field berbeda).
                const hasKelasFilter = !!kodeKelasFilter.trim();
                const hasRoleFilter = roleFilter !== 'all';
                const hasProjectFilter = projectFilter !== 'all';
                const hasAnyFilter = hasKelasFilter || hasRoleFilter || hasProjectFilter;
                
                // Gunakan limit kecil jika loading awal (idle). Gunakan limit besar jika sedang memfilter data.
                const dynamicLimit = hasAnyFilter ? 500 : 50;
                
                let constraints = [];

                if (hasKelasFilter) {
                    // Mode: filter kelas aktif — hanya 1 where, semua filter lain dilakukan client-side
                    constraints.push(where("Kode_Kelas", "==", kodeKelasFilter.trim().toUpperCase()));
                    constraints.push(limit(dynamicLimit)); // ambil data kelas ini
                } else {
                    // Mode: aman (menghindari composite index error & missing field error)
                    if (roleFilter !== 'all') {
                        let targetRole = roleFilter === 'student' ? 'participant' : roleFilter;
                        constraints.push(where("Role", "==", targetRole));
                    } else if (projectFilter === 'has_project') {
                        constraints.push(where("Project", ">", 0));
                        constraints.push(orderBy("Project", "desc"));
                    } else if (projectFilter === 'no_project') {
                        constraints.push(where("Project", "==", 0));
                    }
                    constraints.push(limit(dynamicLimit)); // Batasi dinamis untuk performa & biaya
                }

                // Query semua collections secara paralel
                const listPromises = targetCollections.map(col =>
                    getDocs(query(collection(db, col), ...constraints)).catch((err) => {
                        console.error(`Error querying ${col}:`, err.message);
                        return { docs: [] };
                    })
                );
                const listSnapshots = await Promise.all(listPromises);

                // Merge & deduplicate
                const seen = new Set();
                for (const snap of listSnapshots) {
                    for (const d of (snap.docs || [])) {
                        if (!seen.has(d.ref.path)) {
                            seen.add(d.ref.path);
                            fetchedDocs.push(d);
                        }
                    }
                }

                // Client-side filtering DILAKUKAN UNTUK SEMUA MODE
                // Hal ini memastikan filter ter-apply walau server-side hanya mengirim partial filter
                if (hasKelasFilter) {
                    fetchedDocs = fetchedDocs.filter(d => (d.data().Kode_Kelas || '').toUpperCase() === kodeKelasFilter.trim().toUpperCase());
                }

                if (roleFilter !== 'all') {
                    let tr = roleFilter === 'student' ? 'participant' : roleFilter;
                    fetchedDocs = fetchedDocs.filter(d => {
                        const r = (d.data().Role || 'participant').toLowerCase();
                        return r === tr;
                    });
                }

                if (projectFilter !== 'all') {
                    if (projectFilter === 'has_project') {
                        fetchedDocs = fetchedDocs.filter(d => (d.data().Project || 0) > 0);
                    } else if (projectFilter === 'no_project') {
                        fetchedDocs = fetchedDocs.filter(d => (d.data().Project || 0) === 0);
                    }
                }

                // Sort client-side: Berdasarkan tanggal masuk terbaru (Newest First)
                fetchedDocs.sort((a, b) => {
                    const aData = a.data();
                    const bData = b.data();
                    
                    // Deteksi field penanda waktu pendaftaran / import
                    const aDate = new Date(aData.CreatedAt || aData.Imported_At || aData.timestamp || 0).getTime();
                    const bDate = new Date(bData.CreatedAt || bData.Imported_At || bData.timestamp || 0).getTime();
                    
                    // Urutkan dari yang paling baru
                    if (aDate !== bDate) {
                        return bDate - aDate;
                    }

                    // Fallback ke abjad jika tidak ada tanggal atau tanggal sama persis
                    const aName = aData.Nama_Peserta || aData.Nama_Mentor || '';
                    const bName = bData.Nama_Peserta || bData.Nama_Mentor || '';
                    return aName.localeCompare(bName);
                });
            }

            // Process Data
            const normalizedUsers = fetchedDocs.map(normalizeUser);

            if (searchTerm) {
                normalizedUsers.sort((a, b) => a.name.localeCompare(b.name));
            }

            setUsers(normalizedUsers);

        } catch (err) {
            console.error("Error fetching users:", err);
            if (err.message.includes("requires an index")) {
                showAlert.info("Perlu Index", "Query requires a Firestore Index. Check console for the link to create it.");
            } else {
                showAlert.error("Error fetching data", err.message);
            }
        } finally {
            setLoading(false);
        }
    };

    // Debounce Search + Filter
    useEffect(() => {
        setCurrentPage(1);
        const timer = setTimeout(() => {
            fetchUsers();
        }, 600);
        return () => clearTimeout(timer);
    }, [searchTerm, roleFilter, projectFilter, kodeKelasFilter]);

    // PAGINATION LOGIC
    const totalPages = Math.max(1, Math.ceil(users.length / ITEMS_PER_PAGE));
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    const currentUsers = users.slice(startIndex, startIndex + ITEMS_PER_PAGE);

    // --- BULK EDIT LOGIC ---
    const fetchBulkPreview = async () => {
        if (!bulkEditKodeKelas.trim()) return;
        setIsLoadingPreview(true);
        setBulkEditPreview([]);
        setBulkEditResult(null);
        try {
            const kk = bulkEditKodeKelas.trim().toUpperCase();
            const snapshots = await Promise.all(
                ALL_PARTICIPANT_COLLECTIONS.map(col =>
                    getDocs(query(collection(db, col), where("Kode_Kelas", "==", kk)))
                        .catch(() => ({ docs: [] }))
                )
            );
            const results = [];
            const seen = new Set();
            for (const snap of snapshots) {
                for (const d of (snap.docs || [])) {
                    if (!seen.has(d.ref.path)) {
                        seen.add(d.ref.path);
                        results.push(normalizeUser(d));
                    }
                }
            }
            results.sort((a, b) => a.name.localeCompare(b.name));
            setBulkEditPreview(results);
        } catch (err) {
            showAlert.error('Gagal', 'Gagal mengambil preview: ' + err.message);
        } finally {
            setIsLoadingPreview(false);
        }
    };

    const handleBulkSave = async () => {
        if (!bulkEditDate || bulkEditPreview.length === 0) return;
        const { isConfirmed } = await showAlert.confirm(
            "Konfirmasi Bulk Edit",
            `Yakin ingin mengubah Tanggal Sesi Terakhir menjadi "${bulkEditDate}" untuk ${bulkEditPreview.length} siswa di kelas ${bulkEditKodeKelas}?`
        );
        if (!isConfirmed) return;

        setIsBulkSaving(true);
        setBulkEditResult(null);
        try {
            const BATCH_SIZE = 500;
            let totalUpdated = 0;

            // Group docs into batches of 500
            const chunks = [];
            for (let i = 0; i < bulkEditPreview.length; i += BATCH_SIZE) {
                chunks.push(bulkEditPreview.slice(i, i + BATCH_SIZE));
            }

            for (const chunk of chunks) {
                const batch = writeBatch(db);
                for (const user of chunk) {
                    const userCol = user._collection || 'users_bootcamp';
                    const userRef = doc(db, userCol, user.id);
                    batch.update(userRef, { Tanggal_Sesi_Terakhir: bulkEditDate });
                    totalUpdated++;
                }
                await batch.commit();
            }

            setBulkEditResult({ success: true, count: totalUpdated });
            // Refresh local preview data
            setBulkEditPreview(prev =>
                prev.map(u => ({ ...u, tanggalSesiTerakhir: bulkEditDate }))
            );
            // Refresh table if filter matches
            fetchUsers();
        } catch (err) {
            console.error('Bulk Save Error:', err);
            setBulkEditResult({ success: false, error: err.message });
        } finally {
            setIsBulkSaving(false);
        }
    };

    // Handle Edit
    const handleSaveUser = async (e) => {
        e.preventDefault();
        setIsSaving(true);
        try {
            const userCol = editingUser._collection || "users_bootcamp";
            const userRef = doc(db, userCol, editingUser.id);
            const updates = {
                Nama_Peserta: editingUser.name,
                Kode_Kelas: editingUser.classCode,
                Nama_Kelas: editingUser.className,
                Kode_Basis: editingUser.Kode_Basis || '',
                Email: editingUser.Email || '',
                No_WA: editingUser.No_WA || '',
                Project: parseInt(editingUser.projectCount) || 0,
                // Ensure search fields updated
                Nama_Lower: editingUser.name.toLowerCase()
            };

            // Tambahkan Tanggal_Sesi_Terakhir jika ada
            if (editingUser.tanggalSesiTerakhir !== undefined) {
                updates.Tanggal_Sesi_Terakhir = editingUser.tanggalSesiTerakhir || '';
            }

            await updateDoc(userRef, updates);

            setUsers(users.map(u => u.id === editingUser.id ? { ...editingUser, ...updates, projectCount: updates.Project } : u));
            setEditingUser(null);
            showAlert.success("Berhasil", "Data berhasil disimpan!");
        } catch (err) {
            console.error("Update failed:", err);
            showAlert.error("Gagal", "Gagal menyimpan: " + err.message);
        } finally {
            setIsSaving(false);
        }
    };

    const handleDeleteClick = (user) => {
        setUserToDelete(user);
    };

    const executeDelete = async () => {
        if (!userToDelete) return;
        setIsDeleting(true);
        try {
            const delCol = userToDelete._collection || "users_bootcamp";
            await deleteDoc(doc(db, delCol, userToDelete.id));
            setUsers(users.filter(u => u.id !== userToDelete.id));
            setUserToDelete(null);
        } catch (err) {
            showAlert.error("Gagal", "Gagal menghapus: " + err.message);
        } finally {
            setIsDeleting(false);
        }
    };

    // --- CREATE USER LOGIC ---
    const handleCreateUser = async (e) => {
        e.preventDefault();
        setIsCreating(true);

        // 1. Validasi
        if (!newUser.redeemCode || !newUser.name) {
            showAlert.error("Validasi Gagal", "Redeem Code dan Nama wajib diisi!");
            setIsCreating(false);
            return;
        }

        try {
            // 2. Cek Duplicate Redeem Code
            let targetCol;
            if (newUser.role === 'admin' || newUser.role === 'class_manager' || newUser.role === 'mentor') {
                targetCol = "users_staff";
            } else {
                targetCol = getCollectionForProgram(newUser.program);
            }
            const q = query(collection(db, targetCol), where("Kode_Redeem", "==", newUser.redeemCode));
            const snap = await getDocs(q);
            if (!snap.empty) {
                showAlert.error("Gagal", "Redeem Code ini sudah terpakai! Silakan ganti.");
                setIsCreating(false);
                return;
            }

            // 3. Generate ID (Consistent with Import/GAS) - UPPERCASE for consistency
            const program = (newUser.program || "COMMON").toUpperCase();
            const kKelas = (newUser.classCode || "GLOBAL").toUpperCase();
            const redeemUpper = newUser.redeemCode.trim().toUpperCase();
            const safeId = makeSafeDocId(program + "_" + kKelas + "_" + redeemUpper);

            // 4. Payload
            const payload = {
                Kode_Redeem: newUser.redeemCode.toUpperCase(), // CONVERT TO UPPERCASE
                Kode_Redeem_Lower: newUser.redeemCode.toLowerCase(),
                Nama_Peserta: newUser.name,
                Nama_Lower: newUser.name.toLowerCase(),
                Role: newUser.role,
                Program: program,
                Kode_Kelas: kKelas,
                Nama_Kelas: newUser.className || "",
                Kode_Basis: newUser.basis || "",
                Project: parseInt(newUser.projectCount) || 0,
                CreatedAt: new Date().toISOString(),

                // ðŸ”’ PROTECTION LABEL - Prevent AutoSync deletion
                Data_Source: "ADMIN_PANEL",
                Created_By_Admin: true
            };

            // Tambahkan Tanggal_Sesi_Terakhir jika diisi
            if (newUser.tanggalSesiTerakhir) {
                payload.Tanggal_Sesi_Terakhir = newUser.tanggalSesiTerakhir;
            }

            // Tambahkan Email & No_WA jika diisi
            payload.Email = newUser.email || '';
            payload.No_WA = newUser.noWa || '';

            // 5. Save
            await setDoc(doc(db, targetCol, safeId), payload);

            setShowSuccessModal(true); // Custom Success Modal
            setShowAddModal(false);
            setNewUser({
                redeemCode: '', name: '', email: '', noWa: '', role: 'participant',
                program: 'BOOTCAMP', classCode: '', className: '', basis: 'ONLINE', projectCount: 0,
                tanggalSesiTerakhir: ''
            });
            fetchUsers(); // Refresh

        } catch (err) {
            console.error("Create User Error:", err);
            showAlert.error("Gagal", "Gagal membuat user: " + err.message);
        } finally {
            setIsCreating(false);
        }
    };

    // --- EXPORT LOGIC ---
    const handleExport = async () => {
        setIsExporting(true);
        const exportTimestamp = new Date().toISOString();

        try {
            // Determine which collections to export from
            const exportCollections = exportConfig.program !== 'all'
                ? [getCollectionForProgram(exportConfig.program)]
                : ALL_PARTICIPANT_COLLECTIONS;

            // Apply filters
            let constraints = [];
            if (exportConfig.kodeBasis) {
                constraints.push(where("Kode_Basis", "==", exportConfig.kodeBasis));
            }
            if (exportConfig.kodeKelas) {
                constraints.push(where("Kode_Kelas", "==", exportConfig.kodeKelas));
            }

            // Query all target collections in parallel
            const exportPromises = exportCollections.map(col =>
                getDocs(query(collection(db, col), ...constraints)).catch(() => ({ docs: [], empty: true }))
            );
            const exportSnapshots = await Promise.all(exportPromises);

            // Merge all docs and deduplicate
            const seen = new Set();
            const allExportDocs = [];
            for (const snap of exportSnapshots) {
                for (const d of (snap.docs || [])) {
                    const key = d.data().Kode_Redeem || d.ref.path;
                    if (!seen.has(key)) {
                        seen.add(key);
                        allExportDocs.push(d);
                    }
                }
            }

            if (allExportDocs.length === 0) {
                showAlert.info("Informasi", "Tidak ada data yang cocok untuk diexport.");
                setIsExporting(false);
                return;
            }

            // Map Data
            const dataToExport = allExportDocs.map(doc => {
                const d = doc.data();
                return {
                    "Kode_Redeem": d.Kode_Redeem,
                    "Nama_Peserta": d.Nama_Peserta || d.Nama_Mentor,
                    "Email": d.Email || "",
                    "No_WA": d.No_WA || "",
                    "Role": d.Role,
                    "Program": d.Program,
                    "Kode_Kelas": d.Kode_Kelas,
                    "Nama_Kelas": d.Nama_Kelas,
                    "Nama_Kelas_Sertif": d.Nama_Kelas_Sertif || "",
                    "Kode_Basis": d.Kode_Basis,
                    "Jumlah_Project": d.Project || 0,
                    "Tanggal_Sesi_Terakhir": d.Tanggal_Sesi_Terakhir || ""
                };
            });

            // Create Workbook
            const worksheet = XLSX.utils.json_to_sheet(dataToExport);
            const workbook = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(workbook, worksheet, "Users");

            // Download
            const fileName = `Users_Export_${new Date().toLocaleDateString('id-ID').replace(/\//g, '-')}.${exportConfig.format}`;
            XLSX.writeFile(workbook, fileName);

            // Log Export to Firestore
            try {
                await addDoc(collection(db, "import_export_logs"), {
                    timestamp: exportTimestamp,
                    adminEmail: "admin@iodacademy.id", // TODO: Get from auth context
                    actionType: "export",
                    collectionTarget: "users",
                    totalRecords: dataToExport.length,
                    status: "success",
                    errorMessage: null,
                    metadata: {
                        fileName: fileName,
                        filters: {
                            program: exportConfig.program,
                            kodeBasis: exportConfig.kodeBasis,
                            kodeKelas: exportConfig.kodeKelas
                        }
                    }
                });
            } catch (logErr) {
                console.error("Failed to log export:", logErr);
                // Don't fail the export if logging fails
            }

            // Show Success Modal
            setSuccessModalData({
                totalRecords: dataToExport.length,
                timestamp: exportTimestamp,
                fileName: fileName
            });
            setShowExportSuccessModal(true);
            setShowExportModal(false);

        } catch (err) {
            console.error("Export Error:", err);
            showAlert.error("Gagal Export", err.message);

            // Log Failed Export
            try {
                await addDoc(collection(db, "import_export_logs"), {
                    timestamp: exportTimestamp,
                    adminEmail: "admin@iodacademy.id",
                    actionType: "export",
                    collectionTarget: "users",
                    totalRecords: 0,
                    status: "failed",
                    errorMessage: err.message,
                    metadata: { filters: exportConfig }
                });
            } catch (logErr) {
                console.error("Failed to log export error:", logErr);
            }
        } finally {
            setIsExporting(false);
        }
    };



    // --- COPY REDEEM ---
    const handleCopyRedeem = (code) => {
        navigator.clipboard.writeText(code);
        setToastMessage(`Kode Redeem ${code} disalin!`);
        setTimeout(() => setToastMessage(null), 3000);
    };

    // --- TEMPLATE DOWNLOAD ---
    const handleDownloadTemplate = () => {
        const headersPeserta = [
            {
                "Email": "rama@gmail.com",
                "No_WA": "6281234567890",
                "Kode_Redeem": "RAMABLG81",
                "Nama_Peserta": "Rama",
                "Role": "participant",
                "Program": "BOOTCAMP",
                "Kode_Kelas": "BLG81",
                "Nama_Kelas": "Legal Batch 5",
                "Kode_Basis": "BLG",
                "Jumlah_Project": "2",
                "Tanggal_Sesi_Terakhir": "24/01/2026",
                "Nama_Kelas_Sertif": "Legal Drafting Batch 5"
            }
        ];

        const headersStaff = [
            {
                "Email": "reza@iodacademy.id",
                "No_WA": "6280000000001",
                "Nama_Mentor": "Reza Mentor",
                "Role": "mentor",
                "Program": "ALL",
                "Kode_Basis": "ONLINE",
                "Daftar_Kelas": "ALL",
                "Kode_Redeem": "MENTOR_REZA",
                "Jumlah_Project": "0"
            },
            {
                "Email": "syeril@iodacademy.id",
                "No_WA": "6280000000002",
                "Nama_Mentor": "Syeril Admin",
                "Role": "admin",
                "Program": "COMMON",
                "Kode_Basis": "ONLINE",
                "Daftar_Kelas": "COMMON",
                "Kode_Redeem": "ADMIN_SYERIL",
                "Jumlah_Project": "0"
            }
        ];

        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(headersPeserta), "Template_Peserta");
        XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(headersStaff), "Template_Staff");
        XLSX.writeFile(workbook, "Template_Import_Users.xlsx");
    };

    // --- IMPORT LOGIC ---
    const handleFileRead = (e) => {
        const file = e.target.files[0];
        if (file) {
            setImportFile(file);
            const reader = new FileReader();
            reader.onload = (evt) => {
                const bstr = evt.target.result;
                const wb = XLSX.read(bstr, { type: 'binary' });
                
                // Baca semua sheet satu per satu dan gabungkan
                let data = [];
                for (const wsname of wb.SheetNames) {
                    const ws = wb.Sheets[wsname];
                    data = data.concat(XLSX.utils.sheet_to_json(ws, { raw: false, dateNF: 'dd/mm/yyyy' }));
                }

                setImportPreview(data.slice(0, 5)); // Preview top 5
                setImportLog(null);
            };
            reader.readAsBinaryString(file);
        }
    };

    const handleImportSync = async () => {
        if (!importFile) return;
        setIsImporting(true);
        const importTimestamp = new Date().toISOString();
        const importStartTime = Date.now();

        // Generate unique batch ID untuk tracking
        const batchId = `import_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

        const reader = new FileReader();

        reader.onload = async (evt) => {
            try {
                const bstr = evt.target.result;
                const wb = XLSX.read(bstr, { type: 'binary' });
                
                // Baca semua sheet satu per satu dan gabungkan
                let data = [];
                for (const wsname of wb.SheetNames) {
                    const ws = wb.Sheets[wsname];
                    data = data.concat(XLSX.utils.sheet_to_json(ws, { raw: false, dateNF: 'dd/mm/yyyy' }));
                }

                if (data.length === 0) throw new Error("File kosong!");

                // Logic Batch Write
                // Firestore batch limit is 500 actions
                const BATCH_SIZE = 500;
                let chunks = [];
                for (let i = 0; i < data.length; i += BATCH_SIZE) {
                    chunks.push(data.slice(i, i + BATCH_SIZE));
                }

                let totalWritten = 0;

                for (let chunk of chunks) {
                    const batch = writeBatch(db);

                    chunk.forEach(row => {
                        // Map Columns (Auto-detect common aliases)
                        const redeem = row["Kode_Redeem"] || row["Redeem Code"] || row["Kode Redeem"] || row["Redeem"];
                        if (!redeem) return; // Skip invalid

                        const program = row["Program"] || "COMMON";
                        const kKelas = row["Kode_Kelas"] || row["Kode Kelas"] || row["Class Code"] || "GLOBAL";
                        const roleRaw = String(row["Role"] || "participant").toLowerCase();
                        let role = "participant";
                        if (roleRaw === 'admin') role = 'admin';
                        else if (roleRaw === 'mentor') role = 'mentor';

                        // ID Generation Protocol (Same as GAS) - UPPERCASE untuk konsistensi
                        const redeemUpper = String(redeem).trim().toUpperCase();
                        const programUpper = program.toUpperCase();
                        const kKelasUpper = String(kKelas).toUpperCase();
                        const safeId = makeSafeDocId(programUpper + "_" + kKelasUpper + "_" + redeemUpper);
                        
                        // Rule Khusus: Role admin, class_manager & mentor HARUS masuk users_staff
                        let rowCollection;
                        if (role === 'admin' || role === 'class_manager' || role === 'mentor') {
                            rowCollection = "users_staff";
                        } else {
                            rowCollection = getCollectionForProgram(program);
                        }
                        
                        const docRef = doc(db, rowCollection, safeId);

                        const nama = row["Nama_Peserta"] || row["Nama_Mentor"] || row["Nama Lengkap"] || row["Nama"] || "";

                        // Parse Daftar_Kelas untuk Administrator dan Mentor
                        const daftarKelasRaw = row["Daftar_Kelas"] || row["Daftar Kelas"];
                        let daftarKelas = null;
                        if (daftarKelasRaw) {
                            if (String(daftarKelasRaw).toUpperCase() === "ALL") {
                                daftarKelas = "ALL";
                            } else {
                                // Asumsi list dipisah koma (contoh: "COMMON, WPB") kalau bukan ALL
                                daftarKelas = String(daftarKelasRaw).split(',').map(s => s.trim().toUpperCase());
                            }
                        } else if (role === 'admin') {
                            daftarKelas = ["COMMON"];
                        } else if (role === 'mentor') {
                            daftarKelas = "ALL";
                        }

                        // Smart Date Parsing untuk Tanggal_Sesi_Terakhir
                        // Support berbagai variasi nama kolom (case-insensitive)
                        let tanggalSesiInput = "";
                        const possibleDateColumns = [
                            "Tanggal_Sesi_Terakhir",
                            "Tanggal Sesi Terakhir",
                            "tanggal_sesi_terakhir",
                            "tanggal sesi terakhir",
                            "Tanggal Sesi",
                            "Tgl_Sesi_Terakhir",
                            "Tgl Sesi Terakhir"
                        ];

                        for (const colName of possibleDateColumns) {
                            if (row[colName]) {
                                tanggalSesiInput = row[colName];
                                break;
                            }
                        }

                        const tanggalSesiParsed = parseSmartDate(tanggalSesiInput);

                        // Debug log untuk cek apakah terdeteksi
                        if (tanggalSesiInput) {

                            console.log('Tanggal input:', tanggalSesiInput, 'â†’ Parsed:', tanggalSesiParsed);
                        }

                        const payload = {
                            Kode_Redeem: redeemUpper, // UPPERCASE untuk ID consistency
                            Kode_Redeem_Lower: String(redeem).trim(), // Value ASLI dari Excel (tanpa diubah case-nya)
                            Nama_Lower: nama.toLowerCase(),
                            Role: role,
                            Program: program,
                            Kode_Kelas: String(kKelas),
                            Nama_Kelas: row["Nama_Kelas"] || row["Nama Kelas"] || row["Class Name"] || "",
                            Nama_Kelas_Sertif: row["Nama_Kelas_Sertif"] || row["Nama Kelas Sertif"] || row["Judul Kelas Untuk Sertif"] || "",
                            Kode_Basis: row["Kode_Basis"] || row["Basis"] || "",
                            Project: parseInt(String(row["Jumlah_Project"] || row["Jumlah Project"] || row["Project"] || "0").replace(/[^0-9]/g, '')) || 0,
                            // Kontak siswa — WAJIB ada agar notifikasi berjalan (cancel/pindah kelas)
                            Email: String(row["Email"] || row["Email Siswa"] || row["email"] || "").trim(),
                            No_WA: String(row["No_WA"] || row["No WA"] || row["Nomor WA"] || row["WhatsApp"] || row["no_wa"] || "").trim(),

                            // Tracking fields untuk rollback
                            Import_Batch_ID: batchId,
                            Nama_File_Import: importFile.name,
                            Imported_At: importTimestamp,

                            // ðŸ”’ PROTECTION LABEL - Prevent AutoSync deletion
                            Data_Source: "ADMIN_PANEL",
                            Created_By_Admin: true // Tetap true walau admin untuk tracking dashboard
                        };

                        if (role === 'admin' || role === 'mentor') {
                            payload.Nama_Mentor = nama;
                            if (daftarKelas) payload.Daftar_Kelas = daftarKelas;
                        } else {
                            payload.Nama_Peserta = nama;
                        }

                        // Tambahkan Tanggal_Sesi_Terakhir jika valid
                        if (tanggalSesiParsed) {
                            payload.Tanggal_Sesi_Terakhir = tanggalSesiParsed;
                        }

                        batch.set(docRef, payload, { merge: true });
                        totalWritten++;
                    });

                    await batch.commit();
                }

                // Log Import Success to Firestore
                const importDuration = Date.now() - importStartTime;

                try {
                    await addDoc(collection(db, "import_export_logs"), {
                        id: batchId, // Simpan batch ID sebagai reference
                        timestamp: importTimestamp,
                        adminEmail: "admin@iodacademy.id", // TODO: Get from auth context
                        actionType: "import",
                        collectionTarget: "users",
                        totalRecords: totalWritten,
                        status: "success",
                        errorMessage: null,
                        metadata: {
                            fileName: importFile.name,
                            fileSize: importFile.size,
                            duration: importDuration,
                            batchId: batchId
                        }
                    });
                } catch (logErr) {
                    console.error("Failed to log import:", logErr);
                    // Don't fail the import if logging fails
                }

                // Show Success Modal
                setSuccessModalData({
                    totalRecords: totalWritten,
                    timestamp: importTimestamp,
                    fileName: importFile.name
                });
                setShowImportSuccessModal(true);
                setShowImportModal(false);
                setImportLog(null);
                fetchUsers(); // Refresh list

                // Update Dashboard Statistics
                console.log('📊 Updating dashboard statistics after import...');
                updateDashboardStats().then(result => {
                    if (result.success) {
                        console.log('✅ Dashboard statistics updated successfully!');
                    } else {
                        console.warn('âš ï¸ Failed to update dashboard statistics:', result.error);
                    }
                }).catch(err => {
                    console.error('âŒ Error updating dashboard statistics:', err);
                });

            } catch (err) {
                console.error("Import Error:", err);
                setImportLog("Gagal Import: " + err.message);

                // Log Failed Import
                try {
                    await addDoc(collection(db, "import_export_logs"), {
                        timestamp: importTimestamp,
                        adminEmail: "admin@iodacademy.id",
                        actionType: "import",
                        collectionTarget: "users",
                        totalRecords: 0,
                        status: "failed",
                        errorMessage: err.message,
                        metadata: {
                            fileName: importFile ? importFile.name : "Unknown"
                        }
                    });
                } catch (logErr) {
                    console.error("Failed to log import error:", logErr);
                }
            } finally {
                setIsImporting(false);
            }
        };
        reader.readAsBinaryString(importFile);
    };


    return (
        <div className="space-y-6">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-[#2e1a47]">User Management</h1>
                    <p className="text-gray-500 text-sm">Kelola data Siswa dan Mentor</p>
                </div>


                <div className="flex gap-1.5 md:gap-2">
                    <button
                        onClick={() => navigate('/tools')}
                        className="flex items-center gap-1 md:gap-2 px-2 md:px-4 py-1.5 md:py-2 bg-white border border-gray-200 rounded-xl text-xs md:text-sm font-medium hover:bg-gray-50"
                        title="Lihat Riwayat"
                    >
                        <History size={14} className="md:w-4 md:h-4" />
                        <span className="hidden sm:inline">Lihat Riwayat</span>
                    </button>
                    <button
                        onClick={() => setShowExportModal(true)}
                        className="flex items-center gap-1 md:gap-2 px-2 md:px-4 py-1.5 md:py-2 bg-white border border-gray-200 rounded-xl text-xs md:text-sm font-medium hover:bg-gray-50"
                        title="Export Data"
                    >
                        <Download size={14} className="md:w-4 md:h-4" />
                        <span className="hidden sm:inline">Export Data</span>
                    </button>
                    <button
                        onClick={() => setShowImportModal(true)}
                        className="flex items-center gap-1 md:gap-2 px-2 md:px-4 py-1.5 md:py-2 bg-white border border-gray-200 rounded-xl text-xs md:text-sm font-medium hover:bg-gray-50"
                        title="Import Data"
                    >
                        <Upload size={14} className="md:w-4 md:h-4" />
                        <span className="hidden sm:inline">Import Data</span>
                    </button>
                    <button
                        onClick={() => {
                            setBulkEditKodeKelas(kodeKelasFilter || '');
                            setBulkEditDate('');
                            setBulkEditPreview([]);
                            setBulkEditResult(null);
                            setShowBulkEditModal(true);
                        }}
                        className="flex items-center gap-1 md:gap-2 px-2 md:px-4 py-1.5 md:py-2 bg-emerald-600 text-white rounded-xl text-xs md:text-sm font-bold hover:bg-emerald-700"
                        title="Bulk Edit per Kode Kelas"
                    >
                        <CalendarCog size={14} className="md:w-4 md:h-4" />
                        <span className="hidden sm:inline">Bulk Edit Kelas</span>
                    </button>
                    <button
                        onClick={() => setShowAddModal(true)}
                        className="flex items-center gap-1 md:gap-2 px-2 md:px-4 py-1.5 md:py-2 bg-[#652f8e] text-white rounded-xl text-xs md:text-sm font-bold hover:bg-[#7e3cb0]"
                        title="Tambah User"
                    >
                        <User size={14} className="md:w-4 md:h-4" />
                        <span className="hidden sm:inline">Tambah User</span>
                    </button>
                    <button
                        onClick={() => fetchUsers()}
                        className="flex items-center gap-1 md:gap-2 px-2 md:px-4 py-1.5 md:py-2 bg-[#FFC107] text-black rounded-xl text-xs md:text-sm font-bold hover:bg-[#ffca28]"
                        title="Refresh Data"
                    >
                        <RefreshCw size={14} className="md:w-4 md:h-4" />
                        <span className="hidden lg:inline">Refresh Data</span>
                    </button>
                </div>
            </div>

            {/* Filters */}
            <div className="bg-white p-4 rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 flex flex-wrap gap-4 items-center">
                <div className="flex-1 min-w-[200px] relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
                    <input
                        type="text"
                        placeholder="Cari Kode Redeem / Nama..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full pl-9 pr-4 py-2 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-[#652f8e]/20 outline-none"
                    />
                </div>

                <div className="flex items-center gap-2">
                    <Filter className="w-4 h-4 text-gray-400" />
                    <select
                        value={roleFilter}
                        onChange={(e) => setRoleFilter(e.target.value)}
                        className="bg-gray-50 border-none rounded-xl py-2 pl-3 pr-8 focus:ring-0 outline-none text-sm font-medium"
                    >
                        <option value="all">Semua Role</option>
                        <option value="student">Student</option>
                        <option value="mentor">Mentor</option>
                        <option value="class_manager">Class Manager</option>
                        <option value="admin">Admin</option>
                    </select>
                </div>

                <div className="flex items-center gap-2">
                    <Filter className="w-4 h-4 text-gray-400" />
                    <select
                        value={projectFilter}
                        onChange={(e) => setProjectFilter(e.target.value)}
                        className="bg-gray-50 border-none rounded-xl py-2 pl-3 pr-8 focus:ring-0 outline-none text-sm font-medium"
                    >
                        <option value="all">Semua</option>
                        <option value="has_project">Project</option>
                        <option value="no_project">Non Project</option>
                    </select>
                </div>

                {/* Filter Kode Kelas */}
                <div className="flex items-center gap-2 relative">
                    <Users2 className="w-4 h-4 text-gray-400 shrink-0" />
                    <input
                        type="text"
                        placeholder="Filter Kode Kelas..."
                        value={kodeKelasFilter}
                        onChange={(e) => setKodeKelasFilter(e.target.value.toUpperCase())}
                        className="bg-gray-50 border-none rounded-xl py-2 pl-2 pr-8 focus:ring-2 focus:ring-[#652f8e]/20 outline-none text-sm font-medium w-44"
                    />
                    {kodeKelasFilter && (
                        <button
                            onClick={() => setKodeKelasFilter('')}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                        >
                            <X size={14} />
                        </button>
                    )}
                </div>
            </div>

            {/* Table */}
            <div className="bg-white rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full">
                        <thead className="bg-[#fdfaff] border-b border-gray-100 sticky top-0 z-10">
                            <tr>
                                <th className="text-left py-4 px-6 font-semibold text-gray-500 text-[10px] md:text-xs uppercase tracking-wider w-[25%]">User Info</th>
                                <th className="text-left py-4 px-6 font-semibold text-gray-500 text-[10px] md:text-xs uppercase tracking-wider w-[20%]">Kode Redeem</th>
                                <th className="text-left py-4 px-6 font-semibold text-gray-500 text-[10px] md:text-xs uppercase tracking-wider w-[20%]">Kelas & Program</th>
                                <th className="text-left py-4 px-6 font-semibold text-gray-500 text-[10px] md:text-xs uppercase tracking-wider w-[15%]">Project</th>
                                <th className="text-left py-4 px-6 font-semibold text-gray-500 text-[10px] md:text-xs uppercase tracking-wider w-[10%]">Status</th>
                                <th className="text-right py-4 px-6 font-semibold text-gray-500 text-[10px] md:text-xs uppercase tracking-wider w-[10%]">Action</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                            {currentUsers.map((user) => (
                                <tr key={user.id} className="hover:bg-gray-50 transition-colors">
                                    <td className="py-4 px-6 max-w-[100px] md:max-w-[200px]">
                                        <div>
                                            <p className="font-bold text-[10px] md:text-sm text-[#2e1a47] truncate" title={user.name}>{user.name}</p>
                                            <p className="text-[10px] md:text-xs text-gray-400 capitalize truncate">{user.role}</p>
                                        </div>
                                    </td>
                                    <td className="py-4 px-6 max-w-[100px] md:max-w-[150px]">
                                        <span
                                            onClick={() => handleCopyRedeem(user.redeemCode)}
                                            className="font-mono text-[10px] md:text-xs bg-gray-100 px-2 py-1 rounded cursor-pointer hover:bg-gray-200 active:bg-gray-300 transition-colors block truncate text-center"
                                            title="Klik untuk copy"
                                        >
                                            {user.redeemCode}
                                        </span>
                                    </td>
                                    <td className="py-4 px-6 max-w-[100px] md:max-w-[180px]">
                                        <p className="text-[10px] md:text-sm font-medium truncate" title={user.className}>{user.className}</p>
                                        <p className="text-[10px] md:text-xs text-gray-400 truncate">{user.classCode}</p>
                                    </td>
                                    <td className="py-4 px-6 max-w-[80px] md:max-w-[120px]">
                                        <span className={`text-[10px] md:text-xs font-medium px-2 py-1 rounded-full block truncate text-center ${user.projectCount > 0 ? 'bg-blue-50 text-blue-700' : 'bg-gray-100 text-gray-500'}`}>
                                            {user.projectCount > 0 ? `${user.projectCount} Project` : 'No'}
                                        </span>
                                    </td>
                                    <td className="py-4 px-6 max-w-[80px] md:max-w-[100px]">
                                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] md:text-xs font-medium bg-green-50 text-green-700 border border-green-100 w-full justify-center">
                                            <div className="w-1.5 h-1.5 rounded-full bg-green-500 shrink-0"></div>
                                            <span className="truncate">Active</span>
                                        </span>
                                    </td>
                                    <td className="py-4 px-6 text-right whitespace-nowrap">
                                        <div className="flex items-center justify-end gap-2 text-[10px] md:text-sm">
                                            {/* Restrict editing staff for Class Manager */}
                                            {!(currentUser?.role === 'class_manager' && (user.role === 'admin' || user.role === 'class_manager')) && (
                                                <>
                                                    <button
                                                        onClick={() => setEditingUser(user)}
                                                        className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-xl transition-colors" title="Edit">
                                                        <Edit size={16} />
                                                    </button>
                                                    <button
                                                        onClick={() => handleDeleteClick(user)}
                                                        className="p-1.5 text-red-600 hover:bg-red-50 rounded-xl transition-colors" title="Delete">
                                                        <Trash2 size={16} />
                                                    </button>
                                                </>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))}

                            {!loading && users.length === 0 && (
                                <tr>
                                    <td colSpan="6" className="text-center py-12 text-gray-400">
                                        Tidak ada data user ditemukan.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Info & Pagination */}
                <div className="p-4 border-t border-gray-100 flex flex-col md:flex-row justify-between items-center gap-4">
                    <span className="text-sm text-gray-500 font-medium">
                        {loading ? 'Sedang memuat data...' : `Menampilkan baris ${users.length > 0 ? startIndex + 1 : 0} - ${Math.min(startIndex + ITEMS_PER_PAGE, users.length)} dari ${users.length} data termuat`}
                    </span>
                    
                    {totalPages > 1 && (
                        <div className="flex items-center gap-2">
                            <button
                                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                                disabled={currentPage === 1}
                                className="px-3 py-1.5 text-sm font-bold text-[#652f8e] bg-purple-50 border border-purple-100 rounded-xl disabled:opacity-50 hover:bg-purple-100 transition-colors"
                            >
                                Sebelumnya
                            </button>
                            <span className="text-sm font-medium text-gray-600 px-2 lg:px-4">
                                {currentPage} / {totalPages}
                            </span>
                            <button
                                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                                disabled={currentPage === totalPages}
                                className="px-3 py-1.5 text-sm font-bold text-[#652f8e] bg-purple-50 border border-purple-100 rounded-xl disabled:opacity-50 hover:bg-purple-100 transition-colors"
                            >
                                Selanjutnya
                            </button>
                        </div>
                    )}
                </div>
            </div>

            {/* Edit Modal */}
            <AnimatePresence>
                {editingUser && (
                    <motion.div
                        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
                    >
                        <motion.div
                            initial={{ scale: 0.95 }} animate={{ scale: 1 }} exit={{ scale: 0.95 }}
                            className="bg-white rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
                        >
                            <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-gray-50 shrink-0">
                                <h3 className="font-bold text-lg">Edit User</h3>
                                <button type="button" onClick={() => setEditingUser(null)}><X size={20} className="text-gray-400 hover:text-gray-600" /></button>
                            </div>

                            <form onSubmit={handleSaveUser} className="p-6 space-y-4 overflow-y-auto flex-1">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Nama Lengkap</label>
                                    <input
                                        type="text"
                                        value={editingUser.name}
                                        onChange={(e) => setEditingUser({ ...editingUser, name: e.target.value })}
                                        className="w-full px-3 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#652f8e]/20 outline-none"
                                    />
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">Kode Kelas</label>
                                        <input
                                            type="text"
                                            value={editingUser.classCode}
                                            onChange={(e) => setEditingUser({ ...editingUser, classCode: e.target.value })}
                                            className="w-full px-3 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#652f8e]/20 outline-none"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">Nama Kelas</label>
                                        <input
                                            type="text"
                                            value={editingUser.className}
                                            onChange={(e) => setEditingUser({ ...editingUser, className: e.target.value })}
                                            className="w-full px-3 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#652f8e]/20 outline-none"
                                        />
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Jumlah Project</label>
                                    <input
                                        type="number"
                                        min="0"
                                        value={editingUser.projectCount}
                                        onChange={(e) => setEditingUser({ ...editingUser, projectCount: e.target.value })}
                                        className="w-full px-3 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#652f8e]/20 outline-none"
                                    />
                                    <p className="text-xs text-gray-400 mt-1">Isi 0 jika tidak membeli project.</p>
                                </div>

                                {/* Tanggal Sesi Terakhir */}
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Tanggal Sesi Terakhir</label>
                                    <input
                                        type="date"
                                        value={editingUser.tanggalSesiTerakhir || ''}
                                        onChange={(e) => setEditingUser({ ...editingUser, tanggalSesiTerakhir: e.target.value })}
                                        className="w-full px-3 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#652f8e]/20 outline-none"
                                    />
                                    <p className="text-xs text-gray-400 mt-1">Digunakan untuk menghitung deadline pengumpulan project.</p>
                                </div>

                                {/* Kontak Siswa */}
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                                        <input
                                            type="email"
                                            placeholder="siswa@gmail.com"
                                            value={editingUser.Email || ''}
                                            onChange={(e) => setEditingUser({ ...editingUser, Email: e.target.value })}
                                            className="w-full px-3 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#652f8e]/20 outline-none text-sm"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">
                                            No. WhatsApp
                                            <span className="ml-1 text-gray-400 font-normal text-xs">(awali 62)</span>
                                        </label>
                                        <input
                                            type="text"
                                            placeholder="628xxxxxxxxxx"
                                            value={editingUser.No_WA || ''}
                                            onChange={(e) => setEditingUser({ ...editingUser, No_WA: e.target.value })}
                                            className="w-full px-3 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#652f8e]/20 outline-none font-mono text-sm"
                                        />
                                    </div>
                                </div>

                                {/* Kode Basis */}
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Kode Basis</label>
                                    <input
                                        type="text"
                                        placeholder="Contoh: BLG, BHR, OSS"
                                        value={editingUser.Kode_Basis || ''}
                                        onChange={(e) => setEditingUser({ ...editingUser, Kode_Basis: e.target.value.toUpperCase() })}
                                        className="w-full px-3 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#652f8e]/20 outline-none font-mono text-sm"
                                    />
                                </div>

                                {/* Placeholder for Score Editing as requested */}


                                <div className="flex gap-3 pt-2">
                                    <button
                                        type="button"
                                        onClick={() => setEditingUser(null)}
                                        className="flex-1 py-2.5 px-4 border border-gray-200 rounded-xl font-medium text-gray-600 hover:bg-gray-50"
                                    >
                                        Batal
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={isSaving}
                                        className="flex-1 py-2.5 px-4 bg-[#FFC107] text-black rounded-xl font-bold hover:bg-[#ffca28] disabled:opacity-70 flex items-center justify-center gap-2"
                                    >
                                        {isSaving ? 'Menyimpan...' : <> <Save size={18} /> Simpan Data </>}
                                    </button>
                                </div>
                            </form>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Export Modal */}
            <AnimatePresence>
                {showExportModal && (
                    <motion.div
                        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
                    >
                        <motion.div
                            initial={{ scale: 0.95 }} animate={{ scale: 1 }} exit={{ scale: 0.95 }}
                            className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
                        >
                            <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-gray-50 shrink-0">
                                <h3 className="font-bold text-lg">Export Data</h3>
                                <button type="button" onClick={() => setShowExportModal(false)}><X size={20} className="text-gray-400 hover:text-gray-600" /></button>
                            </div>

                            <div className="p-6 space-y-4 overflow-y-auto flex-1">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">1. Format File</label>
                                    <div className="flex gap-4">
                                        <label className="flex items-center gap-2 cursor-pointer">
                                            <input type="radio" name="format" checked={exportConfig.format === 'xlsx'} onChange={() => setExportConfig({ ...exportConfig, format: 'xlsx' })} />
                                            <span className="text-sm">Excel (.xlsx)</span>
                                        </label>
                                        <label className="flex items-center gap-2 cursor-pointer">
                                            <input type="radio" name="format" checked={exportConfig.format === 'csv'} onChange={() => setExportConfig({ ...exportConfig, format: 'csv' })} />
                                            <span className="text-sm">CSV (.csv)</span>
                                        </label>
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">2. Filter Program</label>
                                    <select
                                        className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm bg-white"
                                        value={exportConfig.program}
                                        onChange={(e) => setExportConfig({ ...exportConfig, program: e.target.value })}
                                    >
                                        <option value="all">Semua Program</option>
                                        <option value="BOOTCAMP">Bootcamp</option>
                                        <option value="WPB">WPB</option>
                                        <option value="VL">Video Learning</option>
                                    </select>
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-2">Kode Basis (Opsional)</label>
                                        <input type="text" placeholder="Semua" className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm"
                                            value={exportConfig.kodeBasis} onChange={(e) => setExportConfig({ ...exportConfig, kodeBasis: e.target.value })}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-2">Kode Kelas (Opsional)</label>
                                        <input type="text" placeholder="Semua" className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm"
                                            value={exportConfig.kodeKelas} onChange={(e) => setExportConfig({ ...exportConfig, kodeKelas: e.target.value })}
                                        />
                                    </div>
                                </div>

                                <button
                                    onClick={handleExport}
                                    disabled={isExporting}
                                    className="w-full py-3 bg-[#FFC107] text-black font-bold rounded-xl hover:bg-[#ffca28] disabled:opacity-70 flex items-center justify-center gap-2 mt-4"
                                >
                                    {isExporting ? 'Sedang Export...' : <><Download size={18} /> Download Data Now</>}
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Bulk Edit Modal */}
            <AnimatePresence>
                {showBulkEditModal && (
                    <motion.div
                        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
                    >
                        <motion.div
                            initial={{ scale: 0.95 }} animate={{ scale: 1 }} exit={{ scale: 0.95 }}
                            className="bg-white rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
                        >
                            {/* Header */}
                            <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-emerald-50">
                                <div>
                                    <h3 className="font-bold text-lg text-emerald-800">Bulk Edit per Kode Kelas</h3>
                                    <p className="text-xs text-emerald-600 mt-0.5">Update Tanggal Sesi Terakhir untuk semua siswa dalam satu kelas</p>
                                </div>
                                <button onClick={() => setShowBulkEditModal(false)}><X size={20} className="text-gray-400 hover:text-gray-600" /></button>
                            </div>

                            {/* Body */}
                            <div className="p-6 space-y-5 overflow-y-auto flex-1">

                                {/* Step 1: Kode Kelas */}
                                <div>
                                    <label className="block text-sm font-semibold text-gray-700 mb-2">
                                        <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-600 text-white text-xs mr-2 font-bold">1</span>
                                        Masukkan Kode Kelas Target
                                    </label>
                                    <div className="flex gap-2">
                                        <input
                                            type="text"
                                            placeholder="Contoh: BLG81"
                                            value={bulkEditKodeKelas}
                                            onChange={(e) => {
                                                setBulkEditKodeKelas(e.target.value.toUpperCase());
                                                setBulkEditPreview([]);
                                                setBulkEditResult(null);
                                            }}
                                            className="flex-1 px-3 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-emerald-500/20 outline-none text-sm font-mono font-medium uppercase"
                                        />
                                        <button
                                            onClick={fetchBulkPreview}
                                            disabled={!bulkEditKodeKelas.trim() || isLoadingPreview}
                                            className="px-4 py-2 bg-emerald-600 text-white text-sm font-bold rounded-xl hover:bg-emerald-700 disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap"
                                        >
                                            {isLoadingPreview ? (
                                                <><RefreshCw size={14} className="animate-spin" /> Loading...</>
                                            ) : (
                                                <><Search size={14} /> Preview</>
                                            )}
                                        </button>
                                    </div>
                                </div>

                                {/* Preview List */}
                                {bulkEditPreview.length > 0 && (
                                    <div>
                                        <div className="flex items-center justify-between mb-2">
                                            <span className="text-sm font-semibold text-gray-700">
                                                Ditemukan <span className="text-emerald-600 font-bold">{bulkEditPreview.length}</span> siswa
                                            </span>
                                            <span className="text-xs text-gray-400">Kelas: {bulkEditKodeKelas}</span>
                                        </div>
                                        <div className="border border-gray-100 rounded-xl overflow-auto max-h-48 divide-y divide-gray-50">
                                            {bulkEditPreview.map((u, i) => (
                                                <div key={u.id} className="flex items-center justify-between px-4 py-2.5 hover:bg-gray-50">
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-xs text-gray-400 w-5">{i + 1}.</span>
                                                        <div>
                                                            <p className="text-sm font-medium text-gray-800 leading-tight">{u.name}</p>
                                                            <p className="text-xs text-gray-400">{u.redeemCode}</p>
                                                        </div>
                                                    </div>
                                                    <div className="text-right">
                                                        {u.tanggalSesiTerakhir ? (
                                                            <span className="text-xs bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full font-mono">{u.tanggalSesiTerakhir}</span>
                                                        ) : (
                                                            <span className="text-xs bg-gray-100 text-gray-400 px-2 py-0.5 rounded-full">Belum diset</span>
                                                        )}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {/* Step 2: Tanggal Baru */}
                                {bulkEditPreview.length > 0 && (
                                    <div>
                                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                                            <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-600 text-white text-xs mr-2 font-bold">2</span>
                                            Tanggal Sesi Terakhir Baru
                                        </label>
                                        <input
                                            type="date"
                                            value={bulkEditDate}
                                            onChange={(e) => {
                                                setBulkEditDate(e.target.value);
                                                setBulkEditResult(null);
                                            }}
                                            className="w-full px-3 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-emerald-500/20 outline-none text-sm"
                                        />
                                        <p className="text-xs text-gray-400 mt-1">Tanggal ini akan diterapkan ke semua {bulkEditPreview.length} siswa di kelas <strong>{bulkEditKodeKelas}</strong>.</p>
                                    </div>
                                )}

                                {/* Result Banner */}
                                {bulkEditResult && (
                                    <div className={`rounded-xl px-4 py-3 flex items-center gap-3 ${bulkEditResult.success ? 'bg-emerald-50 border border-emerald-100' : 'bg-red-50 border border-red-100'}`}>
                                        {bulkEditResult.success ? (
                                            <><CheckCircle size={18} className="text-emerald-600 shrink-0" />
                                                <p className="text-sm text-emerald-700 font-medium">Berhasil mengupdate <strong>{bulkEditResult.count}</strong> siswa!</p></>
                                        ) : (
                                            <><AlertCircle size={18} className="text-red-600 shrink-0" />
                                                <p className="text-sm text-red-700">{bulkEditResult.error}</p></>
                                        )}
                                    </div>
                                )}
                            </div>

                            {/* Footer */}
                            <div className="px-6 py-4 border-t border-gray-100 flex gap-3 bg-gray-50">
                                <button
                                    onClick={() => setShowBulkEditModal(false)}
                                    className="flex-1 py-2.5 px-4 border border-gray-200 rounded-xl font-medium text-gray-600 hover:bg-gray-100 text-sm"
                                >
                                    Tutup
                                </button>
                                <button
                                    onClick={handleBulkSave}
                                    disabled={!bulkEditDate || bulkEditPreview.length === 0 || isBulkSaving}
                                    className="flex-1 py-2.5 px-4 bg-emerald-600 text-white rounded-xl font-bold hover:bg-emerald-700 disabled:opacity-50 flex items-center justify-center gap-2 text-sm"
                                >
                                    {isBulkSaving ? (
                                        <><RefreshCw size={16} className="animate-spin" /> Menyimpan...</>
                                    ) : (
                                        <><Save size={16} /> Simpan Semua ({bulkEditPreview.length})</>
                                    )}
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Delete Confirmation Modal */}
            <AnimatePresence>
                {userToDelete && (
                    <motion.div
                        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
                    >
                        <motion.div
                            initial={{ scale: 0.95 }} animate={{ scale: 1 }} exit={{ scale: 0.95 }}
                            className="bg-white rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden p-6 text-center"
                        >
                            <div className="w-16 h-16 rounded-full bg-red-100 flex items-center justify-center mx-auto mb-4">
                                <Trash2 className="w-8 h-8 text-red-600" />
                            </div>
                            <h3 className="font-bold text-xl text-[#2e1a47] mb-2">Hapus User?</h3>
                            <p className="text-gray-500 text-sm mb-6">
                                Apakah Anda yakin ingin menghapus user <strong>{userToDelete.name}</strong>?
                                <br />Tindakan ini tidak dapat dibatalkan.
                            </p>

                            <div className="flex gap-3">
                                <button
                                    onClick={() => setUserToDelete(null)}
                                    className="flex-1 py-3 px-4 bg-gray-100 text-gray-700 font-medium rounded-xl hover:bg-gray-200 transition-colors"
                                >
                                    Batal
                                </button>
                                <button
                                    onClick={executeDelete}
                                    disabled={isDeleting}
                                    className="flex-1 py-3 px-4 bg-red-600 text-white font-bold rounded-xl hover:bg-red-700 transition-colors disabled:opacity-70 flex items-center justify-center gap-2"
                                >
                                    {isDeleting ? 'Menghapus...' : 'Ya, Hapus'}
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Import Modal */}
            <AnimatePresence>
                {showImportModal && (
                    <motion.div
                        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
                    >
                        <motion.div
                            initial={{ scale: 0.95 }} animate={{ scale: 1 }} exit={{ scale: 0.95 }}
                            className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] shadow-2xl overflow-hidden flex flex-col"
                        >
                            <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-gray-50 flex-shrink-0">
                                <h3 className="font-bold text-lg">Import Data</h3>
                                <button onClick={() => setShowImportModal(false)}><X size={20} className="text-gray-400 hover:text-gray-600" /></button>
                            </div>

                            <div className="p-6 space-y-4 overflow-y-auto flex-1">
                                {!importLog ? (
                                    <>
                                        <div className="flex justify-end">
                                            <button
                                                onClick={handleDownloadTemplate}
                                                className="text-xs flex items-center gap-1 text-[#652f8e] font-bold hover:underline mb-2"
                                            >
                                                <Download size={14} /> Download Template Excel
                                            </button>
                                        </div>

                                        <div className="border-2 border-dashed border-gray-300 rounded-xl p-8 text-center bg-gray-50 transition hover:bg-gray-100">
                                            <FileSpreadsheet className="mx-auto text-gray-400 mb-2" size={32} />
                                            <label className="cursor-pointer block">
                                                <span className="text-[#652f8e] font-bold text-sm">Upload File Excel / CSV</span>
                                                <input type="file" className="hidden" accept=".xlsx, .csv" onChange={handleFileRead} />
                                            </label>
                                            <p className="text-xs text-gray-400 mt-1">
                                                {importFile ? importFile.name : 'Pastikan format kolom sesuai format Export'}
                                            </p>
                                        </div>

                                        {importPreview.length > 0 && (
                                            <div className="flex flex-col" style={{ minHeight: 0 }}>
                                                <p className="text-xs font-bold text-gray-500 uppercase mb-2">Preview (5 Baris Pertama)</p>
                                                <div className="bg-gray-50 rounded-xl p-3 text-xs overflow-auto text-gray-600 font-mono border border-gray-200 flex-1" style={{ maxHeight: '400px' }}>
                                                    <pre className="whitespace-pre-wrap break-words">{JSON.stringify(importPreview, null, 2)}</pre>
                                                </div>
                                                <p className="text-xs text-gray-400 mt-2">ðŸ’¡ Scroll untuk melihat semua data</p>
                                            </div>
                                        )}
                                    </>
                                ) : (
                                    <div className="text-center py-6">
                                        {importLog.includes("Gagal") ? (
                                            <AlertCircle className="mx-auto text-red-500 mb-2" size={48} />
                                        ) : (
                                            <CheckCircle className="mx-auto text-green-500 mb-2" size={48} />
                                        )}
                                        <p className="text-lg font-bold">{importLog}</p>
                                        <button onClick={() => setShowImportModal(false)} className="mt-4 text-sm text-gray-500 underline">
                                            Tutup
                                        </button>
                                    </div>
                                )}
                            </div>

                            {!importLog && (
                                <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 flex-shrink-0">
                                    <button
                                        onClick={handleImportSync}
                                        disabled={!importFile || isImporting}
                                        className="w-full py-3 bg-[#652f8e] text-white font-bold rounded-xl hover:bg-[#7e3cb0] disabled:opacity-50 flex items-center justify-center gap-2"
                                    >
                                        {isImporting ? 'Mengupload...' : <><Upload size={18} /> Upload & Sync</>}
                                    </button>
                                </div>
                            )}
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Toast Notification */}
            < AnimatePresence >
                {toastMessage && (
                    <motion.div
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 20 }}
                        className="fixed bottom-6 left-1/2 transform -translate-x-1/2 z-[100] bg-[#323232] text-white px-4 py-3 rounded-xl shadow-xl flex items-center gap-3 min-w-[300px]"
                    >
                        <CheckCircle size={20} className="text-green-400" />
                        <span className="font-medium text-sm">{toastMessage}</span>
                    </motion.div>
                )}
            </AnimatePresence >

            {/* Add User Modal */}
            < AnimatePresence >
                {showAddModal && (
                    <motion.div
                        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
                    >
                        <motion.div
                            initial={{ scale: 0.95 }} animate={{ scale: 1 }} exit={{ scale: 0.95 }}
                            className="bg-white rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
                        >
                            <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-gray-50 shrink-0">
                                <h3 className="font-bold text-lg">Tambah User Baru</h3>
                                <button type="button" onClick={() => setShowAddModal(false)}><X size={20} className="text-gray-400 hover:text-gray-600" /></button>
                            </div>

                            <form onSubmit={handleCreateUser} className="p-6 space-y-4 overflow-y-auto flex-1">
                                {/* Role & Program */}
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">Role</label>
                                        <select
                                            value={newUser.role}
                                            onChange={(e) => {
                                                const newRole = e.target.value;
                                                let newProgram = newUser.program;
                                                // Auto-select program based on role
                                                if (newRole === 'admin' || newRole === 'class_manager') newProgram = 'COMMON';
                                                else if (newRole === 'mentor') newProgram = 'ALL';
                                                else if (newProgram === 'COMMON' || newProgram === 'ALL') newProgram = 'BOOTCAMP';

                                                setNewUser({ ...newUser, role: newRole, program: newProgram });
                                            }}
                                            className="w-full px-3 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#652f8e]/20 outline-none bg-white"
                                        >
                                            <option value="participant">Participant (Siswa)</option>
                                            <option value="mentor">Mentor</option>
                                            
                                            {/* Hide sensitive roles for Class Manager */}
                                            {currentUser?.role === 'admin' && (
                                                <>
                                                    <option value="class_manager">Class Manager</option>
                                                    <option value="admin">Admin</option>
                                                </>
                                            )}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">Program</label>
                                        <select
                                            value={newUser.program}
                                            onChange={(e) => setNewUser({ ...newUser, program: e.target.value })}
                                            disabled={newUser.role === 'admin'}
                                            className="w-full px-3 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#652f8e]/20 outline-none bg-white disabled:bg-gray-100 disabled:text-gray-500"
                                        >
                                            <option value="WPB">WPB</option>
                                            <option value="BOOTCAMP">BOOTCAMP</option>
                                            <option value="VL">Video Learning</option>
                                            {(newUser.role === 'admin' || newUser.role === 'mentor') && (
                                                <option value="COMMON">Semua</option>
                                            )}
                                        </select>
                                    </div>
                                </div>

                                {/* Identity */}
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Redeem Code <span className="text-red-500">*</span></label>
                                    <input
                                        type="text"
                                        placeholder="Contoh: RAMABLG81"
                                        value={newUser.redeemCode}
                                        onChange={(e) => setNewUser({ ...newUser, redeemCode: e.target.value.toUpperCase() })}
                                        className="w-full px-3 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#652f8e]/20 outline-none font-mono"
                                        required
                                    />
                                    <p className="text-xs text-gray-400 mt-1">Harus unik, huruf besar semua.</p>
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Nama Lengkap <span className="text-red-500">*</span></label>
                                    <input
                                        type="text"
                                        placeholder="Nama User"
                                        value={newUser.name}
                                        onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                                        className="w-full px-3 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#652f8e]/20 outline-none"
                                        required
                                    />
                                </div>

                                {/* Class Details */}
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                                        <input
                                            type="email"
                                            placeholder="siswa@gmail.com"
                                            value={newUser.email}
                                            onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                                            className="w-full px-3 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#652f8e]/20 outline-none"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">
                                            No. WhatsApp
                                            <span className="ml-1 text-gray-400 font-normal text-xs">(awali 62)</span>
                                        </label>
                                        <input
                                            type="text"
                                            placeholder="628xxxxxxxxxx"
                                            value={newUser.noWa}
                                            onChange={(e) => setNewUser({ ...newUser, noWa: e.target.value })}
                                            className="w-full px-3 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#652f8e]/20 outline-none font-mono"
                                        />
                                    </div>
                                </div>
                                <p className="text-xs text-amber-600 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2 -mt-1">
                                    âš ï¸ Email &amp; WhatsApp wajib diisi agar notifikasi pembatalan kelas dapat terkirim ke siswa.
                                </p>

                                {/* Class Details */}
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">Kode Kelas</label>
                                        <input
                                            type="text"
                                            placeholder="Contoh: BLG81"
                                            value={newUser.classCode}
                                            onChange={(e) => setNewUser({ ...newUser, classCode: e.target.value.toUpperCase() })}
                                            className="w-full px-3 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#652f8e]/20 outline-none"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">Nama Kelas</label>
                                        <input
                                            type="text"
                                            placeholder="Nama Kelas"
                                            value={newUser.className}
                                            onChange={(e) => setNewUser({ ...newUser, className: e.target.value })}
                                            className="w-full px-3 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#652f8e]/20 outline-none"
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">Kode Basis</label>
                                        <input
                                            type="text"
                                            placeholder="Contoh: BLG"
                                            value={newUser.basis}
                                            onChange={(e) => setNewUser({ ...newUser, basis: e.target.value.toUpperCase() })}
                                            className="w-full px-3 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#652f8e]/20 outline-none"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">Jumlah Project</label>
                                        <input
                                            type="number"
                                            min="0"
                                            value={newUser.projectCount}
                                            onChange={(e) => setNewUser({ ...newUser, projectCount: e.target.value })}
                                            className="w-full px-3 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#652f8e]/20 outline-none"
                                        />
                                    </div>
                                </div>

                                {/* Tanggal Sesi Terakhir - untuk perhitungan deadline project */}
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Tanggal Sesi Terakhir</label>
                                    <input
                                        type="date"
                                        value={newUser.tanggalSesiTerakhir}
                                        onChange={(e) => setNewUser({ ...newUser, tanggalSesiTerakhir: e.target.value })}
                                        className="w-full px-3 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#652f8e]/20 outline-none"
                                    />
                                    <p className="text-xs text-gray-400 mt-1">Digunakan untuk menghitung deadline pengumpulan project.</p>
                                </div>

                                <div className="pt-4 flex gap-3">
                                    <button
                                        type="button"
                                        onClick={() => setShowAddModal(false)}
                                        className="flex-1 py-3 px-4 border border-gray-200 rounded-xl font-medium text-gray-600 hover:bg-gray-50"
                                    >
                                        Batal
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={isCreating}
                                        className="flex-1 py-3 px-4 bg-[#652f8e] text-white rounded-xl font-bold hover:bg-[#7e3cb0] disabled:opacity-70 flex items-center justify-center gap-2"
                                    >
                                        {isCreating ? 'Menyimpan...' : 'Simpan User'}
                                    </button>
                                </div>
                            </form>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence >

            {/* Success Modal */}
            < AnimatePresence >
                {showSuccessModal && (
                    <motion.div
                        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
                    >
                        <motion.div
                            initial={{ scale: 0.9 }} animate={{ scale: 1 }} exit={{ scale: 0.9 }}
                            className="bg-white rounded-2xl w-full max-w-sm shadow-2xl p-6 text-center"
                        >
                            <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
                                <CheckCircle className="text-green-600 w-8 h-8" />
                            </div>
                            <h3 className="text-xl font-bold text-gray-800 mb-2">Berhasil!</h3>
                            <p className="text-gray-500 mb-6">Data user baru berhasil ditambahkan ke database.</p>
                            <button
                                onClick={() => setShowSuccessModal(false)}
                                className="w-full py-3 bg-[#652f8e] text-white font-bold rounded-xl hover:bg-[#7e3cb0]"
                            >
                                Selesai
                            </button>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence >

            {/* Import Success Modal */}
            < ImportExportSuccessModal
                show={showImportSuccessModal}
                onClose={() => setShowImportSuccessModal(false)}
                type="import"
                totalRecords={successModalData.totalRecords}
                timestamp={successModalData.timestamp}
                fileName={successModalData.fileName}
                onViewHistory={() => navigate('/tools')}
            />

            {/* Export Success Modal */}
            <ImportExportSuccessModal
                show={showExportSuccessModal}
                onClose={() => setShowExportSuccessModal(false)}
                type="export"
                totalRecords={successModalData.totalRecords}
                timestamp={successModalData.timestamp}
                fileName={successModalData.fileName}
                onViewHistory={() => navigate('/tools')}
            />
        </div >
    );
}

// Helper to normalize data
const normalizeUser = (docSnapshot) => {
    const data = docSnapshot.data();
    // Extract collection name from document reference path
    const refPath = docSnapshot.ref.path; // e.g. "users_bootcamp/BOOTCAMP_BLG81_RAMA"
    const collectionName = refPath.split('/')[0];
    return {
        id: docSnapshot.id,
        _collection: collectionName, // Track which collection this user belongs to
        redeemCode: data.Kode_Redeem || data.redeemCode || '',
        name: data.Nama_Peserta || data.Nama_Mentor || data.name || 'User',
        role: (data.Role || data.role || 'participant').toLowerCase(),
        classCode: data.Kode_Kelas || data.classCode || '-',
        className: data.Nama_Kelas || data.className || '-',
        projectCount: parseInt(data.Project) || 0,
        // Konversi tanggal ke format YYYY-MM-DD untuk date input
        tanggalSesiTerakhir: toInputDateFormat(data.Tanggal_Sesi_Terakhir),
        ...data
    };
};
