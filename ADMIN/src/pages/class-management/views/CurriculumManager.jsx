import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '../../../lib/firebase';
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, DragOverlay } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Edit3, Trash2, Layers, Plus, Loader2, Save, X, List } from 'lucide-react';
import Swal from 'sweetalert2';

function SortableCompetency({ id, comp, index, onEdit, onDelete }) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
    const style = { transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 10 : 1 };

    return (
        <div ref={setNodeRef} style={style} className={`bg-white rounded-2xl p-6 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 flex gap-6 items-start group mb-6 transition-all hover:shadow-[0px_16px_48px_rgba(0,0,0,0.08)] ${isDragging ? 'opacity-50 scale-[1.02] shadow-2xl border-[#652f8e]' : ''}`}>
            <div className="w-12 h-12 rounded-2xl bg-[#f5f3ff] text-[#652f8e] flex items-center justify-center shrink-0">
                <span className="text-[1.125rem] font-bold">{index + 1}</span>
            </div>
            <div className="flex-1 w-full">
                <div className="flex justify-between items-start mb-4">
                    <div>
                        <div className="flex items-center gap-2 mb-1">
                            <h4 className="text-[1.125rem] font-bold text-gray-900 group-hover:text-[#652f8e] transition-colors">{comp.nama_kompetensi || 'Tanpa Nama'}</h4>
                        </div>
                        <p className="text-[0.875rem] text-gray-500">{comp.topiks ? comp.topiks.length : 0} Topik</p>
                    </div>
                    <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button onClick={() => onEdit(comp)} className="text-gray-400 hover:text-[#ffc107] p-2 rounded-lg hover:bg-amber-50 transition-colors" title="Edit">
                            <Edit3 size={18} />
                        </button>
                        <button onClick={() => onDelete(comp)} className="text-gray-400 hover:text-red-500 p-2 rounded-lg hover:bg-red-50 transition-colors" title="Hapus">
                            <Trash2 size={18} />
                        </button>
                        <div {...attributes} {...listeners} className="text-gray-300 hover:text-[#652f8e] p-2 cursor-grab transition-colors" title="Geser">
                            <GripVertical size={18} />
                        </div>
                    </div>
                </div>
                
                <div className="space-y-2 mt-4">
                    {comp.topiks && comp.topiks.length > 0 ? (
                        comp.topiks.map((t, idx) => (
                            <div key={idx} className="flex items-start gap-4 bg-gray-50 rounded-2xl p-3.5 border border-gray-100 hover:bg-gray-100 transition-colors group/topic">
                                <div className="w-7 h-7 rounded-lg bg-white text-gray-500 text-[0.75rem] font-bold flex items-center justify-center shrink-0 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 border border-gray-100">{idx + 1}</div>
                                <div>
                                    <h5 className="text-[0.875rem] font-semibold text-gray-900 group-hover/topic:text-[#652f8e] transition-colors">{t.topik || 'Topik kosong'}</h5>
                                    {t.sub_topik && <p className="text-[0.75rem] text-gray-500 mt-0.5">{t.sub_topik}</p>}
                                </div>
                            </div>
                        ))
                    ) : (
                        <div className="text-[0.875rem] text-gray-400 italic bg-gray-50 p-4 rounded-2xl text-center border border-dashed border-gray-200">Belum ada topik.</div>
                    )}
                </div>
            </div>
        </div>
    );
}

