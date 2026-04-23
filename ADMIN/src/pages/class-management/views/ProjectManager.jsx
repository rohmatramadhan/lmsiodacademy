import React, { useState, useEffect, useRef } from 'react';
import { useParams, useOutletContext } from 'react-router-dom';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../../../lib/firebase';
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, DragOverlay } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Edit3, Trash2, FolderOpen, Plus, Loader2, Save, X, ExternalLink, Upload, ChevronDown, ChevronRight } from 'lucide-react';
import Swal from 'sweetalert2';
import { motion, AnimatePresence } from 'framer-motion';

function StatusBadge({ tipe }) {
    const t = (tipe || '').toLowerCase();
    if (t === 'mudah') return <span className="text-[10px] font-bold px-3 py-1 rounded-full" style={{ background: '#dcfce7', color: '#16a34a' }}>MUDAH</span>;
    if (t === 'sedang') return <span className="text-[10px] font-bold px-3 py-1 rounded-full" style={{ background: '#ffedd5', color: '#ea580c' }}>SEDANG</span>;
    if (t === 'sulit') return <span className="text-[10px] font-bold px-3 py-1 rounded-full" style={{ background: '#fee2e2', color: '#dc2626' }}>SULIT</span>;
    if (t === 'capstone' || t === 'final project') return <span className="text-[10px] font-bold px-3 py-1 rounded-full" style={{ background: '#dcfce7', color: '#16a34a' }}>CAPSTONE</span>;
    if (t === 'mini project') return <span className="text-[10px] font-bold px-3 py-1 rounded-full" style={{ background: '#dbeafe', color: '#2563eb' }}>MINI PROJECT</span>;
    return <span className="text-[10px] font-bold px-3 py-1 rounded-full" style={{ background: '#f8f9fc', color: '#6b7280' }}>{(tipe || 'TUGAS').toUpperCase()}</span>;
}

function SortableProjectListItem({ id, proj, index, onEdit, onDelete }) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
    const style = { 
        transform: CSS.Transform.toString(transform), 
        transition, 
        opacity: isDragging ? 0.6 : 1, 
        zIndex: isDragging ? 50 : 1 
    };

    return (
        <div 
            ref={setNodeRef} 
            style={style} 
            className={`flex items-center justify-between p-4 bg-[#fffdf5] border-l-4 border-l-[#ffc107] border border-gray-100 rounded-2xl shadow-[0px_2px_8px_rgba(0,0,0,0.02)] hover:shadow-[0px_8px_24px_rgba(0,0,0,0.05)] hover:-translate-y-0.5 transition-all duration-300 group`}
        >
            <div className="flex items-center gap-4 flex-1 min-w-0">
                <div {...attributes} {...listeners} className="cursor-grab text-amber-200 hover:text-[#ffc107] transition-colors p-1">
                    <GripVertical size={18} />
                </div>
                
                <div className="flex flex-col min-w-0">
                    <div className="flex items-center gap-2.5 mb-0.5">
                        <span className="text-[9px] font-black text-[#ffc107] bg-amber-50 px-1.5 py-0.5 rounded-md tracking-tighter">
                            ITEM {(proj.Urutan || proj.order || index + 1).toString().padStart(2, '0')}
                        </span>
                        <h4 className="font-bold text-[#1a1a1a] text-[0.9rem] truncate tracking-tight">
                            {proj.Judul || proj.title || 'Project Tanpa Judul'}
                        </h4>
                    </div>
                    
                    <div className="flex items-center gap-3 flex-wrap">
                        <StatusBadge tipe={proj.Level || proj.Tipe} />
                        {proj.Link && (
                            <a href={proj.Link} target="_blank" rel="noreferrer" className="text-[9px] font-bold text-[#652f8e] hover:text-white hover:bg-[#652f8e] flex items-center gap-1 border border-[#652f8e]/20 px-2 py-0.5 rounded-lg transition-all">
                                <ExternalLink size={10} /> BRIEF
                            </a>
                        )}
                        {proj.Deskripsi && (
                            <p className="text-[10px] text-gray-400 line-clamp-1 max-w-md font-medium">
                                {proj.Deskripsi}
                            </p>
                        )}
                    </div>
                </div>
            </div>
            
            <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-all transform translate-x-1 group-hover:translate-x-0 shrink-0 ml-4">
                <button onClick={() => onEdit(proj)} className="p-2 text-gray-400 hover:text-[#652f8e] hover:bg-[#652f8e]/5 rounded-lg transition-all" title="Edit">
                    <Edit3 size={16} />
                </button>
                <button onClick={() => onDelete(proj)} className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all" title="Hapus">
                    <Trash2 size={16} />
                </button>
            </div>
        </div>
    );
}

