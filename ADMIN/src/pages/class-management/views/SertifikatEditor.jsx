import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { certCurriculumService } from '../../../services/certCurriculumService';
import { motion, AnimatePresence } from 'framer-motion';
import {
    Save, Loader2, ChevronUp, ChevronDown, Plus, Trash2, X,
    Link2, Eye, ArrowLeft, Sparkles, CheckCircle, AlertCircle,
    FileText, BookOpen, AlertTriangle, Download, Upload
} from 'lucide-react';

const createEmptyTopic = () => ({ topik: '', sub_topik: '' });
const createEmptyCompetency = (i) => ({
    id: `comp_${Date.now()}_${i}`,
    nama_kompetensi: '',
    topiks: [createEmptyTopic()],
    linked_quizzes: [],
});

const tipeBadge = (tipe) => {
    const t = (tipe || '').toLowerCase();
    if (t.includes('skill') || t.includes('praktek')) return { label: 'Skill', color: 'bg-green-100 text-green-700 border-green-200' };
    if (t.includes('pretest')) return { label: 'Pretest', color: 'bg-gray-100 text-gray-600 border-gray-200' };
    if (t.includes('posttest') || t.includes('postest')) return { label: 'Posttest', color: 'bg-gray-100 text-gray-600 border-gray-200' };
    return { label: 'Knowledge', color: 'bg-purple-100 text-purple-700 border-purple-200' };
};

