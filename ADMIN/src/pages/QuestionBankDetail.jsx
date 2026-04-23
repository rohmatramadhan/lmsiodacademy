import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { doc, getDoc, updateDoc, collection, getDocs } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { ArrowLeft, HelpCircle, Loader2, Trash2, Pencil, ChevronDown, ChevronUp, Save, X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

export default function QuestionBankDetail() {
    const { docId } = useParams();
    const navigate = useNavigate();

    // Derive kodeBasis from docId (e.g. "BLG_PREPOST" → "BLG", "BFS_MODUL_Kompetensi_1" → "BFS")
    const kodeBasis = docId.split('_')[0];
    
    const [qDoc, setQDoc] = useState(null);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState('');
    const [roadmapInfo, setRoadmapInfo] = useState({ id_kompetensi: '', nama_kompetensi: '' });
    
    // Title Edit Modal State
    const [titleModal, setTitleModal] = useState({
        isOpen: false,
        id_kompetensi: '',
        nama_kompetensi: '',
        isSaving: false
    });
    
    // Edit Modal State
    const [editModal, setEditModal] = useState({
        isOpen: false,
        fieldTarget: '',
        itemIndex: -1,
        questionData: null
    });

    // Delete Modal State
    const [deleteModal, setDeleteModal] = useState({
        isOpen: false,
        title: '',
        message: '',
        onConfirm: null,
        isProcessing: false
    });

    useEffect(() => {
        const fetchDoc = async () => {
            try {
                // Try new sub-collection first: assessment/{kodeBasis}/quizzes/{docId}
                const newRef = doc(db, 'assessment', kodeBasis, 'quizzes', docId);
                const newSnap = await getDoc(newRef);

                if (newSnap.exists()) {
                    const data = { id: newSnap.id, _source: 'new', ...newSnap.data() };
                    setQDoc(data);
                    if ('soal_list' in data) setActiveTab('soal_list');
                    else if ('knowledge' in data) setActiveTab('knowledge');
                    else if ('skill' in data) setActiveTab('skill');
                } else {
                    // Fallback: old collection
                    console.warn(`[QuestionBankDetail] Not in new collection, falling back to questions_v2 for ${docId}`);
                    const oldRef = doc(db, 'questions_v2', docId);
                    const oldSnap = await getDoc(oldRef);
                    if (oldSnap.exists()) {
                        const data = { id: oldSnap.id, _source: 'legacy', ...oldSnap.data() };
                        setQDoc(data);
                        if ('soal_list' in data) setActiveTab('soal_list');
                        else if ('knowledge' in data) setActiveTab('knowledge');
                        else if ('skill' in data) setActiveTab('skill');
                    } else {
                        setQDoc(null);
                    }
                }

                // Fetch Roadmap title
                const assessmentRef = doc(db, 'assessment', kodeBasis);
                const assessmentSnap = await getDoc(assessmentRef);
                if (assessmentSnap.exists()) {
                    const roadmap = assessmentSnap.data().roadmap || [];
                    const match = roadmap.find(r => r.quizRef === docId);
                    if (match) {
                        setRoadmapInfo({ id_kompetensi: match.id_kompetensi || '', nama_kompetensi: match.nama_kompetensi || '' });
                    }
                }
            } catch (err) {
                console.error('Failed to fetch question bank:', err);
            } finally {
                setLoading(false);
            }
        };
        fetchDoc();
    }, [docId, kodeBasis]);

    const confirmDelete = (title, message, deleteAction) => {
        setDeleteModal({
            isOpen: true,
            title,
            message,
            onConfirm: deleteAction,
            isProcessing: false
        });
    };

    const handleDeleteSingleQuestion = (fieldTarget, itemIndex) => {
        confirmDelete(
            `Hapus pertanyaan ini?`,
            `Pertanyaan akan dihapus secara permanen.`,
            async () => {
                setDeleteModal(prev => ({ ...prev, isProcessing: true }));
                try {
                    const updatedArray = [...(qDoc[fieldTarget] || [])];
                    updatedArray.splice(itemIndex, 1);

                    // Write to new sub-collection
                    const newRef = doc(db, 'assessment', kodeBasis, 'quizzes', docId);
                    await updateDoc(newRef, { [fieldTarget]: updatedArray });

                    setQDoc(prev => ({ ...prev, [fieldTarget]: updatedArray }));
                    setDeleteModal(prev => ({ ...prev, isOpen: false }));
                } catch(err) {
                    console.error(err);
                    alert('❌ Gagal menghapus: ' + err.message);
                    setDeleteModal(prev => ({ ...prev, isProcessing: false }));
                }
            }
        );
    };

    const handleSaveEdit = async (e) => {
        e.preventDefault();
        const { fieldTarget, itemIndex, questionData } = editModal;
        
        try {
            const updatedArray = [...(qDoc[fieldTarget] || [])];
            
            if (itemIndex === -1) {
                // ADD NEW
                updatedArray.push(questionData);
            } else {
                // EDIT EXISTING
                updatedArray[itemIndex] = questionData;
            }

            // Write to new sub-collection
            const newRef = doc(db, 'assessment', kodeBasis, 'quizzes', docId);
            await updateDoc(newRef, { [fieldTarget]: updatedArray });

            setQDoc(prev => ({ ...prev, [fieldTarget]: updatedArray }));
            setEditModal(prev => ({ ...prev, isOpen: false }));
        } catch(err) {
            console.error(err);
            alert('❌ Gagal menyimpan: ' + err.message);
        }
    };

    const handleAddQuestion = (fieldTarget) => {
        const emptyQuestion = {
            Pertanyaan: '',
            Opsi_A: '',
            Opsi_B: '',
            Opsi_C: '',
            Opsi_D: '',
            Kunci: 'A',
            Feedback_Benar: '',
            Feedback_Salah: '',
            Bobot: 1
        };
        setEditModal({
            isOpen: true,
            fieldTarget,
            itemIndex: -1,
            questionData: emptyQuestion
        });
    };

    const handleSaveTitle = async (e) => {
        e.preventDefault();
        setTitleModal(p => ({ ...p, isSaving: true }));
        try {
            const assessmentRef = doc(db, 'assessment', kodeBasis);
            const assessmentSnap = await getDoc(assessmentRef);
            if (assessmentSnap.exists()) {
                const roadmap = assessmentSnap.data().roadmap || [];
                let updated = false;
                const newRoadmap = roadmap.map(r => {
                    if (r.quizRef === docId) {
                        updated = true;
                        return { ...r, id_kompetensi: titleModal.id_kompetensi, nama_kompetensi: titleModal.nama_kompetensi };
                    }
                    return r;
                });
                
                if (updated) {
                    await updateDoc(assessmentRef, { roadmap: newRoadmap });
                    setRoadmapInfo({ id_kompetensi: titleModal.id_kompetensi, nama_kompetensi: titleModal.nama_kompetensi });
                }
            }
            setTitleModal(p => ({ ...p, isOpen: false }));
        } catch (err) {
            console.error(err);
            alert('Gagal menyimpan judul: ' + err.message);
        } finally {
            setTitleModal(p => ({ ...p, isSaving: false }));
        }
    };

    if (loading) {
        return (
            <div className="flex h-[50vh] items-center justify-center text-gray-400 gap-2">
                <Loader2 size={24} className="animate-spin text-[#FFC107]" /> Memuat Bank Soal...
            </div>
        );
    }

    if (!qDoc) {
        return (
            <div className="text-center py-20">
                <h2 className="text-2xl font-bold text-gray-400">Dokumen tidak ditemukan</h2>
                <button onClick={() => navigate(-1)} className="mt-4 text-[#652f8e] hover:underline font-semibold">Kembali</button>
            </div>
        );
    }

    const availableTabs = [];
    if ('soal_list' in qDoc) availableTabs.push({ id: 'soal_list', label: `Pre/Post (${qDoc.soal_list?.length || 0})` });
    if ('knowledge' in qDoc) availableTabs.push({ id: 'knowledge', label: `Knowledge (${qDoc.knowledge?.length || 0})` });
    if ('skill' in qDoc) availableTabs.push({ id: 'skill', label: `Skill (${qDoc.skill?.length || 0})` });

    // Fallback if none exist (legacy or created before fix)
    if (availableTabs.length === 0) {
        if (qDoc.tipe?.toLowerCase() === 'knowledge') {
            availableTabs.push({ id: 'knowledge', label: `Knowledge (${qDoc.knowledge?.length || 0})` });
        } else if (qDoc.tipe?.toLowerCase() === 'skill') {
            availableTabs.push({ id: 'skill', label: `Skill (${qDoc.skill?.length || 0})` });
        } else {
            availableTabs.push({ id: 'soal_list', label: `Soal (${qDoc.soal_list?.length || 0})` });
        }
        if (!activeTab && availableTabs.length > 0) setActiveTab(availableTabs[0].id);
    }

    const renderList = (fieldTarget) => {
        const list = qDoc[fieldTarget] || [];
        if (list.length === 0) return (
            <div className="text-center py-16 bg-white rounded-2xl border border-dashed border-gray-200 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] flex flex-col items-center">
                <div className="w-16 h-16 bg-purple-50 flex items-center justify-center rounded-2xl mb-4 text-[#652f8e]"><HelpCircle size={32} /></div>
                <h3 className="font-bold text-[#2e1a47] text-lg mb-1">Belum ada Soal</h3>
                <p className="text-gray-500 text-sm mb-6">Tambahkan pertanyaan baru ke dalam kategori ini.</p>
                <button 
                    onClick={() => handleAddQuestion(fieldTarget)}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-2xl text-sm font-bold text-[#652f8e] bg-[#f5f3ff] hover:bg-[#652f8e] hover:text-white transition-colors"
                >
                    + Tambah Soal Pertama
                </button>
            </div>
        );

        return (
            <div className="space-y-6">
                {list.map((q, qIndex) => (
                    <div key={qIndex} className="bg-white rounded-2xl p-6 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 group transition-all hover:shadow-[0px_16px_48px_rgba(0,0,0,0.08)]">
                        <div className="flex justify-between items-start gap-4 mb-6">
                            <div className="flex items-start gap-4 flex-1">
                                <div className="w-8 h-8 rounded-lg bg-[#f5f3ff] text-[#652f8e] flex items-center justify-center shrink-0 font-bold text-sm">
                                    {qIndex + 1}
                                </div>
                                <div className="font-bold text-[1.125rem] text-gray-900 leading-snug mt-0.5">{q.Pertanyaan}</div>
                            </div>
                            <div className="flex gap-2 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                                <button 
                                    onClick={() => setEditModal({ isOpen: true, fieldTarget, itemIndex: qIndex, questionData: JSON.parse(JSON.stringify(q)) })}
                                    className="text-gray-400 hover:text-[#ffc107] p-2 hover:bg-amber-50 rounded-lg transition-colors"
                                    title="Edit Pertanyaan"
                                >
                                    <Pencil size={18} />
                                </button>
                                <button 
                                    onClick={() => handleDeleteSingleQuestion(fieldTarget, qIndex)}
                                    className="text-gray-400 hover:text-red-500 p-2 hover:bg-red-50 rounded-lg transition-colors"
                                    title="Hapus Pertanyaan"
                                >
                                    <Trash2 size={18} />
                                </button>
                            </div>
                        </div>
                        
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-6 pl-12">
                            {['A', 'B', 'C', 'D'].map(opt => {
                                const isCorrect = q.Kunci === opt;
                                const text = q[`Opsi_${opt}`];
                                if (!text) return null;
                                return (
                                    <div key={opt} className={`p-4 rounded-2xl text-[0.875rem] border transition-colors ${isCorrect ? 'bg-emerald-50/50 border-emerald-200 text-emerald-800 font-semibold' : 'bg-gray-50 border-gray-100 text-gray-600 hover:bg-gray-100'}`}>
                                        <span className={`inline-block w-6 h-6 rounded-md text-center leading-6 mr-2 text-[0.75rem] font-bold ${isCorrect ? 'bg-emerald-100 text-emerald-700' : 'bg-white text-gray-400 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 border border-gray-100'}`}>{opt}</span>
                                        {text}
                                    </div>
                                );
                            })}
                        </div>
                        
                        <div className="pl-12">
                            <div className="bg-gray-50 p-4 rounded-2xl border border-gray-100 text-[0.875rem] space-y-3">
                                <div className="flex gap-3">
                                    <span className="font-bold text-emerald-600 shrink-0 flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> Benar:</span> 
                                    <span className="text-gray-600 leading-relaxed">{q.Feedback_Benar || <span className="italic text-gray-400">Tidak ada feedback</span>}</span>
                                </div>
                                <div className="w-full h-px bg-gray-200/60"></div>
                                <div className="flex gap-3">
                                    <span className="font-bold text-red-500 shrink-0 flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-red-500"></span> Salah:</span> 
                                    <span className="text-gray-600 leading-relaxed">{q.Feedback_Salah || <span className="italic text-gray-400">Tidak ada feedback</span>}</span>
                                </div>
                            </div>
                        </div>
                    </div>
                ))}
            </div>
        );
    };

    return (
        <div className="max-w-5xl mx-auto space-y-8 pb-20">
            {/* Header */}
            <div className="flex items-center gap-4 mb-2">
                <button 
                    onClick={() => navigate(`/class-management/${kodeBasis}/kuis`)} 
                    className="w-10 h-10 flex items-center justify-center rounded-2xl bg-gray-50 text-gray-500 hover:bg-[#652f8e] hover:text-white transition-colors"
                >
                    <ArrowLeft size={18} />
                </button>
                <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-3">
                        <h1 className="text-2xl font-bold text-[#2e1a47] truncate">
                            {roadmapInfo.nama_kompetensi ? `${roadmapInfo.id_kompetensi}: ${roadmapInfo.nama_kompetensi}` : qDoc.id}
                        </h1>
                        <button 
                            onClick={() => setTitleModal({ isOpen: true, id_kompetensi: roadmapInfo.id_kompetensi, nama_kompetensi: roadmapInfo.nama_kompetensi, isSaving: false })}
                            className="p-1.5 text-gray-400 hover:text-[#652f8e] hover:bg-purple-50 rounded-lg transition-colors"
                            title="Edit Judul Kuis / Kompetensi"
                        >
                            <Pencil size={18} />
                        </button>
                    </div>
                    <div className="flex items-center gap-3 text-sm text-gray-500 mt-1 font-medium">
                        <span className="bg-[#f5f3ff] text-[#652f8e] px-2.5 py-0.5 rounded-md uppercase tracking-wider text-xs font-bold">{qDoc.type || qDoc.tipe || 'KUIS'}</span>
                        <span>•</span>
                        <span>Update: {qDoc.last_updated ? new Date(qDoc.last_updated.seconds ? qDoc.last_updated.toDate() : qDoc.last_updated).toLocaleDateString('id-ID', {day: 'numeric', month: 'long', year: 'numeric'}) : '-'}</span>
                    </div>
                </div>
            </div>

            {/* Content Area */}
            {availableTabs.length > 0 ? (
                <>
                    {/* Tabs Minimalist & Tombol Tambah Soal */}
                    <div className="flex justify-between items-center mb-6 border-b border-gray-200 px-2">
                        <div className="flex gap-8 overflow-x-auto">
                            {availableTabs.map(tab => (
                                <button
                                    key={tab.id}
                                    onClick={() => setActiveTab(tab.id)}
                                    className={`pb-4 text-[0.9rem] font-bold tracking-wide uppercase transition-colors whitespace-nowrap relative ${
                                        activeTab === tab.id 
                                        ? 'text-[#652f8e]' 
                                        : 'text-gray-400 hover:text-gray-600'
                                    }`}
                                >
                                    {tab.label}
                                    {activeTab === tab.id && (
                                        <motion.div layoutId="activeTabQuestionBank" className="absolute bottom-0 left-0 right-0 h-[3px] bg-[#652f8e] rounded-t-full" />
                                    )}
                                </button>
                            ))}
                        </div>
                        <button 
                            onClick={() => handleAddQuestion(activeTab)}
                            className="hidden md:flex items-center gap-2 px-4 py-2 mb-3 rounded-2xl text-sm font-bold text-white bg-[#652f8e] hover:bg-[#502570] transition-colors shadow-sm"
                        >
                            + Tambah Soal
                        </button>
                    </div>

                    {/* Question List */}
                    <AnimatePresence mode="wait">
                        <motion.div
                            key={activeTab}
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -10 }}
                            transition={{ duration: 0.2 }}
                            className="relative"
                        >
                            {renderList(activeTab)}
                            
                            {/* Tombol tambah soal tambahan di bawah jika list tidak kosong */}
                            {qDoc[activeTab]?.length > 0 && (
                                <div className="mt-6 flex justify-center">
                                    <button 
                                        onClick={() => handleAddQuestion(activeTab)}
                                        className="flex items-center gap-2 px-6 py-3 rounded-2xl text-sm font-bold text-[#652f8e] bg-[#f5f3ff] hover:bg-[#652f8e] hover:text-white transition-all border border-[#e6dceb]"
                                    >
                                        + Tambah Soal Lagi
                                    </button>
                                </div>
                            )}
                        </motion.div>
                    </AnimatePresence>
                </>
            ) : (
                <div className="bg-white rounded-2xl p-16 text-center shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 flex flex-col items-center">
                    <div className="w-16 h-16 bg-purple-50 flex items-center justify-center rounded-2xl mb-4 text-[#652f8e]"><HelpCircle size={32} /></div>
                    <h3 className="font-bold text-[#2e1a47] text-lg mb-1">Belum ada Soal</h3>
                    <p className="text-gray-500 text-sm">Tambahkan soal baru atau import melalui fitur import kuis.</p>
                </div>
            )}

            {/* Edit Question Modal */}
            <AnimatePresence>
                {editModal.isOpen && (
                    <motion.div
                        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
                    >
                        <motion.div
                            initial={{ scale: 0.95, y: 20 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.95, y: 20 }}
                            className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
                        >
                            <div className="flex justify-between items-center p-4 md:p-6 border-b border-gray-100">
                                <h3 className="font-bold text-lg text-[#2e1a47]">Edit Pertanyaan</h3>
                                <button onClick={() => setEditModal({ isOpen: false })} className="text-gray-400 hover:text-gray-600 bg-gray-100 hover:bg-gray-200 p-2 rounded-full transition-colors"><X size={18} /></button>
                            </div>
                            
                            <div className="flex-1 overflow-y-auto p-4 md:p-6 bg-gray-50">
                                <form id="edit-q-form" onSubmit={handleSaveEdit} className="space-y-4">
                                    <div>
                                        <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1">Pertanyaan</label>
                                        <textarea 
                                            required
                                            value={editModal.questionData.Pertanyaan || ''}
                                            onChange={(e) => setEditModal(p => ({...p, questionData: {...p.questionData, Pertanyaan: e.target.value}}))}
                                            className="w-full border border-gray-300 rounded-2xl p-3 text-sm focus:ring-2 focus:ring-[#652f8e] outline-none"
                                            rows="3"
                                        />
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        {['A', 'B', 'C', 'D'].map(opt => (
                                            <div key={opt}>
                                                <label className="block text-xs font-bold text-gray-600 mb-1">Opsi {opt}</label>
                                                <input 
                                                    type="text" required
                                                    value={editModal.questionData[`Opsi_${opt}`] || ''}
                                                    onChange={(e) => setEditModal(p => ({...p, questionData: {...p.questionData, [`Opsi_${opt}`]: e.target.value}}))}
                                                    className="w-full border border-gray-300 rounded-lg p-2 text-sm focus:ring-2 focus:ring-[#652f8e] outline-none"
                                                />
                                            </div>
                                        ))}
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1">Kunci Jawaban</label>
                                        <select 
                                            value={editModal.questionData.Kunci || 'A'}
                                            onChange={(e) => setEditModal(p => ({...p, questionData: {...p.questionData, Kunci: e.target.value}}))}
                                            className="w-full border border-gray-300 rounded-lg p-2 text-sm focus:ring-2 focus:ring-[#652f8e] outline-none"
                                        >
                                            <option value="A">A</option><option value="B">B</option><option value="C">C</option><option value="D">D</option>
                                        </select>
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <div>
                                            <label className="block text-xs font-bold text-gray-600 mb-1">Feedback Benar</label>
                                            <textarea 
                                                value={editModal.questionData.Feedback_Benar || ''}
                                                onChange={(e) => setEditModal(p => ({...p, questionData: {...p.questionData, Feedback_Benar: e.target.value}}))}
                                                className="w-full border border-gray-300 rounded-lg p-2 text-sm outline-none" rows="2"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-bold text-gray-600 mb-1">Feedback Salah</label>
                                            <textarea 
                                                value={editModal.questionData.Feedback_Salah || ''}
                                                onChange={(e) => setEditModal(p => ({...p, questionData: {...p.questionData, Feedback_Salah: e.target.value}}))}
                                                className="w-full border border-gray-300 rounded-lg p-2 text-sm outline-none" rows="2"
                                            />
                                        </div>
                                    </div>
                                </form>
                            </div>
                            
                            <div className="p-4 md:p-6 border-t border-gray-100 bg-white flex justify-end gap-3">
                                <button type="button" onClick={() => setEditModal({ isOpen: false })} className="px-5 py-2 text-gray-600 font-semibold hover:bg-gray-100 rounded-2xl transition-colors">Batal</button>
                                <button type="submit" form="edit-q-form" className="px-5 py-2 bg-[#652f8e] hover:bg-[#502570] text-white font-bold rounded-2xl flex items-center gap-2 transition-colors">
                                    <Save size={16} /> Simpan
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Delete Confirmation Modal */}
            <AnimatePresence>
                {deleteModal.isOpen && (
                    <motion.div
                        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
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
                                    onClick={() => setDeleteModal(p => ({...p, isOpen: false}))}
                                    disabled={deleteModal.isProcessing}
                                    className="flex-1 py-3 px-4 bg-gray-100 text-gray-700 font-medium rounded-2xl hover:bg-gray-200 transition-colors disabled:opacity-50"
                                >
                                    Batal
                                </button>
                                <button
                                    onClick={deleteModal.onConfirm}
                                    disabled={deleteModal.isProcessing}
                                    className="flex-1 py-3 px-4 bg-red-600 text-white font-bold rounded-2xl hover:bg-red-700 transition-colors disabled:opacity-70 flex items-center justify-center gap-2"
                                >
                                    {deleteModal.isProcessing ? <Loader2 size={18} className="animate-spin" /> : <Trash2 size={18} />}
                                    Ya, Hapus
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Edit Title Modal */}
            <AnimatePresence>
                {titleModal.isOpen && (
                    <motion.div
                        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
                    >
                        <motion.div
                            initial={{ scale: 0.95, y: 20 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.95, y: 20 }}
                            className="bg-white rounded-2xl w-full max-w-md flex flex-col shadow-2xl overflow-hidden"
                        >
                            <div className="flex justify-between items-center p-4 md:p-6 border-b border-gray-100">
                                <h3 className="font-bold text-lg text-[#2e1a47]">Edit Nama Kuis / Kompetensi</h3>
                                <button onClick={() => setTitleModal(p => ({ ...p, isOpen: false }))} className="text-gray-400 hover:text-gray-600 bg-gray-100 hover:bg-gray-200 p-2 rounded-full transition-colors"><X size={18} /></button>
                            </div>
                            
                            <form onSubmit={handleSaveTitle} className="p-4 md:p-6 space-y-4">
                                <div>
                                    <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-2">ID Kompetensi</label>
                                    <input 
                                        type="text" 
                                        value={titleModal.id_kompetensi} 
                                        onChange={e => setTitleModal(p => ({ ...p, id_kompetensi: e.target.value }))}
                                        placeholder="Contoh: Kompetensi 1"
                                        className="w-full border border-gray-300 rounded-2xl px-4 py-3 text-sm outline-none focus:border-[#652f8e] focus:ring-1 focus:ring-[#652f8e] bg-white text-gray-900"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-2">Nama Kompetensi</label>
                                    <input 
                                        type="text" 
                                        value={titleModal.nama_kompetensi} 
                                        onChange={e => setTitleModal(p => ({ ...p, nama_kompetensi: e.target.value }))}
                                        placeholder="Contoh: Dasar Dasar Food Safety"
                                        className="w-full border border-gray-300 rounded-2xl px-4 py-3 text-sm outline-none focus:border-[#652f8e] focus:ring-1 focus:ring-[#652f8e] bg-white text-gray-900"
                                    />
                                    <p className="text-[11px] text-gray-400 mt-2 leading-relaxed">
                                        Perubahan ini akan otomatis diupdate ke <b>Assessment Roadmap</b> agar sinkron dengan yang dilihat siswa di Student Center.
                                    </p>
                                </div>

                                <div className="pt-4 border-t border-gray-100 flex justify-end gap-3 mt-6">
                                    <button 
                                        type="button" 
                                        onClick={() => setTitleModal(p => ({ ...p, isOpen: false }))} 
                                        className="px-5 py-2.5 rounded-2xl font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 transition-colors text-sm"
                                    >
                                        Batal
                                    </button>
                                    <button 
                                        type="submit" 
                                        disabled={titleModal.isSaving}
                                        className="px-5 py-2.5 rounded-2xl font-bold text-white bg-[#652f8e] hover:bg-[#502570] transition-colors text-sm flex items-center gap-2 shadow-sm"
                                    >
                                        {titleModal.isSaving ? <><Loader2 size={16} className="animate-spin" /> Menyimpan</> : <><Save size={16} /> Simpan Perubahan</>}
                                    </button>
                                </div>
                            </form>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