export default function ProjectManager() {
    const { kodeBasis } = useParams();
    const { setHeaderActions, classInfo } = useOutletContext();
    const [projects, setProjects] = useState([]);
    const [competencies, setCompetencies] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [hasChanges, setHasChanges] = useState(false);
    const [activeId, setActiveId] = useState(null);
    const [modal, setModal] = useState({ isOpen: false, type: 'add', index: -1, data: null });
    const [collapsedGroups, setCollapsedGroups] = useState({});
    const fileInputRef = useRef(null);

    const isBootcamp = classInfo?.program === 'BOOTCAMP';

    useEffect(() => {
        setHeaderActions(
            <div className="flex gap-2">
                <input type="file" accept=".xlsx,.xls,.csv" ref={fileInputRef} onChange={handleFileUpload} className="hidden" />
                <button onClick={() => fileInputRef.current?.click()} className="flex items-center justify-center w-10 h-10 rounded-2xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] transition-colors" title="Import Data">
                    <Upload size={18} />
                </button>
                <button 
                    onClick={handleSave} 
                    disabled={!hasChanges || saving} 
                    className="flex items-center justify-center w-10 h-10 rounded-2xl text-white shadow-sm transition-colors" 
                    style={{ background: hasChanges && !saving ? '#652f8e' : '#d1d5db' }}
                    title="Simpan Perubahan"
                >
                    {saving ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />} 
                </button>
                <button onClick={() => openModal('add')} className="flex items-center justify-center w-10 h-10 rounded-2xl text-white shadow-sm transition-colors bg-[#652f8e] hover:bg-[#502570]" title="Buat Project Baru">
                    <Plus size={20} />
                </button>
            </div>
        );
        return () => setHeaderActions(null);
    }, [hasChanges, saving, projects, classInfo, competencies]);

    const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

    useEffect(() => {
        const fetch = async () => {
            try {
                const snap = await getDoc(doc(db, 'projects_v2', kodeBasis));
                if (snap.exists()) {
                    setProjects((snap.data().projects_list || snap.data().items || []).map(p => ({ ...p, _dndId: p._dndId || `proj_${Date.now()}_${Math.random().toString(36).substr(2, 9)}` })));
                }

                const assRef = doc(db, 'assessment', kodeBasis);
                const assSnap = await getDoc(assRef);
                if (assSnap.exists()) {
                    const roadmap = assSnap.data().roadmap || [];
                    const compList = roadmap.filter(r => {
                        const t = (r.tipe || '').toLowerCase();
                        return !t.includes('pretest') && !t.includes('posttest') && !t.includes('prepost');
                    });
                    setCompetencies(compList.map(c => c.nama_kompetensi || c.id_kompetensi));
                }
            } catch (err) {
                console.error(err);
                Swal.fire('Error', 'Gagal memuat data project.', 'error'); 
            } finally { 
                setLoading(false); 
            }
        };
        fetch();
    }, [kodeBasis]);

    const handleDragEnd = ({ active, over }) => {
        setActiveId(null);
        if (!over || active.id === over.id) return;

        const activeProj = projects.find(p => p._dndId === active.id);
        const overProj = projects.find(p => p._dndId === over.id);
        
        if (!activeProj || !overProj) return;

        const activeComp = activeProj.kompetensi || activeProj.Nama_Kompetensi || 'Tanpa Kompetensi';
        const overComp = overProj.kompetensi || overProj.Nama_Kompetensi || 'Tanpa Kompetensi';

        if (activeComp === overComp) {
            const groupProjects = projects.filter(p => (p.kompetensi || p.Nama_Kompetensi || 'Tanpa Kompetensi') === activeComp);
            const oldIdx = groupProjects.findIndex(p => p._dndId === active.id);
            const newIdx = groupProjects.findIndex(p => p._dndId === over.id);
            
            const newGroupProjects = arrayMove(groupProjects, oldIdx, newIdx);
            const otherProjects = projects.filter(p => (p.kompetensi || p.Nama_Kompetensi || 'Tanpa Kompetensi') !== activeComp);
            
            setProjects([...otherProjects, ...newGroupProjects]);
            setHasChanges(true);
        }
    };

    const groupedProjects = {};
    if (isBootcamp) {
        competencies.forEach(c => groupedProjects[c] = []);
    }
    projects.forEach(p => {
        const comp = p.kompetensi || p.Nama_Kompetensi || 'Tanpa Kompetensi';
        if (!groupedProjects[comp]) groupedProjects[comp] = [];
        groupedProjects[comp].push(p);
    });

    const handleSave = async () => {
        setSaving(true);
        try {
            const listToSaveDb = [];
            const newListState = [];
            let globalIndex = 1;
            
            Object.keys(groupedProjects).forEach(comp => {
                groupedProjects[comp].forEach(proj => {
                    const { _dndId, ...rest } = proj;
                    const updatedProj = { ...rest, order: globalIndex, Urutan: globalIndex };
                    listToSaveDb.push(updatedProj);
                    newListState.push({ ...updatedProj, _dndId });
                    globalIndex++;
                });
            });

            await setDoc(doc(db, 'projects_v2', kodeBasis), { projects_list: listToSaveDb }, { merge: true });
            setProjects(newListState);
            setHasChanges(false); 
            Swal.fire('Tersimpan!', 'Daftar project berhasil diperbarui.', 'success');
        } catch { 
            Swal.fire('Error', 'Gagal menyimpan.', 'error'); 
        } finally { 
            setSaving(false); 
        }
    };

    const handleDelete = (proj) => {
        Swal.fire({ title: 'Hapus Project?', text: `"${proj.Judul || proj.title}" akan dihapus.`, icon: 'warning', showCancelButton: true, confirmButtonColor: '#dc2626', confirmButtonText: 'Ya', cancelButtonText: 'Batal' })
            .then(r => { 
                if (r.isConfirmed) { 
                    setProjects(p => p.filter(x => x._dndId !== proj._dndId)); 
                    setHasChanges(true); 
                } 
            });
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
                const imported = data.map(row => ({ 
                    Judul: row['Judul Project'] || row['Judul'] || 'Tanpa Judul', 
                    Level: row['Level'] || 'Mudah', 
                    kompetensi: row['Kompetensi'] || row['Nama_Kompetensi'] || '', 
                    Nama_Kompetensi: row['Kompetensi'] || row['Nama_Kompetensi'] || '',
                    Deskripsi: row['Deskripsi'] || '', 
                    Link: row['Link Brief'] || row['Link Project'] || '', 
                    Kode_Basis: kodeBasis,
                    _dndId: `imp_${Date.now()}_${Math.random().toString(36).substr(2, 9)}` 
                }));
                setProjects(p => [...p, ...imported]); 
                setHasChanges(true); 
                Swal.fire('Berhasil!', `${imported.length} project di-import.`, 'success');
            };
            reader.readAsBinaryString(file);
        } catch { Swal.fire('Error', 'Gagal membaca file.', 'error'); }
        finally { e.target.value = ''; }
    };

    const openModal = (type, data = null, targetCompetency = null) => {
        let idx = -1;
        if (data) {
            idx = projects.findIndex(p => p._dndId === data._dndId);
        }

        setModal({ 
            isOpen: true, 
            type, 
            index: idx, 
            data: data ? { ...data } : { 
                Judul: '', 
                Level: 'Mudah', 
                kompetensi: targetCompetency || (isBootcamp && competencies.length > 0 ? competencies[0] : ''), 
                Link: '', 
                Deskripsi: '', 
                _dndId: `proj_${Date.now()}_${Math.random().toString(36).substr(2, 9)}` 
            } 
        });
    };

    const saveModal = (e) => {
        e.preventDefault();
        if (!modal.data.Judul.trim()) return Swal.fire('Oops', 'Judul wajib diisi.', 'warning');
        
        const newData = { 
            ...modal.data, 
            Kode_Basis: kodeBasis,
            Nama_Kompetensi: modal.data.kompetensi,
            has_competency: !!modal.data.kompetensi
        };

        setProjects(p => { 
            const u = [...p]; 
            if (modal.type === 'add') u.push(newData); 
            else u[modal.index] = newData; 
            return u; 
        });
        setHasChanges(true); 
        setModal({ isOpen: false, type: 'add', index: -1, data: null });
    };

    const toggleGroup = (compName) => {
        setCollapsedGroups(prev => ({ ...prev, [compName]: !prev[compName] }));
    };

    const activeItem = activeId ? projects.find(p => p._dndId === activeId) : null;

    if (loading) return <div className="flex justify-center h-52 items-center"><Loader2 className="animate-spin text-[#652f8e]" size={32} /></div>;

    return (
        <div className="space-y-8 relative">
            <div className="w-full"></div>

            {Object.keys(groupedProjects).length === 0 ? (
                <div className="text-center py-16">
                    <div className="w-14 h-14 bg-purple-50 flex items-center justify-center rounded-2xl mx-auto mb-4 text-[#652f8e]"><FolderOpen size={28} /></div>
                    <h3 className="font-bold text-[#2e1a47] mb-1">Belum ada Project</h3><p className="text-sm text-gray-500">Tambahkan project atau tugas untuk basis ini.</p>
                </div>
            ) : (
                <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={e => setActiveId(e.active.id)} onDragEnd={handleDragEnd}>
                    <div className="space-y-8">
                        {Object.entries(groupedProjects).map(([compName, compProjects]) => {
                            const isCollapsed = collapsedGroups[compName];
                            return (
                                <div key={compName} className="bg-white p-6 rounded-[2rem] shadow-[0px_12px_40px_rgba(0,0,0,0.02)] border border-gray-50 transition-all duration-500">
                                    <div className={`flex justify-between items-center gap-10 ${isCollapsed ? '' : 'mb-6'}`}>
                                        <div className="flex items-center gap-4 cursor-pointer group flex-1 min-w-0" onClick={() => toggleGroup(compName)}>
                                            <div className="w-14 h-14 rounded-[1.25rem] bg-[#f8f7ff] text-[#652f8e] flex items-center justify-center shrink-0 shadow-inner group-hover:bg-[#652f8e] group-hover:text-white transition-all duration-300">
                                                <FolderOpen size={24} />
                                            </div>
                                            <div className="flex flex-col min-w-0">
                                                <div className="flex items-center gap-2">
                                                    <h3 className="font-bold text-lg text-[#1a1a1a] tracking-tight group-hover:text-[#652f8e] transition-colors truncate">{compName}</h3>
                                                    <div className={`text-gray-400 group-hover:text-[#652f8e] transition-all duration-300 ${isCollapsed ? 'rotate-0' : 'rotate-180'} ml-4 shrink-0`}>
                                                        <ChevronDown size={22} strokeWidth={2.5} />
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-2 mt-0.5">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-[#ffc107]"></span>
                                                    <p className="text-[10px] font-bold text-black uppercase tracking-widest">{compProjects.length} Project</p>
                                                </div>
                                            </div>
                                        </div>
                                        
                                        <button 
                                            onClick={() => openModal('add', null, compName)} 
                                            className="flex items-center justify-center w-11 h-11 bg-[#652f8e] text-white rounded-2xl shadow-[0px_8px_20px_rgba(101,47,142,0.2)] hover:bg-[#502570] hover:shadow-[0px_12px_24px_rgba(101,47,142,0.3)] hover:-translate-y-0.5 transition-all duration-300 shrink-0"
                                            title="Tambah Project"
                                        >
                                            <Plus size={22} strokeWidth={2.5} />
                                        </button>
                                    </div>
                                    
                                    <AnimatePresence>
                                        {!isCollapsed && (
                                            <motion.div 
                                                initial={{ height: 0, opacity: 0 }} 
                                                animate={{ height: 'auto', opacity: 1 }} 
                                                exit={{ height: 0, opacity: 0 }} 
                                                transition={{ duration: 0.3, ease: 'easeInOut' }}
                                                className="overflow-hidden"
                                            >
                                                {compProjects.length === 0 ? (
                                                    <div className="text-center py-6 bg-gray-50 rounded-2xl border border-dashed border-gray-200">
                                                        <p className="text-sm text-gray-400 font-medium">Belum ada item di grup ini.</p>
                                                    </div>
                                                ) : (
                                                    <SortableContext items={compProjects.map(p => p._dndId)} strategy={verticalListSortingStrategy}>
                                                        <div className="space-y-3 pt-2">
                                                            {compProjects.map((proj, idx) => (
                                                                <SortableProjectListItem key={proj._dndId} id={proj._dndId} proj={proj} index={idx} onEdit={openModal} onDelete={handleDelete} />
                                                            ))}
                                                        </div>
                                                    </SortableContext>
                                                )}
                                            </motion.div>
                                        )}
                                    </AnimatePresence>
                                </div>
                            );
                        })}
                    </div>
                    <DragOverlay>
                        {activeItem ? (
                            <div className="bg-white border-2 border-[#652f8e] rounded-2xl p-4 shadow-2xl opacity-90 flex items-center gap-3">
                                <GripVertical size={20} className="text-gray-300" />
                                <h4 className="font-bold text-[#2e1a47]">{activeItem.Judul || activeItem.title}</h4>
                            </div>
                        ) : null}
                    </DragOverlay>
                </DndContext>
            )}

            <AnimatePresence>
                {modal.isOpen && (
                    <div className="fixed inset-0 z-[100] flex justify-end">
                        <motion.div 
                            initial={{ opacity: 0 }} 
                            animate={{ opacity: 1 }} 
                            exit={{ opacity: 0 }} 
                            className="absolute inset-0 bg-black/40 backdrop-blur-sm"
                            onClick={() => setModal({ isOpen: false, type: 'add', index: -1, data: null })}
                        />
                        <motion.div 
                            initial={{ x: '100%' }} 
                            animate={{ x: 0 }} 
                            exit={{ x: '100%' }} 
                            transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                            className="relative bg-white w-full max-w-2xl h-full shadow-2xl flex flex-col z-10"
                        >
                            <div className="flex justify-between items-center px-8 py-6 border-b border-gray-100 shrink-0">
                                <h3 className="font-bold text-[#2e1a47] text-2xl">{modal.type === 'add' ? 'Buat Project Baru' : 'Edit Project'}</h3>
                                <button onClick={() => setModal({ isOpen: false, type: 'add', index: -1, data: null })} className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-xl transition-colors"><X size={24} /></button>
                            </div>
                            <div className="p-8 overflow-y-auto flex-1">
                                <form id="proj-form" onSubmit={saveModal} className="space-y-6">
                                    <div><label className="block text-xs font-bold text-gray-500 uppercase mb-2 tracking-wider">Judul Project *</label><input type="text" required value={modal.data.Judul} onChange={e => setModal(p => ({ ...p, data: { ...p.data, Judul: e.target.value } }))} className="w-full px-5 py-4 border border-gray-200 rounded-2xl text-[1rem] font-semibold outline-none focus:border-[#652f8e] focus:ring-1 focus:ring-[#652f8e] transition-all" /></div>
                                    <div className="grid grid-cols-2 gap-6">
                                        <div>
                                            <label className="block text-xs font-bold text-gray-500 uppercase mb-2 tracking-wider">Level</label>
                                            <select value={modal.data.Level || 'Mudah'} onChange={e => setModal(p => ({ ...p, data: { ...p.data, Level: e.target.value } }))} className="w-full px-5 py-4 border border-gray-200 rounded-2xl text-[1rem] font-semibold outline-none focus:border-[#652f8e] focus:ring-1 focus:ring-[#652f8e] bg-white transition-all cursor-pointer">
                                                <option value="Mudah">🟢 Mudah</option>
                                                <option value="Sedang">🟠 Sedang</option>
                                                <option value="Sulit">🔴 Sulit</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-xs font-bold text-gray-500 uppercase mb-2 tracking-wider">Kompetensi</label>
                                            {isBootcamp && competencies.length > 0 ? (
                                                <select value={modal.data.kompetensi} onChange={e => setModal(p => ({ ...p, data: { ...p.data, kompetensi: e.target.value } }))} className="w-full px-5 py-4 border border-gray-200 rounded-2xl text-[1rem] font-semibold outline-none focus:border-[#652f8e] focus:ring-1 focus:ring-[#652f8e] bg-white transition-all cursor-pointer">
                                                    <option value="">-- Pilih Kompetensi --</option>
                                                    {competencies.map(c => <option key={c} value={c}>{c}</option>)}
                                                    {modal.data.kompetensi && !competencies.includes(modal.data.kompetensi) && (
                                                        <option value={modal.data.kompetensi}>{modal.data.kompetensi}</option>
                                                    )}
                                                </select>
                                            ) : (
                                                <input type="text" value={modal.data.kompetensi} onChange={e => setModal(p => ({ ...p, data: { ...p.data, kompetensi: e.target.value } }))} className="w-full px-5 py-4 border border-gray-200 rounded-2xl text-[1rem] font-semibold outline-none focus:border-[#652f8e] focus:ring-1 focus:ring-[#652f8e] transition-all" />
                                            )}
                                        </div>
                                    </div>
                                    <div><label className="block text-xs font-bold text-gray-500 uppercase mb-2 tracking-wider">Link Brief (Opsional)</label><input type="url" value={modal.data.Link} onChange={e => setModal(p => ({ ...p, data: { ...p.data, Link: e.target.value } }))} className="w-full px-5 py-4 border border-gray-200 rounded-2xl text-[1rem] font-semibold outline-none focus:border-[#652f8e] focus:ring-1 focus:ring-[#652f8e] transition-all" /></div>
                                    <div><label className="block text-xs font-bold text-gray-500 uppercase mb-2 tracking-wider">Deskripsi</label><textarea rows="4" value={modal.data.Deskripsi} onChange={e => setModal(p => ({ ...p, data: { ...p.data, Deskripsi: e.target.value } }))} className="w-full px-5 py-4 border border-gray-200 rounded-2xl text-[1rem] font-semibold outline-none focus:border-[#652f8e] focus:ring-1 focus:ring-[#652f8e] transition-all resize-y" /></div>
                                </form>
                            </div>
                            <div className="flex justify-end gap-3 px-8 py-6 border-t border-gray-100 bg-gray-50 shrink-0">
                                <button type="button" onClick={() => setModal({ isOpen: false, type: 'add', index: -1, data: null })} className="px-6 py-3 text-[1rem] font-semibold text-gray-600 hover:bg-gray-200 rounded-2xl transition-colors">Batal</button>
                                <button type="submit" form="proj-form" className="px-8 py-3 text-[1rem] font-bold text-white rounded-2xl shadow-sm transition-colors bg-[#652f8e] hover:bg-[#502570]">Simpan Project</button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
}