export default function SertifikatEditor() {
    const { kodeBasis } = useParams();
    const navigate = useNavigate();
    const location = useLocation();
    const isNewMode = new URLSearchParams(location.search).get('empty') === '1';

    const [competencies, setCompetencies] = useState([]);
    const [availableQuizzes, setAvailableQuizzes] = useState([]);
    const [modulesData, setModulesData] = useState([]); // dari materials_v2
    const [program, setProgram] = useState('');
    const [classNames, setClassNames] = useState({});
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [hasChanges, setHasChanges] = useState(false);
    const [linkingIndex, setLinkingIndex] = useState(null);
    const [sessionPicker, setSessionPicker] = useState(null); // ci index
    const [selectedSessions, setSelectedSessions] = useState({}); // { [ci]: Set<moduleName> }

    // Modals
    const [modal, setModal] = useState({ type: null }); // type: success|error|delete|noReading|generate|paste
    const [pasteText, setPasteText] = useState('');
    const [pasteQueue, setPasteQueue] = useState([]); // antrian popup buat WPB
    
    const [editingVersionId, setEditingVersionId] = useState(null); // versi yang sedang diedit (untuk label)

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const versionId = new URLSearchParams(location.search).get('v');
            
            const [versionData, structureData, quizzes, detectedProgram] = await Promise.all([
                versionId 
                    ? certCurriculumService.getVersionDetail(kodeBasis, versionId)
                    : certCurriculumService.getActiveVersion(kodeBasis),
                certCurriculumService.getClassStructureData(kodeBasis),
                certCurriculumService.getAvailableQuizzes(kodeBasis),
                certCurriculumService.detectProgram(kodeBasis),
            ]);

            setModulesData(structureData.modules);
            setAvailableQuizzes(quizzes);
            setProgram(detectedProgram);

            const initialData = versionData || null;

            if (!isNewMode && initialData?.items?.length > 0) {
                setEditingVersionId(initialData.versionId);
                setCompetencies(initialData.items.map((item, i) => ({
                    ...item,
                    id: item.id || `comp_loaded_${i}`,
                    topiks: item.topiks?.length > 0 ? item.topiks : [createEmptyTopic()],
                })));
            }
        } catch (e) {
            console.error(e);
        } finally {
            setLoading(false);
        }
    }, [kodeBasis, location.search, isNewMode]);

    useEffect(() => { load(); }, [load]);

    // ─── COMPETENCY CRUD ───────────────────────────────────────────────
    const addComp = () => { setCompetencies(p => [...p, createEmptyCompetency(p.length)]); setHasChanges(true); };
    const removeComp = (i) => { setCompetencies(p => p.filter((_, idx) => idx !== i)); setHasChanges(true); if (linkingIndex === i) setLinkingIndex(null); };
    const updateComp = (i, field, val) => { setCompetencies(p => { const u = [...p]; u[i] = { ...u[i], [field]: val }; return u; }); setHasChanges(true); };
    const moveComp = (i, dir) => {
        const ni = i + dir; if (ni < 0 || ni >= competencies.length) return;
        setCompetencies(p => { const u = [...p]; [u[i], u[ni]] = [u[ni], u[i]]; return u; }); setHasChanges(true);
    };

    // ─── TOPIC CRUD ────────────────────────────────────────────────────
    const addTopic = (ci) => { setCompetencies(p => { const u = [...p]; u[ci] = { ...u[ci], topiks: [...u[ci].topiks, createEmptyTopic()] }; return u; }); setHasChanges(true); };
    const removeTopic = (ci, ti) => {
        setCompetencies(p => {
            const u = [...p]; const nt = u[ci].topiks.filter((_, i) => i !== ti);
            u[ci] = { ...u[ci], topiks: nt.length > 0 ? nt : [createEmptyTopic()] }; return u;
        }); setHasChanges(true);
    };
    const updateTopic = (ci, ti, field, val) => {
        setCompetencies(p => {
            const u = [...p]; const nt = [...u[ci].topiks]; nt[ti] = { ...nt[ti], [field]: val };
            u[ci] = { ...u[ci], topiks: nt }; return u;
        }); setHasChanges(true);
    };
    const moveTopic = (ci, ti, dir) => {
        const ni = ti + dir;
        setCompetencies(p => {
            const u = [...p];
            const nt = [...u[ci].topiks];
            if (ni < 0 || ni >= nt.length) return u;
            [nt[ti], nt[ni]] = [nt[ni], nt[ti]];
            u[ci] = { ...u[ci], topiks: nt };
            return u;
        }); setHasChanges(true);
    };

    // ─── PARSE PPT TEXT (Smart: Topik + Sub-topik) ──────────────────────
    const parsePPTText = (text) => {
        const lines = text.split(/\n/).map(l => l.trim()).filter(l => l);
        const result = [];
        let lastTopicIdx = -1;

        lines.forEach(line => {
            // Sub-topik: baris dimulai dengan - atau •
            const isSubtopic = /^[-•*]\s+/.test(line);
            if (isSubtopic && lastTopicIdx >= 0) {
                const subText = line.replace(/^[-•*]\s+/, '').trim();
                // Gabungkan ke sub_topik topik terkakhir, dipisah '; '
                const existing = result[lastTopicIdx].sub_topik;
                result[lastTopicIdx] = {
                    ...result[lastTopicIdx],
                    sub_topik: existing ? existing + '; ' + subText : subText,
                };
            } else {
                // Topik: hapus penomoran di depan (1. 1) A. dll)
                const topikText = line.replace(/^[\d]+[.\):]\s+/, '').replace(/^[A-Z][.\):]\s+/, '').trim();
                if (topikText) {
                    result.push({ topik: topikText, sub_topik: '' });
                    lastTopicIdx = result.length - 1;
                }
            }
        });
        return result;
    };

    // ─── QUIZ LINK ─────────────────────────────────────────────────────
    const allLinkedIds = useMemo(() => {
        const s = new Set();
        competencies.forEach(c => (c.linked_quizzes || []).forEach(q => s.add(`${q.id_kompetensi}_${q.tipe}`)));
        return s;
    }, [competencies]);

    const linkQuiz = (ci, quiz) => {
        setCompetencies(p => {
            const u = [...p];
            if ((u[ci].linked_quizzes || []).some(q => q.id_kompetensi === quiz.id_kompetensi && q.tipe === quiz.tipe)) return u;
            u[ci] = { ...u[ci], linked_quizzes: [...(u[ci].linked_quizzes || []), { id_kompetensi: quiz.id_kompetensi, nama: quiz.nama, tipe: quiz.tipe }] };
            return u;
        }); setHasChanges(true);
    };
    const unlinkQuiz = (ci, qi) => {
        setCompetencies(p => { const u = [...p]; u[ci] = { ...u[ci], linked_quizzes: u[ci].linked_quizzes.filter((_, i) => i !== qi) }; return u; });
        setHasChanges(true);
    };

    // ─── SESSION PICKER ────────────────────────────────────────────────
    const handleSessionToggle = (ci, mod) => {
        const currentSet = new Set(selectedSessions[ci] || []);
        const wasSelected = currentSet.has(mod.name);

        setCompetencies(p => {
            const u = [...p];
            const mainPpt = mod.items.find(x => !x.kategori.includes('reading') && !x.kategori.includes('bacaan') && !x.kategori.includes('bahan'));
            const sessionTopicName = mainPpt && mainPpt.judul ? mainPpt.judul : mod.name;

            if (wasSelected) {
                // Hapus topik PPT ini
                const filtered = u[ci].topiks.filter(t => t.topik !== sessionTopicName);
                u[ci] = { ...u[ci], topiks: filtered.length > 0 ? filtered : [createEmptyTopic()] };
            } else {
                // Tambahkan HANYA judul PPT (tanpa bahan bacaan)
                const newTopiks = [{ topik: sessionTopicName, sub_topik: '' }];
                const existing = u[ci].topiks.filter(t => t.topik !== '');
                u[ci] = { ...u[ci], topiks: [...existing, ...newTopiks] };
            }
            return u;
        });

        setSelectedSessions(prev => {
            const updated = { ...prev, [ci]: new Set(prev[ci] || []) };
            if (wasSelected) updated[ci].delete(mod.name);
            else updated[ci].add(mod.name);
            return updated;
        });
        setHasChanges(true);

        // Auto-trigger popup Isi Materi PPT jika baru dipilih (Bootcamp)
        if (!wasSelected) {
            setModal({ type: 'paste', ci });
        }
    };

    // ─── AUTO-GENERATE ─────────────────────────────────────────────────
    const handleAutoGenerate = async () => {
        const { curriculumItems, modules } = await certCurriculumService.getClassStructureData(kodeBasis);

        let generated = [];
        if (program === 'BOOTCAMP' || program === 'VIDEO_LEARNING') {
            if (!curriculumItems.length) {
                setModal({ type: 'generateError', reason: 'Data Assessment (curriculum_v2) kosong. Lengkapi assessment terlebih dahulu, atau gunakan Tambah Manual / Import Excel.' });
                return;
            }
            generated = certCurriculumService.autoGenerateBootcamp(curriculumItems);
        } else if (program === 'WPB') {
            generated = certCurriculumService.autoGenerateWPB(modules);
        } else {
            setModal({ type: 'generateError', reason: 'Program tidak dikenali. Gunakan Tambah Manual.' });
            return;
        }

        const withId = generated.map((c, i) => ({
            ...c,
            id: `comp_gen_${Date.now()}_${i}`,
            topiks: c.topiks?.length > 0 ? c.topiks : [createEmptyTopic()],
        }));

        setCompetencies(withId);
        setSelectedSessions({});
        setHasChanges(true);
        
        // Siapkan antrian popup untuk WPB
        if (program === 'WPB') {
            const queue = withId.map((_, idx) => idx); // daftar index
            setModal({ type: 'generated', count: withId.length, queue });
        } else {
            setModal({ type: 'generated', count: withId.length });
        }
    };

    // ─── SAVE ──────────────────────────────────────────────────────────
    const handleSave = async () => {
        setSaving(true);
        const cleaned = competencies.map(c => ({
            nama_kompetensi: c.nama_kompetensi || '',
            topiks: (c.topiks || []).map(t => ({ topik: t.topik || '', sub_topik: t.sub_topik || '' })),
            linked_quizzes: (c.linked_quizzes || []).map(q => ({ id_kompetensi: q.id_kompetensi, nama: q.nama, tipe: q.tipe })),
        }));
        // UPDATED: versioning-aware cert sync - saves as new version, does not overwrite active
        const result = await certCurriculumService.saveManualVersion(kodeBasis, cleaned, `Manual Edit ${new Date().toLocaleDateString('id-ID')}`);
        setSaving(false);
        setModal({ type: result.success ? 'success' : 'error', message: result.error });
        if (result.success) setHasChanges(false);
    };

    // ─── EXPORT TEMPLATE ───────────────────────────────────────────────
    // ─── IMPORT / EXPORT DIPINDAHKAN KE HALAMAN LISTING ───

    if (loading) {
        return (
            <div className="flex items-center justify-center min-h-[60vh] text-gray-400 gap-2">
                <Loader2 size={24} className="animate-spin text-[#652f8e]" />
                Memuat data kurikulum...
            </div>
        );
    }

    const hasAssessment = availableQuizzes.length > 0;

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                    <button onClick={() => navigate(`/class-management/${kodeBasis}/sertifikat`)} className="p-2 rounded-xl border border-gray-200 text-gray-500 hover:bg-gray-50 transition-all">
                        <ArrowLeft size={18} />
                    </button>
                    <div>
                        <h1 className="text-xl font-bold text-[#2e1a47]">
                            {isNewMode ? '✨ Tambah Sertifikat Baru' : `Editor Kurikulum — ${kodeBasis}`}
                        </h1>
                        <p className="text-xs text-gray-400 mt-0.5">
                            Program: <span className="font-semibold text-[#652f8e]">{program}</span>
                            {' · '}
                            {hasAssessment ? '✓ Assessment tersedia' : 'Tanpa Assessment'}
                            {!isNewMode && editingVersionId && (
                                <span className="ml-2 bg-blue-100 text-blue-700 text-[10px] font-bold px-1.5 py-0.5 rounded-md">
                                    Berdasarkan {editingVersionId}
                                </span>
                            )}
                            <span className="ml-2 bg-purple-100 text-purple-700 text-[10px] font-bold px-1.5 py-0.5 rounded-md">
                                Simpan → Versi Manual Baru
                            </span>
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                    {/* Auto-Generate */}
                    <button
                        onClick={handleAutoGenerate}
                        className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold text-[#652f8e] border-2 border-[#652f8e] hover:bg-purple-50 transition-all"
                    >
                        <Sparkles size={15} /> Auto-Generate
                    </button>
                    {/* Preview */}
                    <button
                        onClick={() => navigate(`/class-management/${kodeBasis}/sertifikat/preview`)}
                        className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold text-gray-600 border border-gray-200 hover:bg-gray-50 transition-all"
                    >
                        <Eye size={15} /> Preview
                    </button>
                    {/* Save */}
                    <button
                        onClick={handleSave}
                        disabled={saving || !hasChanges}
                        className={`flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-bold text-white transition-all shadow-md ${hasChanges ? 'bg-[#652f8e] hover:bg-[#502570]' : 'bg-gray-300 cursor-not-allowed'}`}
                    >
                        {saving ? <><Loader2 size={16} className="animate-spin" /> Menyimpan...</> : <><Save size={16} /> Simpan</>}
                    </button>
                </div>
            </div>

            {/* Competency Cards */}
            {competencies.length === 0 ? (
                <div className="bg-white rounded-2xl border border-gray-100 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] p-12 text-center">
                    <Sparkles size={48} className="mx-auto mb-3 text-gray-200" />
                    <h3 className="text-lg font-bold text-gray-400 mb-2">Belum Ada Kompetensi</h3>
                    <p className="text-sm text-gray-400 mb-5">Gunakan Auto-Generate atau tambah manual.</p>
                    <div className="flex items-center justify-center gap-3">
                        <button onClick={handleAutoGenerate} className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-white bg-[#652f8e] hover:bg-[#502570] transition-all shadow-md">
                            <Sparkles size={16} /> Auto-Generate
                        </button>
                        <button onClick={addComp} className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-[#652f8e] border-2 border-[#652f8e] hover:bg-purple-50 transition-all">
                            <Plus size={16} /> Tambah Manual
                        </button>
                    </div>
                </div>
            ) : (
                <div className="space-y-4">
                    {competencies.map((comp, ci) => (
                        <div key={comp.id || ci} className="bg-white rounded-2xl border border-gray-100 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] overflow-hidden">
                            {/* Card Header */}
                            <div className="px-5 py-3 bg-gray-50 border-b border-gray-100 flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <span className="text-xs font-bold text-white bg-[#652f8e] w-6 h-6 rounded-full flex items-center justify-center shrink-0">{ci + 1}</span>
                                    <span className="text-sm font-bold text-[#2e1a47]">{comp.nama_kompetensi || 'Kompetensi Baru'}</span>
                                </div>
                                <div className="flex items-center gap-1">
                                    <button onClick={() => moveComp(ci, -1)} disabled={ci === 0} className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-200 disabled:opacity-30"><ChevronUp size={16} /></button>
                                    <button onClick={() => moveComp(ci, 1)} disabled={ci === competencies.length - 1} className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-200 disabled:opacity-30"><ChevronDown size={16} /></button>
                                    <button onClick={() => setModal({ type: 'deleteComp', ci })} className="p-1.5 rounded-lg text-red-400 hover:bg-red-50 ml-1"><Trash2 size={16} /></button>
                                </div>
                            </div>

                            <div className="p-5 space-y-4">
                                {/* Nama Kompetensi */}
                                <div>
                                    <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Nama Kompetensi</label>
                                    <input
                                        type="text"
                                        value={comp.nama_kompetensi}
                                        onChange={e => updateComp(ci, 'nama_kompetensi', e.target.value)}
                                        placeholder="Contoh: Web Development Fundamentals"
                                        className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-[#652f8e]/20 focus:border-[#652f8e] outline-none font-medium"
                                    />
                                </div>

                                {/* Session Picker (Bootcamp/VL) */}
                                {(program === 'BOOTCAMP' || program === 'VIDEO_LEARNING') && modulesData.length > 0 && (
                                    <div className="border border-purple-100 rounded-xl overflow-hidden">
                                        <button
                                            onClick={() => setSessionPicker(sessionPicker === ci ? null : ci)}
                                            className="w-full flex items-center justify-between px-4 py-2.5 bg-purple-50 hover:bg-purple-100 transition-colors text-xs font-bold text-[#652f8e]"
                                        >
                                            <span className="flex items-center gap-1.5">
                                                <BookOpen size={13} /> Pilih Sesi untuk Topiks
                                                {(selectedSessions[ci]?.size || 0) > 0 && (
                                                    <span className="bg-[#652f8e] text-white text-[10px] rounded-full px-1.5 py-0.5">
                                                        {selectedSessions[ci].size}
                                                    </span>
                                                )}
                                            </span>
                                            <ChevronDown size={14} className={`transition-transform ${sessionPicker === ci ? 'rotate-180' : ''}`} />
                                        </button>
                                        <AnimatePresence>
                                            {sessionPicker === ci && (
                                                <motion.div
                                                    initial={{ height: 0, opacity: 0 }}
                                                    animate={{ height: 'auto', opacity: 1 }}
                                                    exit={{ height: 0, opacity: 0 }}
                                                    className="overflow-hidden"
                                                >
                                                    <div className="divide-y divide-gray-50 max-h-52 overflow-y-auto">
                                                        {modulesData.map((mod, mi) => {
                                                            const checked = selectedSessions[ci]?.has(mod.name) || false;
                                                            return (
                                                                <label key={mi} className="flex items-start gap-3 px-4 py-2.5 hover:bg-gray-50 cursor-pointer">
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={checked}
                                                                        onChange={() => handleSessionToggle(ci, mod)}
                                                                        className="mt-0.5 accent-[#652f8e]"
                                                                    />
                                                                    <div>
                                                                        <p className="text-xs font-semibold text-gray-700">
                                                                            {(() => {
                                                                                const mainPpt = mod.items.find(x => !x.kategori.includes('reading') && !x.kategori.includes('bacaan') && !x.kategori.includes('bahan'));
                                                                                return mainPpt && mainPpt.rawJudul ? mainPpt.rawJudul : mod.name;
                                                                            })()}
                                                                        </p>
                                                                        <p className="text-[10px] text-gray-400">{mod.items.length} materi (PPT/Bahan Bacaan) • {mod.name}</p>
                                                                    </div>
                                                                </label>
                                                            );
                                                        })}
                                                    </div>
                                                </motion.div>
                                            )}
                                        </AnimatePresence>
                                    </div>
                                )}

                                {/* Topiks */}
                                <div>
                                    <div className="flex items-center justify-between mb-2">
                                        <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Topik ({(comp.topiks || []).length})</label>
                                        <div className="flex items-center gap-3">
                                            <button onClick={() => setModal({ type: 'paste', ci })} className="text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1">
                                                <FileText size={12} /> Isi Materi PPT
                                            </button>
                                            <button onClick={() => addTopic(ci)} className="text-xs font-bold text-[#652f8e] hover:underline flex items-center gap-1">
                                                <Plus size={12} /> Tambah Topik
                                            </button>
                                        </div>
                                    </div>

                                    {comp._noReading && (
                                        <div className="flex items-center gap-2 text-amber-600 text-xs bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-2">
                                            <AlertTriangle size={14} />
                                            Tidak ada topik dan sub topik, silahkan tambahkan manual.
                                        </div>
                                    )}

                                    <div className="space-y-2">
                                        {(comp.topiks || []).map((t, ti) => (
                                            <div key={ti} className="flex items-start gap-2 bg-gray-50 rounded-lg p-3 border border-gray-100 group">
                                                {/* Reorder Buttons */}
                                                <div className="flex flex-col gap-0.5 mt-1 shrink-0">
                                                    <button
                                                        onClick={() => moveTopic(ci, ti, -1)}
                                                        disabled={ti === 0}
                                                        className="p-0.5 rounded text-gray-300 hover:text-[#652f8e] hover:bg-purple-100 disabled:opacity-20 transition-all"
                                                        title="Pindah ke atas"
                                                    >
                                                        <ChevronUp size={13} />
                                                    </button>
                                                    <button
                                                        onClick={() => moveTopic(ci, ti, 1)}
                                                        disabled={ti === (comp.topiks || []).length - 1}
                                                        className="p-0.5 rounded text-gray-300 hover:text-[#652f8e] hover:bg-purple-100 disabled:opacity-20 transition-all"
                                                        title="Pindah ke bawah"
                                                    >
                                                        <ChevronDown size={13} />
                                                    </button>
                                                </div>
                                                <span className="text-[10px] font-bold text-gray-400 mt-2.5 shrink-0 w-5 text-right">{ti + 1}.</span>
                                                <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-2">
                                                    <input
                                                        type="text" value={t.topik}
                                                        onChange={e => updateTopic(ci, ti, 'topik', e.target.value)}
                                                        placeholder="Nama topik..."
                                                        className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-[#652f8e]/20 focus:border-[#652f8e] outline-none"
                                                    />
                                                    <input
                                                        type="text" value={t.sub_topik}
                                                        onChange={e => updateTopic(ci, ti, 'sub_topik', e.target.value)}
                                                        placeholder="Sub-topik (pisah '; ' jika lebih dari satu)"
                                                        className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-[#652f8e]/20 focus:border-[#652f8e] outline-none"
                                                    />
                                                </div>
                                                {(comp.topiks || []).length > 1 && (
                                                    <button onClick={() => removeTopic(ci, ti)} className="p-1.5 text-red-400 hover:text-red-600 mt-1.5 shrink-0">
                                                        <Trash2 size={14} />
                                                    </button>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                {/* Linked Quizzes */}
                                {hasAssessment && (
                                    <div className="border border-gray-100 rounded-xl p-4 bg-gray-50/50">
                                        <div className="flex items-center justify-between mb-3">
                                            <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
                                                <Link2 size={12} /> Kuis Terkait
                                            </label>
                                            <button onClick={() => setLinkingIndex(linkingIndex === ci ? null : ci)} className="text-xs font-bold text-[#652f8e] hover:underline flex items-center gap-1">
                                                <Plus size={12} /> Hubungkan Kuis
                                            </button>
                                        </div>

                                        {(comp.linked_quizzes || []).length > 0 ? (
                                            <div className="flex flex-wrap gap-2 mb-2">
                                                {(comp.linked_quizzes || []).map((q, qi) => {
                                                    const b = tipeBadge(q.tipe);
                                                    return (
                                                        <span key={qi} className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border ${b.color}`}>
                                                            <span className="font-bold">{b.label}:</span> {q.nama}
                                                            <button onClick={() => unlinkQuiz(ci, qi)} className="ml-1 hover:text-red-600"><X size={12} /></button>
                                                        </span>
                                                    );
                                                })}
                                            </div>
                                        ) : (
                                            <p className="text-xs text-gray-400 mb-2">Belum ada kuis terhubung.</p>
                                        )}

                                        {linkingIndex === ci && (
                                            <div className="border border-gray-200 rounded-lg bg-white overflow-hidden mt-2">
                                                <div className="px-3 py-2 bg-gray-50 text-[10px] font-bold text-gray-400 uppercase border-b">Pilih Kuis</div>
                                                <div className="max-h-40 overflow-y-auto">
                                                    {availableQuizzes.map((quiz, qi) => {
                                                        const linked = allLinkedIds.has(`${quiz.id_kompetensi}_${quiz.tipe}`);
                                                        const b = tipeBadge(quiz.tipe);
                                                        return (
                                                            <button key={qi} onClick={() => !linked && linkQuiz(ci, quiz)} disabled={linked}
                                                                className={`w-full text-left px-3 py-2 text-xs border-b border-gray-50 last:border-0 flex items-center justify-between ${linked ? 'opacity-40 cursor-not-allowed bg-gray-50' : 'hover:bg-purple-50 cursor-pointer'}`}
                                                            >
                                                                <div className="flex items-center gap-2">
                                                                    <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${b.color}`}>{b.label}</span>
                                                                    <span className="font-medium">{quiz.nama}</span>
                                                                </div>
                                                                <span className="text-gray-400 font-mono text-[10px]">{quiz.id_kompetensi}</span>
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                    ))}

                    <button onClick={addComp} className="w-full py-3 border-2 border-dashed border-gray-200 rounded-2xl text-sm font-bold text-gray-400 hover:border-[#652f8e] hover:text-[#652f8e] transition-all flex items-center justify-center gap-2">
                        <Plus size={16} /> Tambah Kompetensi
                    </button>
                </div>
            )}

            {/* ── MODALS ── */}
            <AnimatePresence>
                {modal.type && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
                        onClick={() => ['success', 'error', 'generated', 'imported', 'noReading'].includes(modal.type) && setModal({ type: null })}
                    >
                        <motion.div initial={{ scale: 0.95, y: 16 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.95 }}
                            className="bg-white rounded-2xl w-full max-w-sm shadow-2xl p-6 text-center"
                            onClick={e => e.stopPropagation()}
                        >
                            {/* Delete Competency */}
                            {modal.type === 'deleteComp' && (
                                <>
                                    <div className="w-16 h-16 rounded-full bg-red-100 flex items-center justify-center mx-auto mb-4"><Trash2 className="w-8 h-8 text-red-600" /></div>
                                    <h3 className="font-bold text-xl text-[#2e1a47] mb-2">Hapus Kompetensi?</h3>
                                    <p className="text-gray-500 text-sm mb-6">Kompetensi ini beserta semua topiknya akan dihapus.</p>
                                    <div className="flex gap-3">
                                        <button onClick={() => setModal({ type: null })} className="flex-1 py-3 bg-gray-100 text-gray-700 font-medium rounded-xl hover:bg-gray-200">Batal</button>
                                        <button onClick={() => { removeComp(modal.ci); setModal({ type: null }); }} className="flex-1 py-3 bg-red-600 text-white font-bold rounded-xl hover:bg-red-700 flex items-center justify-center gap-2">
                                            <Trash2 size={16} /> Ya, Hapus
                                        </button>
                                    </div>
                                </>
                            )}

                            {/* Success */}
                            {modal.type === 'success' && (
                                <>
                                    <CheckCircle size={56} className="mx-auto mb-4 text-green-500" />
                                    <h3 className="font-bold text-xl text-[#2e1a47] mb-2">Tersimpan!</h3>
                                    <p className="text-gray-500 text-sm mb-4">Kurikulum sertifikat berhasil disimpan.</p>
                                    <button onClick={() => setModal({ type: null })} className="w-full py-3 bg-[#652f8e] text-white font-bold rounded-xl hover:bg-[#502570]">Oke</button>
                                </>
                            )}

                            {/* Error */}
                            {modal.type === 'error' && (
                                <>
                                    <AlertCircle size={56} className="mx-auto mb-4 text-red-500" />
                                    <h3 className="font-bold text-xl text-[#2e1a47] mb-2">Gagal Menyimpan</h3>
                                    <p className="text-gray-500 text-sm mb-4">{modal.message || 'Terjadi kesalahan. Coba lagi.'}</p>
                                    <button onClick={() => setModal({ type: null })} className="w-full py-3 bg-gray-100 text-gray-700 font-medium rounded-xl hover:bg-gray-200">Tutup</button>
                                </>
                            )}

                            {/* Generate Error */}
                            {modal.type === 'generateError' && (
                                <>
                                    <AlertTriangle size={56} className="mx-auto mb-4 text-amber-500" />
                                    <h3 className="font-bold text-xl text-[#2e1a47] mb-2">Auto-Generate Tidak Bisa</h3>
                                    <p className="text-gray-500 text-sm mb-5 leading-relaxed">{modal.reason}</p>
                                    <div className="flex gap-2">
                                        <button onClick={() => { setModal({ type: null }); addComp(); }} className="flex-1 py-2.5 bg-[#652f8e] text-white font-bold rounded-xl text-sm hover:bg-[#502570]">Tambah Manual</button>
                                        <button onClick={() => setModal({ type: null })} className="flex-1 py-2.5 bg-gray-100 text-gray-700 font-medium rounded-xl text-sm hover:bg-gray-200">Batal</button>
                                    </div>
                                </>
                            )}

                            {/* Generated */}
                            {modal.type === 'generated' && (
                                <>
                                    <Sparkles size={56} className="mx-auto mb-4 text-[#652f8e]" />
                                    <h3 className="font-bold text-xl text-[#2e1a47] mb-2">Auto-Generate Selesai!</h3>
                                    <p className="text-gray-500 text-sm mb-4">{modal.count} kompetensi berhasil dibuat. {modal.queue ? 'Tinjau dan lengkapi topik tiap kompetensi.' : 'Pilih sesi untuk mengisi topik.'}</p>
                                    <button onClick={() => {
                                        if (modal.queue && modal.queue.length > 0) {
                                            const nextQueue = [...modal.queue];
                                            const nextCi = nextQueue.shift();
                                            setPasteQueue(nextQueue);
                                            setModal({ type: 'paste', ci: nextCi });
                                        } else {
                                            setModal({ type: null });
                                        }
                                    }} className="w-full py-3 bg-[#652f8e] text-white font-bold rounded-xl hover:bg-[#502570]">Oke, Lanjutkan</button>
                                </>
                            )}

                            {/* No Reading */}
                            {modal.type === 'noReading' && (
                                <>
                                    <AlertTriangle size={56} className="mx-auto mb-4 text-amber-500" />
                                    <h3 className="font-bold text-xl text-[#2e1a47] mb-2">Tidak Ada Materi</h3>
                                    <p className="text-gray-500 text-sm mb-4">Sesi "<strong>{modal.moduleName}</strong>" tidak memiliki PPT atau Bahan Bacaan. Tambahkan topik secara manual.</p>
                                    <button onClick={() => setModal({ type: null })} className="w-full py-3 bg-gray-100 text-gray-700 font-medium rounded-xl hover:bg-gray-200">Oke</button>
                                </>
                            )}

                            {/* Imported */}
                            {modal.type === 'imported' && (
                                <>
                                    <CheckCircle size={56} className="mx-auto mb-4 text-green-500" />
                                    <h3 className="font-bold text-xl text-[#2e1a47] mb-2">Import Berhasil!</h3>
                                    <p className="text-gray-500 text-sm mb-4">{modal.count} kompetensi berhasil diimport. Linked quizzes perlu ditambahkan manual.</p>
                                    <button onClick={() => setModal({ type: null })} className="w-full py-3 bg-[#652f8e] text-white font-bold rounded-xl hover:bg-[#502570]">Oke</button>
                                </>
                            )}

                            {/* Paste Bulk */}
                            {modal.type === 'paste' && (
                                <>
                                    <FileText size={48} className="mx-auto mb-4 text-[#652f8e]" />
                                    <h3 className="font-bold text-xl text-[#2e1a47] mb-2">Isi Materi PPT</h3>
                                    <div className="bg-purple-50 border border-purple-200 rounded-xl px-3 py-2.5 mb-4 text-left">
                                        <p className="text-xs font-bold text-[#652f8e] mb-1">Format yang didukung:</p>
                                        <p className="text-xs text-gray-600 leading-relaxed">
                                            <span className="font-mono bg-white px-1 rounded">1. Judul Topik</span> → jadi <b>Topik</b><br/>
                                            <span className="font-mono bg-white px-1 rounded">- Sub topik</span> → jadi <b>Sub-topik</b> dari topik di atasnya
                                        </p>
                                    </div>
                                    <textarea
                                        autoFocus
                                        value={pasteText}
                                        onChange={e => setPasteText(e.target.value)}
                                        placeholder={`Contoh:\n1. Pengenalan Meta Ads\n- Definisi Meta Ads\n- Cara kerja iklan\n2. Strategi Targeting`}
                                        className="w-full h-40 px-3 py-2 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-[#652f8e]/20 focus:border-[#652f8e] outline-none mb-5 resize-none font-mono"
                                    ></textarea>
                                    <div className="flex gap-3">
                                        <button onClick={() => { 
                                            setPasteText('');
                                            if (pasteQueue.length > 0) {
                                                const nextQueue = [...pasteQueue];
                                                const nextCi = nextQueue.shift();
                                                setPasteQueue(nextQueue);
                                                setModal({ type: 'paste', ci: nextCi });
                                            } else {
                                                setModal({ type: null });
                                            }
                                        }} className="flex-1 py-3 bg-gray-100 text-gray-700 font-medium rounded-xl hover:bg-gray-200">
                                            Batal
                                        </button>
                                        <button onClick={() => {
                                            const newTopiks = parsePPTText(pasteText);
                                            if (newTopiks.length > 0) {
                                                setCompetencies(prev => {
                                                    const u = [...prev];
                                                    const existing = u[modal.ci].topiks.filter(t => t.topik.trim() !== '');
                                                    // Sisipkan topik awal/PPT sebelum bahan bacaan
                                                    u[modal.ci] = { ...u[modal.ci], topiks: [...newTopiks, ...existing] };
                                                    return u;
                                                });
                                                setHasChanges(true);
                                            }
                                            setPasteText('');
                                            if (pasteQueue.length > 0) {
                                                const nextQueue = [...pasteQueue];
                                                const nextCi = nextQueue.shift();
                                                setPasteQueue(nextQueue);
                                                setModal({ type: 'paste', ci: nextCi });
                                            } else {
                                                setModal({ type: null });
                                            }
                                        }} className="flex-1 py-3 bg-[#652f8e] text-white font-bold rounded-xl hover:bg-[#502570]">
                                            Ekstrak Topik
                                        </button>
                                    </div>
                                </>
                            )}
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
