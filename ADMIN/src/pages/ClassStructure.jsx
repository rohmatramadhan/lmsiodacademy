import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { collection, getDocs, doc, getDoc, query, where, updateDoc, setDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '../lib/firebase'; // Ensure this matches your firebase export
import {
    School, BookOpen, Layers, FileText, HelpCircle,
    ChevronRight, Search, Layout, Database, FolderOpen, Trash2, Loader2, Pencil, X, Check
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

export default function ClassStructure() {
    const [searchParams, setSearchParams] = useSearchParams();
    const [classes, setClasses] = useState([]);
    const [selectedClass, setSelectedClass] = useState(searchParams.get('class') || null);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [programFilter, setProgramFilter] = useState('ALL');
    const [classFilter, setClassFilter] = useState('ALL');

    // Detailed Data State
    const [activeTab, setActiveTab] = useState(searchParams.get('tab') || 'materials');
    const [details, setDetails] = useState({
        materials: null,
        curriculum: null,
        projects: null,
        questions: []
    });
    const [detailsLoading, setDetailsLoading] = useState(false);

    // Unified Delete Modal State
    const [deleteModal, setDeleteModal] = useState({
        isOpen: false,
        title: '',
        message: '',
        onConfirm: null,
        isProcessing: false
    });

    // Edit Nama Kelas State
    const [editModal, setEditModal] = useState({
        isOpen: false,
        basisId: '',
        currentName: '',
        inputValue: '',
        isSaving: false
    });

    // GAS Web App URL for DELETE_ITEM
    const GAS_WEB_APP_URL = "https://script.google.com/macros/s/AKfycbzAu7HV3YOL-Nah6SW3g3aujpXaQhr0tEG9HuTvNb1VUDlGCRU6R1MgdmQBoqUVWKbZ/exec";

    // 1. Fetch List of Classes (Basis) from materials_v2 AND Class Names from data_kelas
    useEffect(() => {
        const fetchClasses = async () => {
            try {
                // A. Fetch Master Class Names (data_kelas)
                const masterSnap = await getDocs(collection(db, "data_kelas"));
                const classMap = {};

                masterSnap.docs.forEach(doc => {
                    const data = doc.data();
                    const rawProgram = data.Jenis_Program || doc.id;

                    // Normalize Program for Filter (BOOTCAMP, WPB, VIDEO_LEARNING, OTHERS)
                    let programType = 'OTHERS';
                    if (rawProgram) {
                        const p = rawProgram.toString().toUpperCase();
                        if (p.includes('BOOTCAMP')) programType = 'BOOTCAMP';
                        else if (p.includes('WPB')) programType = 'WPB';
                        else if (p.includes('VIDEO') || p.includes('VL')) programType = 'VIDEO_LEARNING';
                        // else stays OTHERS
                    }

                    if (data.daftar_kelas && Array.isArray(data.daftar_kelas)) {
                        data.daftar_kelas.forEach(item => {
                            if (item.Kode_Basis) {
                                // Simpan di clasMap: ambil PERTAMA KALI saja (Live Class lebih prioritas)
                                // Jika sudah ada di map, JANGAN timpa (hindari Recorded menimpa Live)
                                const key = item.Kode_Basis.trim();
                                if (!classMap[key]) {
                                    classMap[key] = {
                                        name: item.Nama_Kelas || item.Kode_Basis,
                                        program: programType
                                    };
                                }
                            }
                        });
                    }
                });

                // B. Fetch Custom Name Overrides dari Admin (class_name_overrides)
                // Dibungkus try-catch sendiri: jika collection belum ada atau rules deny,
                // proses tetap lanjut tanpa error — classMap tetap pakai nama dari data_kelas.
                try {
                    const overrideSnap = await getDocs(collection(db, "class_name_overrides"));
                    overrideSnap.docs.forEach(d => {
                        const basisId = d.id;
                        const customName = d.data().display_name;
                        if (customName) {
                            if (classMap[basisId]) {
                                classMap[basisId].name = customName;
                            } else {
                                classMap[basisId] = { name: customName, program: 'OTHERS' };
                            }
                        }
                    });
                } catch (overrideErr) {
                    console.warn("class_name_overrides: belum ada atau akses ditolak, dilewati.", overrideErr.message);
                }

                // C. Fetch Active Classes from materials_v2
                const snap = await getDocs(collection(db, "materials_v2"));
                const classList = snap.docs.map(d => {
                    const basisId = d.id;
                    const normalizedId = basisId.trim();
                    const info = classMap[normalizedId];

                    return {
                        id: basisId,
                        displayName: info?.name || basisId,
                        programStart: info?.program || 'OTHERS',
                        ...d.data()
                    };
                });

                // Sort Alphabetically by Display Name
                classList.sort((a, b) => a.displayName.localeCompare(b.displayName));

                setClasses(classList);
                if (classList.length > 0 && !selectedClass) {
                    setSelectedClass(classList[0].id);
                }
            } catch (err) {
                console.error("Failed to fetch classes:", err);
            } finally {
                setLoading(false);
            }
        };
        fetchClasses();
    }, []);

    // Sync State with URL
    useEffect(() => {
        const params = new URLSearchParams(searchParams);
        if (selectedClass) params.set('class', selectedClass);
        if (activeTab) params.set('tab', activeTab);
        setSearchParams(params, { replace: true });
    }, [selectedClass, activeTab, setSearchParams]);

    // 2. Fetch Details when Selected Class changes
    useEffect(() => {
        if (!selectedClass) return;

        const fetchDetails = async () => {
            setDetailsLoading(true);
            try {
                // Parallel Fetching
                const [matSnap, curSnap, projSnap, questSnap] = await Promise.all([
                    getDoc(doc(db, "materials_v2", selectedClass)),
                    getDoc(doc(db, "curriculum_v2", selectedClass)),
                    getDoc(doc(db, "projects_v2", selectedClass)),
                    getDocs(query(collection(db, "questions_v2"), where("kode_basis", "==", selectedClass)))
                ]);

                setDetails({
                    materials: matSnap.exists() ? matSnap.data() : null,
                    curriculum: curSnap.exists() ? curSnap.data() : null,
                    projects: projSnap.exists() ? projSnap.data() : null,
                    questions: questSnap.docs.map(d => ({ id: d.id, ...d.data() }))
                });

            } catch (err) {
                console.error("Failed to fetch class details:", err);
            } finally {
                setDetailsLoading(false);
            }
        };

        fetchDetails();
    }, [selectedClass]);

    const filteredClasses = classes.filter(c => {
        const matchesSearch = c.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
            c.displayName.toLowerCase().includes(searchTerm.toLowerCase());
        const matchesProgram = programFilter === 'ALL' || c.programStart === programFilter;
        return matchesSearch && matchesProgram;
    });

    // --- RENDER HELPERS ---

    // Generic Open Modal Helper
    const confirmDelete = (title, message, deleteAction) => {
        setDeleteModal({
            isOpen: true,
            title,
            message,
            onConfirm: deleteAction,
            isProcessing: false
        });
    };

    // Close Modal Helper
    const closeDeleteModal = () => {
        setDeleteModal(prev => ({ ...prev, isOpen: false }));
    };

    // ============================================================
    // EDIT NAMA KELAS
    // ============================================================
    const openEditModal = (e, cl) => {
        e.stopPropagation(); // Jangan trigger pilih kelas
        setEditModal({
            isOpen: true,
            basisId: cl.id,
            currentName: cl.displayName,
            inputValue: cl.displayName,
            isSaving: false
        });
    };

    const closeEditModal = () => {
        setEditModal(prev => ({ ...prev, isOpen: false }));
    };

    const handleSaveName = async () => {
        const { basisId, inputValue, currentName } = editModal;
        const trimmed = inputValue.trim();

        if (!trimmed || trimmed === currentName) {
            closeEditModal();
            return;
        }

        setEditModal(prev => ({ ...prev, isSaving: true }));
        try {
            // Simpan ke collection class_name_overrides
            await setDoc(doc(db, 'class_name_overrides', basisId), {
                display_name: trimmed,
                basis_id: basisId,
                updated_at: serverTimestamp()
            });

            // Update local state supaya langsung kelihatan tanpa reload
            setClasses(prev => prev.map(cl =>
                cl.id === basisId ? { ...cl, displayName: trimmed } : cl
            ));

            closeEditModal();
        } catch (err) {
            console.error('Gagal simpan nama kelas:', err);
            alert('❌ Gagal menyimpan nama kelas: ' + err.message);
            setEditModal(prev => ({ ...prev, isSaving: false }));
        }
    };

    // Delete Material Handler
    const handleDeleteMaterial = (moduleIndex, itemIndex, item) => {
        confirmDelete(
            `Hapus materi "${item.Judul}"?`,
            `Ini akan menghapus materi dari database Firestore dan menandai status "Di Hapus" di Google Sheet.`,
            async () => {
                setDeleteModal(prev => ({ ...prev, isProcessing: true }));
                try {
                    // 1. Get current modules and remove the item
                    const updatedModules = [...details.materials.modules];
                    updatedModules[moduleIndex].items.splice(itemIndex, 1);

                    // If module is empty after deletion, remove the module too
                    if (updatedModules[moduleIndex].items.length === 0) {
                        updatedModules.splice(moduleIndex, 1);
                    }

                    // 2. Update Firestore
                    const docRef = doc(db, "materials_v2", selectedClass);
                    await updateDoc(docRef, { modules: updatedModules });

                    // 3. Update Sheet status via GAS (if metadata exists)
                    if (item.Nama_Sheet && item.Nomor_Baris) {
                        try {
                            await fetch(GAS_WEB_APP_URL, {
                                method: 'POST',
                                mode: 'no-cors',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                    program: 'DELETE_ITEM',
                                    sheetName: item.Nama_Sheet,
                                    rowNumber: item.Nomor_Baris
                                })
                            });
                        } catch (gasErr) {
                            console.warn("GAS call failed (may still work):", gasErr);
                        }
                    }

                    // 4. Update local state
                    setDetails(prev => ({
                        ...prev,
                        materials: { ...prev.materials, modules: updatedModules }
                    }));

                    closeDeleteModal();
                } catch (err) {
                    console.error("Delete failed:", err);
                    alert("❌ Gagal menghapus: " + err.message);
                    setDeleteModal(prev => ({ ...prev, isProcessing: false }));
                }
            }
        );
    };

    // Delete Project Handler
    const handleDeleteProject = (itemIndex, item) => {
        confirmDelete(
            `Hapus project "${item.Judul || item.title}"?`,
            `Ini akan menghapus project dari database Firestore dan menandai status "Di Hapus" di Google Sheet.`,
            async () => {
                setDeleteModal(prev => ({ ...prev, isProcessing: true }));
                try {
                    // 1. Get current projects_list and remove the item
                    const updatedList = [...(details.projects.projects_list || details.projects.items || [])];
                    updatedList.splice(itemIndex, 1);

                    // 2. Update Firestore
                    const docRef = doc(db, "projects_v2", selectedClass);
                    await updateDoc(docRef, { projects_list: updatedList });

                    // 3. Update Sheet status via GAS
                    if (item.Nama_Sheet && item.Nomor_Baris) {
                        try {
                            await fetch(GAS_WEB_APP_URL, {
                                method: 'POST',
                                mode: 'no-cors',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                    program: 'DELETE_ITEM',
                                    sheetName: item.Nama_Sheet,
                                    rowNumber: item.Nomor_Baris
                                })
                            });
                        } catch (gasErr) {
                            console.warn("GAS call failed:", gasErr);
                        }
                    }

                    // 4. Update local state
                    setDetails(prev => ({
                        ...prev,
                        projects: { ...prev.projects, projects_list: updatedList, items: updatedList }
                    }));

                    closeDeleteModal();
                } catch (err) {
                    console.error("Delete failed:", err);
                    alert("❌ Gagal menghapus: " + err.message);
                    setDeleteModal(prev => ({ ...prev, isProcessing: false }));
                }
            }
        );
    };

    // Delete Curriculum Handler
    const handleDeleteCurriculum = (itemIndex, item) => {
        confirmDelete(
            `Hapus kurikulum "${item.title}"?`,
            `Ini akan menghapus kurikulum dari database Firestore dan menandai status "Di Hapus" di Google Sheet.`,
            async () => {
                setDeleteModal(prev => ({ ...prev, isProcessing: true }));
                try {
                    // 1. Get current items and remove
                    const updatedItems = [...(details.curriculum.items || [])];
                    updatedItems.splice(itemIndex, 1);

                    // 2. Update Firestore
                    const docRef = doc(db, "curriculum_v2", selectedClass);
                    await updateDoc(docRef, { items: updatedItems });

                    // 3. Update Sheet status via GAS
                    if (item.Nama_Sheet && item.Nomor_Baris) {
                        try {
                            await fetch(GAS_WEB_APP_URL, {
                                method: 'POST',
                                mode: 'no-cors',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                    program: 'DELETE_ITEM',
                                    sheetName: item.Nama_Sheet,
                                    rowNumber: item.Nomor_Baris
                                })
                            });
                        } catch (gasErr) {
                            console.warn("GAS call failed:", gasErr);
                        }
                    }

                    // 4. Update local state
                    setDetails(prev => ({
                        ...prev,
                        curriculum: { ...prev.curriculum, items: updatedItems }
                    }));

                    closeDeleteModal();
                } catch (err) {
                    console.error("Delete failed:", err);
                    alert("❌ Gagal menghapus: " + err.message);
                    setDeleteModal(prev => ({ ...prev, isProcessing: false }));
                }
            }
        );
    };

    // --- BATCH DELETE QUESTIONS HANDLERS ---
    const [selectedQuestions, setSelectedQuestions] = useState([]);
    
    // Bersihkan selection saat pindah kelas
    useEffect(() => {
        setSelectedQuestions([]);
    }, [selectedClass]);

    const handleToggleQuestion = (id) => {
        setSelectedQuestions(prev => prev.includes(id) ? prev.filter(q => q !== id) : [...prev, id]);
    };

    const handleSelectAllQuestions = (e) => {
        if (e.target.checked) {
            setSelectedQuestions(details.questions.map(q => q.id));
        } else {
            setSelectedQuestions([]);
        }
    };

    const handleBatchDeleteQuestions = () => {
        if (selectedQuestions.length === 0) return;
        confirmDelete(
            `Hapus ${selectedQuestions.length} Bank Soal?`,
            `Tindakan ini akan menghapus dokumen Bank Soal dari database secara permanen.`,
            async () => {
                setDeleteModal(prev => ({ ...prev, isProcessing: true }));
                try {
                    const batch = writeBatch(db);
                    
                    selectedQuestions.forEach(id => {
                        const ref = doc(db, "questions_v2", id);
                        batch.delete(ref);
                    });
                    
                    await batch.commit();

                    setDetails(prev => ({
                        ...prev,
                        questions: prev.questions.filter(q => !selectedQuestions.includes(q.id))
                    }));
                    setSelectedQuestions([]);

                    closeDeleteModal();
                } catch (err) {
                    console.error("Batch delete failed:", err);
                    alert("❌ Gagal menghapus: " + err.message);
                    setDeleteModal(prev => ({ ...prev, isProcessing: false }));
                }
            }
        );
    };

    const renderMaterials = () => {
        if (!details.materials?.modules) return <EmptyState label="Belum ada Materi" />;

        const modules = details.materials.modules || [];

        // 1. Extract Unique Class Codes from ALL items
        const allClasses = new Set();
        modules.forEach(mod => {
            mod.items?.forEach(item => {
                if (item.Kode_Kelas) allClasses.add(item.Kode_Kelas);
            });
        });
        const availableClasses = Array.from(allClasses).sort();

        // 2. Filter Modules & Items
        const filteredModules = modules.map(mod => {
            const filteredItems = mod.items?.filter(item => {
                // If Filter is ALL, show everything
                if (classFilter === 'ALL') return true;

                // If Item has specific ClassCode
                if (item.Kode_Kelas) {
                    // Show only if matches filter
                    return item.Kode_Kelas === classFilter;
                }

                // If Item has NO ClassCode (Common Material), show it
                return true;
            }) || [];

            return { ...mod, items: filteredItems };
        }).filter(mod => mod.items.length > 0); // Hide empty modules after filter

        return (
            <div className="space-y-4">
                {/* Metadata & Filter Bar */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4 bg-white p-3 rounded-xl border border-gray-200 shadow-sm">


                    {/* CLASS FILTER DROPDOWN */}
                    {availableClasses.length > 0 && (
                        <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Filter Batch:</span>
                            <select
                                value={classFilter}
                                onChange={(e) => setClassFilter(e.target.value)}
                                className="text-sm border border-gray-300 rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-[#FFC107] bg-gray-50 text-gray-700"
                            >
                                <option value="ALL">Show All Classes</option>
                                {availableClasses.map(cls => (
                                    <option key={cls} value={cls}>{cls}</option>
                                ))}
                            </select>
                        </div>
                    )}
                </div>

                {filteredModules.length === 0 && <p className="text-center text-gray-400 py-8">No materials found for this filter.</p>}

                {filteredModules.map((mod, idx) => (
                    <div key={idx} className="border border-gray-200 rounded-xl overflow-hidden bg-white">
                        <div className="bg-gray-50 px-4 py-3 font-bold text-[#2e1a47] border-b border-gray-100 flex justify-between items-center">
                            <span>{mod.name}</span>
                            <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full">{mod.items?.length || 0} items</span>
                        </div>
                        <div className="divide-y divide-gray-50">
                            {mod.items?.map((item, i) => (
                                <div key={i} className="px-4 py-3 flex items-start gap-3 hover:bg-gray-50 transition-colors">
                                    <div className="mt-1">
                                        {item.Tipe === 'video' ? <BookOpen size={16} className="text-red-500" /> : <FileText size={16} className="text-blue-500" />}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex justify-between items-start gap-2">
                                            <a href={item.URL} target="_blank" rel="noreferrer" className="text-sm font-medium text-gray-900 hover:text-blue-600 line-clamp-2 block" title={item.Judul}>
                                                {item.Judul}
                                            </a>
                                            <div className="flex items-center gap-1.5 shrink-0">
                                                {item.Kode_Kelas && (
                                                    <span className="text-[10px] font-bold bg-[#FFC107] text-[#2e1a47] px-1.5 py-0.5 rounded border border-yellow-400">
                                                        {item.Kode_Kelas}
                                                    </span>
                                                )}
                                                <button
                                                    onClick={() => handleDeleteMaterial(idx, i, item)}
                                                    className="p-1 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded transition-colors"
                                                    title="Hapus materi ini"
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2 mt-0.5">
                                            <span className="text-xs text-gray-400">{item.Kategori}</span>
                                            {item.Priority < 99 && <span className="text-[10px] bg-amber-100 text-amber-700 px-1.5 rounded">Priority</span>}
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                ))}
            </div>
        );
    };

    const renderCurriculum = () => {
        if (!details.curriculum?.items) return <EmptyState label="Belum ada Data Kurikulum" />;
        const items = details.curriculum.items || [];

        return (
            <div className="space-y-2">

                <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto">
                    <table className="w-full text-sm text-left">
                        <thead className="bg-gray-50 text-gray-500 font-medium border-b border-gray-200">
                            <tr>
                                <th className="px-4 py-3 w-16">ID</th>
                                <th className="px-4 py-3">Topik Kompetensi</th>
                                <th className="px-4 py-3 w-24">Tipe</th>
                                <th className="px-4 py-3 w-20 text-center">Order</th>
                                <th className="px-4 py-3 w-16 text-center">Aksi</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {items.map((item, i) => (
                                <tr key={i} className="hover:bg-gray-50">
                                    <td className="px-4 py-3 font-mono text-xs text-gray-500">#{item.id}</td>
                                    <td className="px-4 py-3 font-medium text-gray-900">{item.title}</td>
                                    <td className="px-4 py-3">
                                        <span className={`px-2 py-0.5 rounded text-xs ${item.type === 'HARD' ? 'bg-purple-100 text-purple-700' : 'bg-teal-100 text-teal-700'}`}>
                                            {item.type}
                                        </span>
                                    </td>
                                    <td className="px-4 py-3 text-center text-gray-400">{item.Urutan || '-'}</td>
                                    <td className="px-4 py-3 text-center">
                                        <button
                                            onClick={() => handleDeleteCurriculum(i, item)}
                                            disabled={deleteModal.isProcessing}
                                            className="p-1 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded transition-colors disabled:opacity-50"
                                            title="Hapus item ini"
                                        >
                                            <Trash2 size={14} />
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        );
    };

    const renderProjects = () => {
        // Check for projects_list (from SyncProjects.gs) OR items (legacy)
        const projectsList = details.projects?.projects_list || details.projects?.items || [];
        if (projectsList.length === 0) return <EmptyState label="Belum ada Data Project" />;
        const items = projectsList;

        return (
            <div className="space-y-2">

                <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
                    <div className="divide-y divide-gray-100">
                        {items.map((proj, i) => (
                            <div key={i} className="px-4 py-3 flex items-center gap-3 hover:bg-gray-50 transition-colors">
                                <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg shrink-0">
                                    <FolderOpen size={18} />
                                </div>
                                <div className="w-0 flex-1">
                                    <h4 className="font-medium text-gray-900 truncate" title={proj.Judul || proj.title}>
                                        {proj.Judul || proj.title}
                                    </h4>
                                    <div className="flex items-center gap-2 mt-0.5">
                                        {proj.kompetensi && (
                                            <span className="text-xs text-gray-400 truncate">{proj.kompetensi}</span>
                                        )}
                                        {proj.Link && (
                                            <a href={proj.Link} target="_blank" rel="noreferrer" className="text-xs text-blue-600 hover:underline shrink-0">
                                                View Spec →
                                            </a>
                                        )}
                                    </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                    <span className="text-xs text-gray-400 bg-gray-100 px-2 py-0.5 rounded hidden sm:inline">
                                        {proj.Tipe || proj.level || 'Project'}
                                    </span>
                                    <button
                                        onClick={() => handleDeleteProject(i, proj)}
                                        disabled={deleteModal.isProcessing}
                                        className="p-1 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded transition-colors disabled:opacity-50"
                                        title="Hapus project ini"
                                    >
                                        <Trash2 size={14} />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        );
    };

    const renderQuestions = () => {
        if (details.questions.length === 0) return <EmptyState label="Belum ada Bank Soal" />;

        const allSelected = selectedQuestions.length > 0 && selectedQuestions.length === details.questions.length;
        const hasSelection = selectedQuestions.length > 0;

        return (
            <div className="space-y-4">
                <div className="flex items-center justify-between bg-white p-3 rounded-xl border border-gray-200 shadow-sm">
                    <div className="flex items-center gap-3">
                        <input
                            type="checkbox"
                            checked={allSelected}
                            onChange={handleSelectAllQuestions}
                            className="w-4 h-4 text-[#FFC107] border-gray-300 rounded focus:ring-[#FFC107] cursor-pointer"
                        />
                        <span className="text-sm font-bold text-gray-700 cursor-pointer" onClick={() => handleSelectAllQuestions({ target: { checked: !allSelected } })}>Pilih Semua ({selectedQuestions.length} terpilih)</span>
                    </div>
                    {hasSelection && (
                        <button
                            onClick={handleBatchDeleteQuestions}
                            className="flex items-center gap-2 bg-red-50 text-red-600 hover:bg-red-100 px-3 py-1.5 rounded-lg text-sm font-bold transition-colors border border-red-200"
                        >
                            <Trash2 size={16} /> Hapus Terpilih
                        </button>
                    )}
                </div>

                <div className="grid gap-4">
                    {details.questions.map((docItem) => (
                        <div key={docItem.id} className={`bg-white border ${selectedQuestions.includes(docItem.id) ? 'border-[#FFC107] ring-1 ring-[#FFC107]' : 'border-gray-200'} rounded-xl p-4 transition-all cursor-pointer hover:shadow-sm`} onClick={() => handleToggleQuestion(docItem.id)}>
                            <div className="flex items-start gap-3">
                                <input
                                    type="checkbox"
                                    checked={selectedQuestions.includes(docItem.id)}
                                    readOnly
                                    className="mt-1.5 w-4 h-4 text-[#FFC107] border-gray-300 rounded focus:ring-[#FFC107]"
                                />
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-3 mb-2">
                                        <div className="p-2 bg-orange-50 text-orange-600 rounded-lg">
                                            <HelpCircle size={18} />
                                        </div>
                                        <div>
                                            <h4 className="font-bold text-[#2e1a47] truncate">{docItem.id}</h4>
                                            <div className="flex gap-2 text-xs text-gray-500 mt-0.5">
                                                <span className="uppercase tracking-wider">Type: <span className="font-bold text-gray-700">{docItem.type || 'UNKNOWN'}</span></span>
                                                <span>•</span>
                                                <span>Updated: {docItem.last_updated ? new Date(docItem.last_updated).toLocaleDateString() : '-'}</span>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="flex flex-wrap gap-2 mt-3 ml-12">
                                        {docItem.soal_list && (
                                            <span className="text-xs bg-gray-100 text-gray-700 px-2 py-1 rounded-md border border-gray-200 shadow-sm">
                                                Pre/Post: <b>{docItem.soal_list.length}</b> Items
                                            </span>
                                        )}
                                        {docItem.knowledge && (
                                            <span className="text-xs bg-blue-50 text-blue-700 px-2 py-1 rounded-md border border-blue-100 shadow-sm">
                                                Knowledge: <b>{docItem.knowledge.length}</b> Items
                                            </span>
                                        )}
                                        {docItem.skill && (
                                            <span className="text-xs bg-green-50 text-green-700 px-2 py-1 rounded-md border border-green-100 shadow-sm">
                                                Skill: <b>{docItem.skill.length}</b> Items
                                            </span>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        );
    };

    return (
        <div className="min-h-[calc(100vh-6rem)] flex flex-col md:flex-row gap-4 md:gap-6">

            {/* LEFT PANEL: LIST CLASSES */}
            <div className="w-full md:w-56 flex flex-col bg-white rounded-2xl border border-gray-200 overflow-hidden shrink-0 max-h-[40vh] md:max-h-none md:h-[calc(100vh-6rem)] shadow-sm">
                <div className="p-3 md:p-4 border-b border-gray-100">
                    <h2 className="font-bold text-base md:text-lg text-[#2e1a47] mb-2 flex items-center gap-2">
                        <School size={20} className="text-[#FFC107]" /> Class Structure
                    </h2>
                    <div className="relative space-y-2">
                        <div className="relative">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                            <input
                                type="text"
                                placeholder="Filter Basis..."
                                className="w-full pl-9 pr-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#FFC107] transition-all"
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                            />
                        </div>
                        {/* Program Filter */}
                        <select
                            value={programFilter}
                            onChange={(e) => setProgramFilter(e.target.value)}
                            className="w-full px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs md:text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#FFC107]"
                        >
                            <option value="ALL">All Programs</option>
                            <option value="BOOTCAMP">Bootcamp</option>
                            <option value="WPB">WPB</option>
                            <option value="VIDEO_LEARNING">Video Learning</option>
                            <option value="OTHERS">Others</option>
                        </select>
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto p-2 space-y-1">
                    {loading ? (
                        <div className="p-4 text-center text-gray-400 text-sm animate-pulse">Loading classes...</div>
                    ) : (
                        filteredClasses.map((cl) => (
                            <div
                                key={cl.id}
                                className={`w-full rounded-xl transition-all flex items-center group ${
                                    selectedClass === cl.id
                                        ? 'bg-[#FFC107] shadow-sm'
                                        : 'hover:bg-gray-50'
                                }`}
                            >
                                {/* Area klik untuk pilih kelas */}
                                <button
                                    onClick={() => setSelectedClass(cl.id)}
                                    className="flex-1 min-w-0 text-left px-3 md:px-4 py-2 md:py-3"
                                >
                                    <div className={`text-sm font-bold truncate ${selectedClass === cl.id ? 'text-[#2e1a47]' : 'text-gray-800'}`}>
                                        {cl.displayName}
                                    </div>
                                    {cl.displayName !== cl.id && (
                                        <div className={`text-xs truncate ${selectedClass === cl.id ? 'text-[#2e1a47]/70' : 'text-gray-400'}`}>
                                            {cl.id}
                                        </div>
                                    )}
                                </button>

                                {/* Tombol Edit Nama - muncul saat hover atau saat aktif */}
                                <button
                                    onClick={(e) => openEditModal(e, cl)}
                                    title="Edit nama kelas"
                                    className={`shrink-0 mr-2 p-1.5 rounded-lg transition-all ${
                                        selectedClass === cl.id
                                            ? 'text-[#2e1a47]/60 hover:text-[#2e1a47] hover:bg-black/10'
                                            : 'text-transparent group-hover:text-gray-400 hover:!text-gray-700 hover:bg-gray-200'
                                    }`}
                                >
                                    <Pencil size={13} />
                                </button>
                            </div>
                        ))
                    )}
                </div>
                <div className="p-2 md:p-3 bg-gray-50 border-t border-gray-100 text-xs text-center text-gray-400">
                    Total: {classes.length} Classes
                </div>
            </div>

            {/* RIGHT PANEL: CONTENT DETAILS */}
            <div className="flex-1 flex flex-col min-w-0 bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden min-h-[50vh] md:h-[calc(100vh-6rem)]">
                {selectedClass ? (
                    <>
                        <div className="p-4 md:p-6 border-b border-gray-100">
                            <div className="flex justify-between items-start mb-3 md:mb-4">
                                <div>
                                    <h1 className="font-bold text-[#2e1a47] text-base md:text-xl">
                                        {selectedClass}
                                    </h1>
                                    <p className="text-gray-500 text-xs md:text-sm mt-0.5">
                                        {classes.find(c => c.id === selectedClass)?.displayName || selectedClass}
                                    </p>
                                </div>
                                <div className="text-right">
                                    <span className="text-[10px] bg-green-100 text-green-700 px-2 py-0.5 rounded-full font-medium">Active</span>
                                </div>
                            </div>

                            {/* TABS - Scrollable on mobile */}
                            <div className="flex gap-1 bg-gray-100/50 p-1 rounded-xl overflow-x-auto">
                                <TabBtn id="materials" icon={Layers} label="Materials" active={activeTab} set={setActiveTab} />
                                <TabBtn id="curriculum" icon={Layout} label="Curriculum" active={activeTab} set={setActiveTab} />
                                <TabBtn id="projects" icon={FolderOpen} label="Projects" active={activeTab} set={setActiveTab} />
                                <TabBtn id="questions" icon={HelpCircle} label="Questions" active={activeTab} set={setActiveTab} />
                            </div>
                        </div>

                        <div className="flex-1 overflow-y-auto p-6 bg-gray-50/30 relative">
                            {detailsLoading ? (
                                <div className="flex h-full items-center justify-center text-gray-400 gap-2">
                                    <div className="w-5 h-5 border-2 border-gray-300 border-t-[#FFC107] rounded-full animate-spin"></div>
                                    Loading Data...
                                </div>
                            ) : (
                                <AnimatePresence mode="wait">
                                    <motion.div
                                        key={activeTab}
                                        initial={{ opacity: 0, y: 10 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: -10 }}
                                        transition={{ duration: 0.2 }}
                                    >
                                        {activeTab === 'materials' && renderMaterials()}
                                        {activeTab === 'curriculum' && renderCurriculum()}
                                        {activeTab === 'projects' && renderProjects()}
                                        {activeTab === 'questions' && renderQuestions()}
                                    </motion.div>
                                </AnimatePresence>
                            )}
                        </div>
                    </>
                ) : (
                    <div className="flex-1 flex flex-col items-center justify-center text-gray-400 p-8 text-center h-full">
                        <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mb-4">
                            <School size={32} className="opacity-50" />
                        </div>
                        <h3 className="font-bold text-gray-600 mb-1">Select a Class</h3>
                        <p className="text-sm">Choose a Basis from the list to view its structure.</p>
                    </div>
                )}
            </div>


            {/* Global Delete Confirmation Modal */}
            <AnimatePresence>
                {deleteModal.isOpen && (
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
                            <h3 className="font-bold text-xl text-[#2e1a47] mb-2">{deleteModal.title}</h3>
                            <p className="text-gray-500 text-sm mb-6 leading-relaxed">
                                {deleteModal.message}
                            </p>

                            <div className="flex gap-3">
                                <button
                                    onClick={closeDeleteModal}
                                    disabled={deleteModal.isProcessing}
                                    className="flex-1 py-3 px-4 bg-gray-100 text-gray-700 font-medium rounded-xl hover:bg-gray-200 transition-colors disabled:opacity-50"
                                >
                                    Batal
                                </button>
                                <button
                                    onClick={deleteModal.onConfirm}
                                    disabled={deleteModal.isProcessing}
                                    className="flex-1 py-3 px-4 bg-red-600 text-white font-bold rounded-xl hover:bg-red-700 transition-colors disabled:opacity-70 flex items-center justify-center gap-2"
                                >
                                    {deleteModal.isProcessing ? (
                                        <>
                                            <Loader2 size={18} className="animate-spin" />
                                            Menghapus...
                                        </>
                                    ) : (
                                        <>
                                            <Trash2 size={18} />
                                            Ya, Hapus
                                        </>
                                    )}
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Modal Edit Nama Kelas */}
            <AnimatePresence>
                {editModal.isOpen && (
                    <motion.div
                        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
                        onClick={closeEditModal}
                    >
                        <motion.div
                            initial={{ scale: 0.95, y: 10 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.95 }}
                            className="bg-white rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden"
                            onClick={e => e.stopPropagation()}
                        >
                            {/* Header Modal */}
                            <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-gray-100">
                                <div className="flex items-center gap-2">
                                    <div className="p-1.5 bg-[#FFC107]/20 rounded-lg">
                                        <Pencil size={16} className="text-[#2e1a47]" />
                                    </div>
                                    <h3 className="font-bold text-[#2e1a47]">Edit Nama Kelas</h3>
                                </div>
                                <button onClick={closeEditModal} className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors">
                                    <X size={18} />
                                </button>
                            </div>

                            {/* Body Modal */}
                            <div className="px-6 py-5">
                                <p className="text-xs text-gray-400 mb-1 font-medium">Kode Basis</p>
                                <p className="text-sm font-bold text-gray-700 mb-4 font-mono bg-gray-50 px-3 py-2 rounded-lg">{editModal.basisId}</p>

                                <label className="text-xs text-gray-400 font-medium block mb-1">Nama Tampilan</label>
                                <input
                                    type="text"
                                    value={editModal.inputValue}
                                    onChange={e => setEditModal(prev => ({ ...prev, inputValue: e.target.value }))}
                                    onKeyDown={e => { if (e.key === 'Enter') handleSaveName(); if (e.key === 'Escape') closeEditModal(); }}
                                    placeholder="Masukkan nama kelas..."
                                    autoFocus
                                    className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl text-sm font-medium text-gray-800 focus:outline-none focus:border-[#FFC107] transition-colors"
                                />
                                <p className="text-xs text-gray-400 mt-2">
                                    ⚠️ Perubahan ini hanya mengubah tampilan nama di Admin Panel. Tidak mempengaruhi data siswa atau sertifikat.
                                </p>
                            </div>

                            {/* Footer Modal */}
                            <div className="flex gap-3 px-6 pb-6">
                                <button
                                    onClick={closeEditModal}
                                    disabled={editModal.isSaving}
                                    className="flex-1 py-2.5 px-4 bg-gray-100 text-gray-700 font-medium rounded-xl hover:bg-gray-200 transition-colors disabled:opacity-50 text-sm"
                                >
                                    Batal
                                </button>
                                <button
                                    onClick={handleSaveName}
                                    disabled={editModal.isSaving || !editModal.inputValue.trim()}
                                    className="flex-1 py-2.5 px-4 bg-[#2e1a47] text-white font-bold rounded-xl hover:bg-[#3d2360] transition-colors disabled:opacity-50 text-sm flex items-center justify-center gap-2"
                                >
                                    {editModal.isSaving ? (
                                        <><Loader2 size={16} className="animate-spin" /> Menyimpan...</>
                                    ) : (
                                        <><Check size={16} /> Simpan
                                        </>
                                    )}
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div >
    );
}

const TabBtn = ({ id, icon: Icon, label, active, set }) => (
    <button
        onClick={() => set(id)}
        className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${active === id
            ? 'bg-white text-[#2e1a47] shadow-sm'
            : 'text-gray-500 hover:bg-gray-200/50 hover:text-gray-700'
            }`}
    >
        <Icon size={16} />
        {label}
    </button>
);

const EmptyState = ({ label }) => (
    <div className="flex flex-col items-center justify-center py-12 text-gray-400 border-2 border-dashed border-gray-200 rounded-xl">
        <Database size={24} className="mb-2 opacity-50" />
        <p>{label}</p>
    </div>
);