export default function CurriculumManager() {
    const { kodeBasis } = useParams();
    const [competencies, setCompetencies] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [hasChanges, setHasChanges] = useState(false);
    const [activeId, setActiveId] = useState(null);
    const [modal, setModal] = useState({ isOpen: false, type: 'add', data: null });

    const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

    useEffect(() => {
        const fetchCurriculum = async () => {
            try {
                const snap = await getDoc(doc(db, "curriculum_v2", kodeBasis));
                if (snap.exists()) setCompetencies((snap.data().items || []).map(item => ({ ...item, _dndId: item.id || `comp_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`, topiks: item.topiks || [] })));
            } catch { Swal.fire('Error', 'Gagal memuat data kurikulum.', 'error'); }
            finally { setLoading(false); }
        };
        fetchCurriculum();
    }, [kodeBasis]);

    const handleDragStart = (event) => setActiveId(event.active.id);
    const handleDragEnd = (event) => {
        const { active, over } = event;
        setActiveId(null);
        if (!over) return;
        if (active.id !== over.id) {
            setCompetencies(prev => arrayMove(prev, prev.findIndex(i => i._dndId === active.id), prev.findIndex(i => i._dndId === over.id)));
            setHasChanges(true);
        }
    };

    const handleSave = async () => {
        setSaving(true);
        try {
            const cleanItems = competencies.map(comp => { const clean = { ...comp, id: comp._dndId }; delete clean._dndId; return clean; });
            
            // Legacy Write
            await updateDoc(doc(db, "curriculum_v2", kodeBasis), { items: cleanItems });
            
            // DUAL_WRITE: remove after cutover
            const { certCurriculumService } = await import('../../../services/certCurriculumService');
            const { assessmentCollectionService } = await import('../../../services/assessmentCollectionService');
            const programType = await certCurriculumService.detectProgram(kodeBasis);
            await assessmentCollectionService.saveRoadmap(kodeBasis, cleanItems, programType);

            setHasChanges(false); Swal.fire('Tersimpan!', 'Kurikulum berhasil diperbarui.', 'success');
        } catch (error) { 
            console.error(error);
            Swal.fire('Error', 'Gagal menyimpan perubahan.', 'error'); 
        }
        finally { setSaving(false); }
    };

    const handleDeleteComp = (comp) => {
        Swal.fire({ title: 'Hapus Kompetensi?', text: `Anda yakin ingin menghapus "${comp.nama_kompetensi}"?`, icon: 'warning', showCancelButton: true, confirmButtonColor: '#dc2626', confirmButtonText: 'Ya, Hapus' })
            .then(r => { if (r.isConfirmed) { setCompetencies(p => p.filter(c => c._dndId !== comp._dndId)); setHasChanges(true); } });
    };

    const openModal = (type, data = null) => {
        const d = data ? JSON.parse(JSON.stringify(data)) : { _dndId: `comp_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`, nama_kompetensi: '', topiks: [{ topik: '', sub_topik: '' }] };
        setModal({ isOpen: true, type, data: d });
    };
    const closeModal = () => setModal({ isOpen: false, type: 'add', data: null });

    const handleTopicChange = (index, field, value) => {
        setModal(p => { const t = [...p.data.topiks]; t[index] = { ...t[index], [field]: value }; return { ...p, data: { ...p.data, topiks: t } }; });
    };
    const addTopicField = () => setModal(p => ({ ...p, data: { ...p.data, topiks: [...p.data.topiks, { topik: '', sub_topik: '' }] } }));
    const removeTopicField = (index) => {
        setModal(p => { const t = p.data.topiks.filter((_, i) => i !== index); if (t.length === 0) t.push({ topik: '', sub_topik: '' }); return { ...p, data: { ...p.data, topiks: t } }; });
    };

    const saveModalData = (e) => {
        e.preventDefault();
        if (!modal.data.nama_kompetensi.trim()) return Swal.fire('Oops', 'Nama Kompetensi wajib diisi!', 'warning');
        const c = modal.data.topiks.filter(t => t.topik.trim() || t.sub_topik.trim());
        const f = { ...modal.data, topiks: c };
        setCompetencies(p => modal.type === 'add' ? [...p, f] : p.map(x => x._dndId === f._dndId ? f : x));
        setHasChanges(true); closeModal();
    };

    const activeItem = activeId ? competencies.find(c => c._dndId === activeId) : null;

    if (loading) return <div className="flex justify-center items-center h-40"><Loader2 className="animate-spin text-[#652f8e]" size={32} /></div>;

    return (
        <div className="space-y-8">
            <div className="flex justify-between items-center mb-2">
                <div><h2 className="text-xl font-bold text-[#2e1a47]">Roadmap Assessment</h2><p className="text-sm text-gray-500 mt-1">Atur urutan modul, prepost, dan kuis.</p></div>
                <div className="flex gap-3">
                    <button onClick={() => openModal('add')} className="flex items-center gap-2 px-5 py-2.5 rounded-2xl text-sm font-bold bg-purple-50 text-[#652f8e] hover:bg-purple-100 transition-colors shadow-sm"><Plus size={15} /> Tambah Kompetensi</button>
                    <button onClick={handleSave} disabled={!hasChanges || saving} className={`flex items-center gap-2 px-5 py-2.5 rounded-2xl text-sm font-bold text-white transition-colors shadow-sm ${hasChanges && !saving ? 'bg-[#652f8e] hover:bg-[#502570]' : 'bg-gray-300 cursor-not-allowed'}`}>{saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Simpan</button>
                </div>
            </div>

            {competencies.length === 0 ? (
                <div className="text-center py-16"><div className="w-14 h-14 bg-purple-50 flex items-center justify-center rounded-2xl mx-auto mb-4 text-[#652f8e]"><Layers size={28} /></div><p className="text-sm text-gray-500">Belum ada roadmap assessment.</p></div>
            ) : (
                <div className="space-y-6">
                    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
                        <SortableContext items={competencies.map(c => c._dndId)} strategy={verticalListSortingStrategy}>
                            <div className="w-full">
                                {competencies.map((comp, index) => <SortableCompetency key={comp._dndId} id={comp._dndId} comp={comp} index={index} onEdit={c => openModal('edit', c)} onDelete={handleDeleteComp} />)}
                            </div>
                        </SortableContext>
                        <DragOverlay>{activeItem ? <div className="bg-white border border-[#652f8e] shadow-2xl rounded-2xl p-6 opacity-90"><div className="flex items-center gap-3"><GripVertical size={20} className="text-[#652f8e]" /><h3 className="font-bold text-gray-900 text-[1.125rem]">{activeItem.nama_kompetensi}</h3></div></div> : null}</DragOverlay>
                    </DndContext>
                </div>
            )}

            {modal.isOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
                    <div className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl flex flex-col max-h-[90vh]">
                        <div className="px-6 py-5 border-b border-gray-100 flex justify-between items-center shrink-0">
                            <h3 className="font-bold text-xl text-[#2e1a47] flex items-center gap-2"><Layers size={22} className="text-[#652f8e]" />{modal.type === 'add' ? 'Tambah Kompetensi Baru' : 'Edit Kompetensi'}</h3>
                            <button onClick={closeModal} className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"><X size={20} /></button>
                        </div>
                        <div className="p-6 overflow-y-auto flex-1">
                            <div className="mb-6"><label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Nama Kompetensi *</label><input type="text" required value={modal.data.nama_kompetensi} placeholder="Contoh: Pemrograman Dasar" onChange={(e) => setModal(p => ({ ...p, data: { ...p.data, nama_kompetensi: e.target.value } }))} className="w-full px-4 py-3 border border-gray-200 rounded-2xl text-base font-semibold outline-none focus:border-[#652f8e] focus:ring-1 focus:ring-[#652f8e]" /></div>
                            <div>
                                <div className="flex justify-between items-end mb-3"><label className="block text-xs font-bold text-gray-500 uppercase tracking-wider">Topik & Sub-topik Pembahasan</label><button type="button" onClick={addTopicField} className="text-xs font-bold text-[#652f8e] bg-purple-50 px-3 py-1.5 rounded-lg flex items-center gap-1 hover:bg-purple-100 transition-colors"><Plus size={14} /> Tambah Topik</button></div>
                                <div className="space-y-3">
                                    {modal.data.topiks.map((t, idx) => (
                                        <div key={idx} className="flex gap-3 items-start bg-gray-50/50 p-3 rounded-2xl border border-gray-100 group">
                                            <div className="w-6 h-6 rounded-md bg-white flex items-center justify-center text-xs font-bold text-gray-400 border border-gray-100 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 mt-1">{idx + 1}</div>
                                            <div className="flex-1 space-y-2"><input type="text" placeholder="Topik (Contoh: Pengenalan HTML)" value={t.topik} onChange={(e) => handleTopicChange(idx, 'topik', e.target.value)} className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm outline-none focus:border-[#652f8e] focus:ring-1 focus:ring-[#652f8e]" /><input type="text" placeholder="Sub-topik (Contoh: Tag dasar, atribut)" value={t.sub_topik} onChange={(e) => handleTopicChange(idx, 'sub_topik', e.target.value)} className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm outline-none focus:border-gray-300 focus:ring-1 focus:ring-gray-300 bg-white" /></div>
                                            <button type="button" onClick={() => removeTopicField(idx)} className="mt-1 p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"><Trash2 size={16} /></button>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                        <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-3 bg-gray-50 shrink-0"><button type="button" onClick={closeModal} className="px-5 py-2.5 text-sm font-semibold text-gray-600 hover:bg-gray-200 rounded-2xl transition-colors">Batal</button><button type="button" onClick={saveModalData} className="px-6 py-2.5 text-sm font-bold text-white bg-[#652f8e] hover:bg-[#502570] rounded-2xl transition-colors shadow-sm">{modal.type === 'add' ? 'Tambah' : 'Simpan'}</button></div>
                    </div>
                </div>
            )}
        </div>
    );
}
