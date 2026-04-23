import React, { useState, useEffect, useRef } from 'react';
import { useParams, useOutletContext } from 'react-router-dom';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '../../../lib/firebase';
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, DragOverlay } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Edit3, Trash2, Plus, Loader2, Save, X, FileText, Video, BookOpen, Upload, LayoutGrid, ChevronDown, ChevronRight, FolderOpen, Info } from 'lucide-react';
import Swal from 'sweetalert2';
import { certCurriculumService } from '../../../services/certCurriculumService';
import { motion, AnimatePresence } from 'framer-motion';

function MaterialIcon({ kategori }) {
    const k = (kategori || '').toLowerCase();
    if (k.includes('video') || k.includes('rekaman')) {
        const isRekaman = k.includes('rekaman');
        return (
            <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${isRekaman ? 'bg-indigo-50 text-indigo-600' : 'bg-purple-50 text-[#652f8e]'}`}>
                <Video size={18} />
            </div>
        );
    }
    if (k.includes('ppt') || k.includes('slide')) {
        return <div className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 bg-amber-50 text-[#d97706]"><FileText size={18} /></div>;
    }
    if (k.includes('reading') || k.includes('bacaan') || k.includes('material')) {
        return <div className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 bg-blue-50 text-blue-600"><BookOpen size={18} /></div>;
    }
    return <div className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 bg-gray-100 text-gray-500"><BookOpen size={18} /></div>;
}

function SortableItem({ id, item, onEdit, onDelete }) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
    const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1, zIndex: isDragging ? 10 : 1 };
    
    const kategori = item.Kategori || item.Tipe || '';
    const k = kategori.toLowerCase();
    
    let icon = <BookOpen size={20} className="text-gray-500" />;
    let iconClass = "text-gray-500";
    let badgeClass = "bg-gray-100 text-gray-600";

    if (k.includes('video') || k.includes('rekaman')) {
        const isRekaman = k.includes('rekaman');
        icon = <Video size={20} />;
        iconClass = isRekaman ? "text-indigo-600" : "text-[#652f8e]";
        badgeClass = isRekaman ? "bg-indigo-50 text-indigo-700" : "bg-purple-50 text-purple-700";
    } else if (k.includes('ppt') || k.includes('slide')) {
        icon = <FileText size={20} />;
        iconClass = "text-[#d97706]";
        badgeClass = "bg-amber-50 text-amber-700";
    } else if (k.includes('reading') || k.includes('bacaan') || k.includes('material')) {
        icon = <BookOpen size={20} />;
        iconClass = "text-blue-600";
        badgeClass = "bg-blue-50 text-blue-700";
    }

    return (
        <div ref={setNodeRef} style={style} className={`bg-gray-50 rounded-lg p-4 flex justify-between items-center group hover:bg-gray-100 transition-colors border border-gray-100 ${isDragging ? 'shadow-lg border-[#652f8e]' : ''}`}>
            <div className="flex items-center gap-4 flex-1 min-w-0">
                <div {...attributes} {...listeners} className="cursor-grab text-gray-300 hover:text-[#652f8e] transition-colors shrink-0">
                    <GripVertical size={16} />
                </div>
                <div className={iconClass + " shrink-0"}>
                    {icon}
                </div>
                <div className="flex-1 min-w-0">
                    <a href={item.URL} target="_blank" rel="noreferrer" className="text-[0.875rem] font-semibold text-gray-900 group-hover:text-[#652f8e] transition-colors line-clamp-1">{item.Judul}</a>
                    <div className="flex items-center gap-2 mt-0.5">
                        <span className={`text-[0.7rem] font-bold px-2 py-0.5 rounded-md uppercase tracking-tight ${badgeClass}`}>{kategori || 'Materi'}</span>
                        {item.Kode_Kelas && <span className="text-[0.625rem] font-bold bg-[#fff8e1] text-[#b45309] px-2 py-0.5 rounded-full uppercase tracking-wider">Batch: {item.Kode_Kelas}</span>}
                    </div>
                </div>
            </div>
            
            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                <button onClick={() => onEdit(item)} className="p-2 text-gray-400 hover:text-[#ffc107] hover:bg-amber-50 rounded-lg transition-colors"><Edit3 size={16} /></button>
                <button onClick={() => onDelete(item)} className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"><Trash2 size={16} /></button>
            </div>
        </div>
    );
}

export default function MaterialManager() {
    const { kodeBasis } = useParams();
    const { setHeaderActions, classInfo } = useOutletContext();
    const [modules, setModules] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [hasChanges, setHasChanges] = useState(false);
    const [collapsed, setCollapsed] = useState({});
    const [modalConfig, setModalConfig] = useState({ isOpen: false, type: 'add', moduleIndex: -1, data: null });
    const [activeId, setActiveId] = useState(null);
    const fileInputRef = useRef(null);
    const [newModuleModal, setNewModuleModal] = useState(false);
    const [newModuleName, setNewModuleName] = useState('');

    const prog = classInfo?.program?.toUpperCase() || '';
    const collectionTarget = (prog.includes('VL') || prog.includes('VIDEO LEARNING')) ? 'materials_vl' : 'materials_v2';

    useEffect(() => {
        setHeaderActions(
            <div className="flex gap-2">
                <input type="file" accept=".xlsx,.xls,.csv" ref={fileInputRef} onChange={handleFileUpload} className="hidden" />
                <button onClick={() => fileInputRef.current?.click()} className="flex items-center justify-center w-10 h-10 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 shadow-[0px_4px_12px_rgba(0,0,0,0.02)] transition-colors" title="Import Data">
                    <Upload size={18} />
                </button>
            </div>
        );
        return () => setHeaderActions(null);
    }, [hasChanges, saving, modules, classInfo]);

    const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

    useEffect(() => {
        const fetchMaterials = async () => {
            if (!classInfo?.program) return; // Wait until classInfo is loaded
            try {
                const snap = await getDoc(doc(db, collectionTarget, kodeBasis));
                if (snap.exists()) {
                    setModules((snap.data().modules || []).map(mod => ({
                        ...mod,
                        // Filter out Rekaman items — they are managed in the Rekaman Zoom menu
                        items: (mod.items || [])
                            .filter(item => {
                                const k = (item.Kategori || item.Tipe || '').toLowerCase();
                                return !k.includes('rekaman');
                            })
                            .map((item, idx) => ({ 
                                ...item, 
                                _dndId: item._dndId || `${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
                                Urutan: item.Urutan || idx + 1
                            }))
                    })));
                }
            } catch { Swal.fire('Error', 'Gagal memuat materi.', 'error'); }
            finally { setLoading(false); }
        };
        fetchMaterials();
    }, [kodeBasis, classInfo, collectionTarget]);

    const handleAddModule = (e) => {
        e.preventDefault();
        if (!newModuleName.trim()) return;
        setModules(prev => [...prev, { name: newModuleName.trim(), items: [] }]);
        setNewModuleName('');
        setNewModuleModal(false);
        setHasChanges(true);
    };

    const handleDragEnd = (event, moduleIndex) => {
        const { active, over } = event;
        setActiveId(null);
        if (!over || active.id === over.id) return;
        setModules(prev => {
            const updated = [...prev], mod = { ...updated[moduleIndex] };
            mod.items = arrayMove(mod.items, mod.items.findIndex(i => i._dndId === active.id), mod.items.findIndex(i => i._dndId === over.id));
            updated[moduleIndex] = mod; return updated;
        });
        setHasChanges(true);
    };

    const handleSave = async () => {
        setSaving(true);
        try {
            // Calculate global sequence (Urutan) based on order
            let globalIndex = 1;
            const cleanModules = modules.map(mod => ({ 
                ...mod, 
                items: mod.items.map(({ _dndId, ...rest }) => {
                    const item = { ...rest, Urutan: globalIndex };
                    globalIndex++;
                    return item;
                }) 
            }));
            
            await updateDoc(doc(db, collectionTarget, kodeBasis), { modules: cleanModules });

            const certItems = cleanModules.map((mod, index) => ({
                id: `${kodeBasis}_COMP_${index + 1}`, nama_kompetensi: mod.name,
                topiks: mod.items.filter(i => !['video', 'rekaman'].includes((i.Tipe || '').toLowerCase())).map(i => ({ topik: i.Judul, sub_topik: i.Kategori || '' })),
                linked_quizzes: []
            })).filter(c => c.topiks.length > 0);

            // UPDATED: versioning-aware cert sync
            await certCurriculumService.saveCertCurriculum(kodeBasis, certItems);

            setHasChanges(false); Swal.fire('Tersimpan!', 'Kurikulum berhasil diperbarui.', 'success');
        } catch { Swal.fire('Error', 'Gagal menyimpan.', 'error'); }
        finally { setSaving(false); }
    };

    const handleFileUpload = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            const XLSX = await import('xlsx');
            const reader = new FileReader();
            reader.onload = (evt) => {
                const data = XLSX.utils.sheet_to_json(XLSX.read(evt.target.result, { type: 'binary' }).Sheets[XLSX.read(evt.target.result, { type: 'binary' }).SheetNames[0]]);
                if (!data.length) return Swal.fire('Kosong', 'File tidak ada data.', 'warning');
                const moduleMap = {};
                data.forEach(row => {
                    const modName = row['Sesi / Modul'] || row['Modul'] || row['Sesi'] || 'Umum';
                    if (!moduleMap[modName]) moduleMap[modName] = [];
                    const tRaw = (row['Kategori'] || row['Tipe Konten'] || row['Tipe'] || '').toLowerCase();
                    let kategori = 'Reading Material';
                    let tipe = 'reading';
                    
                    if (tRaw.includes('ppt') || tRaw.includes('slide')) {
                        kategori = 'PPT';
                        tipe = 'ppt';
                    } else if (tRaw.includes('rekaman')) {
                        kategori = 'Video Rekaman';
                        tipe = 'rekaman';
                    } else if (tRaw.includes('video')) {
                        kategori = 'Video';
                        tipe = 'video';
                    } else if (tRaw.includes('bacaan') || tRaw.includes('reading') || tRaw.includes('material')) {
                        kategori = 'Reading Material';
                        tipe = 'reading';
                    }

                    moduleMap[modName].push({ 
                        Judul: row['Judul'] || row['Judul Konten'] || 'Tanpa Judul', 
                        URL: row['URL'] || row['Link'] || '', 
                        Tipe: tipe, 
                        Kategori: kategori,
                        Kode_Kelas: row['Kode Kelas'] || '', 
                        _dndId: `imp_${Date.now()}_${Math.random().toString(36).substr(2, 9)}` 
                    });
                });
                setModules(prev => {
                    const updated = [...prev];
                    Object.keys(moduleMap).forEach(name => {
                        const ex = updated.find(u => u.name?.toLowerCase() === name.toLowerCase());
                        if (ex) ex.items = [...(ex.items || []), ...moduleMap[name]];
                        else updated.push({ name, items: moduleMap[name] });
                    });
                    return updated;
                });
                setHasChanges(true); Swal.fire('Berhasil!', 'Data berhasil di-import. Klik Simpan untuk menyimpan ke database.', 'success');
            };
            reader.readAsBinaryString(file);
        } catch { Swal.fire('Error', 'Gagal membaca file.', 'error'); }
        finally { e.target.value = ''; }
    };

    if (loading) return <div className="flex justify-center h-52 items-center"><Loader2 className="animate-spin text-[#652f8e]" size={32} /></div>;

    return (
        <div className="space-y-8">
            <div className="w-full">
            </div>

            <div className="space-y-6">
                {modules.length === 0 ? (
                    <div className="text-center py-16"><div className="w-14 h-14 bg-purple-50 flex items-center justify-center rounded-2xl mx-auto mb-4 text-[#652f8e]"><LayoutGrid size={28} /></div><p className="text-sm text-gray-500">Belum ada kurikulum. Silakan import atau tambah manual.</p></div>
                ) : (
                    modules.map((mod, mIndex) => (
                        <div key={mIndex} className="bg-white rounded-2xl border border-gray-100 p-6 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] flex flex-col md:flex-row gap-6 items-start group">
                            <div className="w-14 h-14 rounded-2xl bg-[#f5f3ff] text-[#652f8e] flex items-center justify-center shrink-0">
                                <FolderOpen size={24} />
                            </div>
                            
                            <div className="flex-1 w-full">
                                <div className="flex flex-wrap justify-between items-start gap-4 mb-5">
                                    <div className="cursor-pointer" onClick={() => setCollapsed(p => ({ ...p, [mIndex]: !p[mIndex] }))}>
                                        <div className="flex items-center gap-2">
                                            <h3 className="font-bold text-gray-900 text-[1.125rem] hover:text-[#652f8e] transition-colors">{mod.name}</h3>
                                            <div className="text-gray-400">{collapsed[mIndex] ? <ChevronRight size={18} /> : <ChevronDown size={18} />}</div>
                                        </div>
                                        <p className="text-[0.875rem] text-gray-500 mt-1">{mod.items?.length || 0} Item</p>
                                    </div>
                                    <div className="flex gap-2">
                                        <button onClick={() => setModalConfig({ 
                                            isOpen: true, 
                                            type: 'add', 
                                            moduleIndex: mIndex, 
                                            data: { 
                                                Judul: '', 
                                                URL: '', 
                                                Tipe: 'document', 
                                                Kategori: 'Reading Material', 
                                                Kode_Kelas: '',
                                                Kode_Basis: kodeBasis,
                                                Priority: 2
                                            } 
                                        })}
                                            className="bg-gray-100 text-gray-600 px-3 py-1.5 rounded-lg text-[0.875rem] font-semibold flex items-center gap-2 hover:bg-[#f5f3ff] hover:text-[#652f8e] transition-colors">
                                            <Plus size={16} /> Tambah Item
                                        </button>
                                    </div>
                                </div>
                                
                                {!collapsed[mIndex] && (
                                    <div className="space-y-3">
                                        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={e => setActiveId(e.active.id)} onDragEnd={e => handleDragEnd(e, mIndex)}>
                                            <SortableContext items={mod.items?.map(i => i._dndId) || []} strategy={verticalListSortingStrategy}>
                                                {(mod.items || []).map(item => <SortableItem key={item._dndId} id={item._dndId} item={item} onEdit={i => setModalConfig({ isOpen: true, type: 'edit', moduleIndex: mIndex, data: { ...i } })} onDelete={i => Swal.fire({ title: 'Hapus?', text: `Hapus ${i.Judul}?`, icon: 'warning', showCancelButton: true, confirmButtonText: 'Ya', confirmButtonColor: '#dc2626' }).then(r => { if (r.isConfirmed) { setModules(p => { const u = [...p]; u[mIndex].items = u[mIndex].items.filter(x => x._dndId !== i._dndId); return u; }); setHasChanges(true); } })} />)}
                                            </SortableContext>
                                        </DndContext>
                                    </div>
                                )}
                            </div>
                        </div>
                    ))
                )}
            </div>


            
            {modalConfig.isOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
                    <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
                        <div className="flex justify-between items-center px-6 py-5 border-b border-gray-100">
                            <h3 className="font-bold text-[#2e1a47] text-lg">{modalConfig.type === 'add' ? 'Tambah Materi' : 'Edit Materi'}</h3>
                            <button onClick={() => setModalConfig({ isOpen: false, type: 'add', moduleIndex: -1, data: null })} className="text-gray-400 hover:text-red-500"><X size={20} /></button>
                        </div>
                        <form onSubmit={e => { 
                            e.preventDefault(); 
                            if (!modalConfig.data.Judul || !modalConfig.data.URL) return Swal.fire('Oops', 'Judul dan URL wajib.', 'warning'); 
                            
                            setModules(prev => prev.map((mod, idx) => {
                                if (idx !== modalConfig.moduleIndex) return mod;
                                if (modalConfig.type === 'add') {
                                    return {
                                        ...mod,
                                        items: [...(mod.items || []), { 
                                            ...modalConfig.data, 
                                            _dndId: `${Date.now()}_${Math.random().toString(36).substr(2, 9)}` 
                                        }]
                                    };
                                } else {
                                    return {
                                        ...mod,
                                        items: mod.items.map(item => item._dndId === modalConfig.data._dndId ? modalConfig.data : item)
                                    };
                                }
                            }));
                            
                            setHasChanges(true); 
                            setModalConfig({ isOpen: false, type: 'add', moduleIndex: -1, data: null }); 
                        }} className="p-6 space-y-4">
                            <div><label className="block text-xs font-bold text-gray-500 uppercase mb-1.5">Judul *</label><input type="text" required value={modalConfig.data.Judul} onChange={e => setModalConfig(p => ({ ...p, data: { ...p.data, Judul: e.target.value } }))} className="w-full px-3 py-2.5 border border-gray-200 rounded-2xl text-sm outline-none focus:border-[#652f8e] focus:ring-1 focus:ring-[#652f8e]" /></div>
                            <div><label className="block text-xs font-bold text-gray-500 uppercase mb-1.5">URL *</label><input type="url" required value={modalConfig.data.URL} onChange={e => setModalConfig(p => ({ ...p, data: { ...p.data, URL: e.target.value } }))} className="w-full px-3 py-2.5 border border-gray-200 rounded-2xl text-sm outline-none focus:border-[#652f8e] focus:ring-1 focus:ring-[#652f8e]" /></div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-bold text-gray-500 uppercase mb-1.5">Kategori</label>
                                    <select 
                                        value={modalConfig.data.Kategori || 'Reading Material'} 
                                        onChange={e => {
                                            const kat = e.target.value;
                                            let tip = 'document';
                                            let prio = 2; // Default for Reading Material
                                            
                                            if (kat === 'PPT') {
                                                tip = 'document';
                                                prio = 1;
                                            } else if (kat === 'Video') {
                                                tip = 'video';
                                                prio = 3;
                                            } else if (kat === 'Video Rekaman') {
                                                tip = 'video';
                                                prio = 4;
                                            }
                                            
                                            setModalConfig(p => ({ 
                                                ...p, 
                                                data: { ...p.data, Kategori: kat, Tipe: tip, Priority: prio } 
                                            }));
                                        }} 
                                        className="w-full px-3 py-2.5 border border-gray-200 rounded-2xl text-sm outline-none focus:border-[#652f8e] focus:ring-1 focus:ring-[#652f8e] bg-white"
                                    >
                                        <option value="PPT">PPT</option>
                                        <option value="Reading Material">Reading Material</option>
                                        <option value="Video">Video</option>
                                        <option value="Video Rekaman">Video Rekaman</option>
                                    </select>
                                </div>
                                <div><label className="block text-xs font-bold text-gray-500 uppercase mb-1.5">Kode Kelas</label><input type="text" value={modalConfig.data.Kode_Kelas} onChange={e => setModalConfig(p => ({ ...p, data: { ...p.data, Kode_Kelas: e.target.value } }))} className="w-full px-3 py-2.5 border border-gray-200 rounded-2xl text-sm outline-none focus:border-[#652f8e] focus:ring-1 focus:ring-[#652f8e]" /></div>
                            </div>
                            <div className="flex justify-end gap-3 pt-4"><button type="button" onClick={() => setModalConfig({ isOpen: false, type: 'add', moduleIndex: -1, data: null })} className="px-4 py-2.5 text-sm font-semibold text-gray-600 bg-gray-50 hover:bg-gray-100 rounded-2xl transition-colors">Batal</button><button type="submit" className="px-6 py-2.5 text-sm font-bold text-white rounded-2xl shadow-sm hover:opacity-90 transition-opacity" style={{ background: '#652f8e' }}>Simpan</button></div>
                        </form>
                    </div>
                </div>
            )}
            
            {newModuleModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
                    <div className="bg-white rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden">
                        <div className="flex justify-between items-center px-6 py-5 border-b border-gray-100">
                            <h3 className="font-bold text-[#2e1a47] text-lg">Tambah Modul / Sesi</h3>
                            <button onClick={() => setNewModuleModal(false)} className="text-gray-400 hover:text-red-500"><X size={20} /></button>
                        </div>
                        <form onSubmit={handleAddModule} className="p-6 space-y-4">
                            <div>
                                <label className="block text-xs font-bold text-gray-500 uppercase mb-1.5">Nama Modul *</label>
                                <input 
                                    type="text" 
                                    required 
                                    value={newModuleName} 
                                    onChange={e => setNewModuleName(e.target.value)} 
                                    placeholder="Contoh: Modul 1: Pendahuluan"
                                    className="w-full px-3 py-2.5 border border-gray-200 rounded-2xl text-sm outline-none focus:border-[#652f8e] focus:ring-1 focus:ring-[#652f8e]" 
                                    autoFocus
                                />
                            </div>
                            <div className="flex justify-end gap-3 pt-4">
                                <button type="button" onClick={() => setNewModuleModal(false)} className="px-4 py-2.5 text-sm font-semibold text-gray-600 bg-gray-50 hover:bg-gray-100 rounded-2xl transition-colors">Batal</button>
                                <button type="submit" className="px-6 py-2.5 text-sm font-bold text-white rounded-2xl shadow-sm hover:opacity-90 transition-opacity" style={{ background: '#652f8e' }}>Buat Modul</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
            {/* ── FLOATING ACTION BUTTONS (FAB) ── */}
            <div className="fixed bottom-8 right-8 flex flex-col gap-3 z-40">
                <motion.button
                    initial={{ scale: 0, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    whileHover={{ scale: 1.1 }}
                    whileTap={{ scale: 0.9 }}
                    onClick={() => setNewModuleModal(true)}
                    className="w-14 h-14 bg-[#652f8e] text-white rounded-full shadow-[0px_8px_24px_rgba(101,47,142,0.3)] flex items-center justify-center transition-colors hover:bg-[#502570]"
                    title="Tambah Modul"
                >
                    <Plus size={24} />
                </motion.button>

                <motion.button
                    initial={{ scale: 0, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    whileHover={{ scale: 1.1 }}
                    whileTap={{ scale: 0.9 }}
                    onClick={handleSave}
                    disabled={!hasChanges || saving}
                    className={`w-14 h-14 rounded-full flex items-center justify-center transition-all ${
                        hasChanges && !saving 
                        ? 'bg-[#16a34a] text-white shadow-[0px_8px_24px_rgba(22,163,74,0.3)] animate-pulse' 
                        : 'bg-gray-200 text-gray-400 cursor-not-allowed shadow-none'
                    }`}
                    title="Simpan Perubahan"
                >
                    {saving ? <Loader2 size={24} className="animate-spin" /> : <Save size={24} />}
                </motion.button>
            </div>
        </div>
    );
}

