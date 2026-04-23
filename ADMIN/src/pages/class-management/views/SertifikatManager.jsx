import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useOutletContext } from 'react-router-dom';
import { certCurriculumService } from '../../../services/certCurriculumService';
import { motion, AnimatePresence } from 'framer-motion';
import {
    Award, Plus, Loader2, RefreshCw, Eye, Edit3,
    Trash2, CheckCircle, AlertTriangle, XCircle, X, Sparkles
} from 'lucide-react';
import Swal from 'sweetalert2';

export default function SertifikatManager() {
    const { kodeBasis } = useParams();
    const navigate = useNavigate();

    const [certData, setCertData] = useState(null);  // full doc
    const [loading, setLoading] = useState(true);
    const [generating, setGenerating] = useState(false);
    const [deleteModalOpen, setDeleteModalOpen] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [versions, setVersions] = useState([]);
    const [activeVersionId, setActiveVersionId] = useState(null);
    const [customTemplateId, setCustomTemplateId] = useState('');
    const [selectedVersions, setSelectedVersions] = useState([]); // Array of versionIds

    const load = useCallback(async () => {
        setLoading(true);
        const data = await certCurriculumService.getCertCurriculum(kodeBasis);
        setCertData(data);
        if (data) {
            setVersions(data.versions || []);
            setActiveVersionId(data.activeVersionId);
            setCustomTemplateId(data.customTemplateId || '');
        }
        setLoading(false);
    }, [kodeBasis]);

    useEffect(() => { load(); }, [load]);

    // Auto-generate menggunakan logika yang sama dengan SertifikatEditor
    const handleAutoGenerate = async () => {
        const result = await Swal.fire({
            title: 'Auto-Generate Draft?',
            text: 'Sistem akan generate draft versi baru dari data assessment/materi kelas ini. Versi aktif tidak akan berubah.',
            icon: 'question',
            showCancelButton: true,
            confirmButtonColor: '#652f8e',
            confirmButtonText: 'Ya, Generate!'
        });
        if (!result.isConfirmed) return;

        setGenerating(true);
        try {
            const [{ curriculumItems, modules }, detectedProgram] = await Promise.all([
                certCurriculumService.getClassStructureData(kodeBasis),
                certCurriculumService.detectProgram(kodeBasis),
            ]);

            let generated = [];
            if (detectedProgram === 'BOOTCAMP' || detectedProgram === 'VIDEO_LEARNING') {
                if (!curriculumItems.length) {
                    Swal.fire('Tidak bisa auto-generate', 'Data Assessment (curriculum_v2) kosong. Gunakan Tambah Sertifikat manual.', 'warning');
                    setGenerating(false);
                    return;
                }
                generated = certCurriculumService.autoGenerateBootcamp(curriculumItems);
            } else if (detectedProgram === 'WPB') {
                generated = certCurriculumService.autoGenerateWPB(modules);
            } else {
                Swal.fire('Program tidak dikenali', 'Gunakan Tambah Sertifikat manual.', 'warning');
                setGenerating(false);
                return;
            }

            const cleaned = generated.map(c => ({
                nama_kompetensi: c.nama_kompetensi || '',
                topiks: (c.topiks || []).map(t => ({ topik: t.topik || '', sub_topik: t.sub_topik || '' })),
                linked_quizzes: (c.linked_quizzes || []).map(q => ({ id_kompetensi: q.id_kompetensi, nama: q.nama, tipe: q.tipe })),
            }));

            await certCurriculumService.saveCertCurriculum(kodeBasis, cleaned);
            await load();
            Swal.fire('Berhasil!', `${cleaned.length} kompetensi berhasil di-generate sebagai draft versi baru.`, 'success');
        } catch (e) {
            console.error(e);
            Swal.fire('Error', 'Gagal auto-generate.', 'error');
        }
        setGenerating(false);
    };

    const handleDeleteVersion = async (versionId, label) => {
        const result = await Swal.fire({
            title: `Hapus versi "${label}"?`,
            text: 'Versi ini akan dihapus permanen. Jika ini satu-satunya versi, seluruh kurikulum akan dihapus.',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#d33',
            confirmButtonText: 'Ya, Hapus!'
        });
        if (!result.isConfirmed) return;

        const res = await certCurriculumService.deleteVersion(kodeBasis, versionId);
        if (res.success) {
            await load();
            setSelectedVersions(prev => prev.filter(id => id !== versionId));
            Swal.fire('Dihapus!', 'Versi berhasil dihapus.', 'success');
        } else {
            Swal.fire('Error', res.error, 'error');
        }
    };

    const handleBulkDelete = async () => {
        if (selectedVersions.length === 0) return;

        const result = await Swal.fire({
            title: `Hapus ${selectedVersions.length} versi?`,
            text: 'Versi-versi terpilih akan dihapus permanen.',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#d33',
            confirmButtonText: 'Ya, Hapus Semua!'
        });
        if (!result.isConfirmed) return;

        setDeleting(true);
        const res = await certCurriculumService.deleteBulkVersions(kodeBasis, selectedVersions);
        setDeleting(false);

        if (res.success) {
            await load();
            setSelectedVersions([]);
            Swal.fire('Dihapus!', `${selectedVersions.length} versi berhasil dihapus.`, 'success');
        } else {
            Swal.fire('Error', res.error, 'error');
        }
    };

    const toggleSelectVersion = (versionId) => {
        setSelectedVersions(prev => 
            prev.includes(versionId) 
                ? prev.filter(id => id !== versionId) 
                : [...prev, versionId]
        );
    };

    const toggleSelectAll = () => {
        if (selectedVersions.length === versions.length) {
            setSelectedVersions([]);
        } else {
            setSelectedVersions(versions.map(v => v.versionId));
        }
    };

    const handleDelete = async () => {
        setDeleting(true);
        await certCurriculumService.deleteCertCurriculum(kodeBasis);
        setDeleting(false);
        setDeleteModalOpen(false);
        setCertData(null);
        Swal.fire('Dihapus!', 'Kurikulum sertifikat berhasil dihapus.', 'success');
    };

    const handleSetActive = async (versionId) => {
        const result = await Swal.fire({
            title: 'Jadikan Aktif?',
            text: 'Sertifikat siswa akan menggunakan versi kurikulum ini.',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#652f8e',
            confirmButtonText: 'Ya, aktifkan!'
        });
        if (!result.isConfirmed) return;

        const res = await certCurriculumService.setActiveVersion(kodeBasis, versionId);
        if (res.success) {
            await load();
            Swal.fire('Berhasil!', 'Versi aktif berhasil diubah.', 'success');
        } else {
            Swal.fire('Error', res.error, 'error');
        }
    };

    const { setHeaderActions } = useOutletContext();

    useEffect(() => {
        setHeaderActions(
            <div className="flex gap-2">
                <button
                    onClick={handleAutoGenerate}
                    disabled={generating}
                    className="flex items-center justify-center w-10 h-10 rounded-xl text-amber-700 border border-amber-400 bg-amber-50 hover:bg-amber-100 transition-colors disabled:opacity-50"
                    title="Auto-Generate Kurikulum"
                >
                    <RefreshCw size={18} className={generating ? 'animate-spin' : ''} />
                </button>
                <button
                    onClick={() => navigate(`/class-management/${kodeBasis}/sertifikat/preview?v=${activeVersionId}`)}
                    className="flex items-center justify-center w-10 h-10 rounded-xl text-blue-700 border border-blue-400 bg-blue-50 hover:bg-blue-100 transition-colors"
                    title="Preview Sertifikat"
                >
                    <Eye size={18} />
                </button>
                <button
                    onClick={() => navigate(`/class-management/${kodeBasis}/sertifikat/edit?empty=1`)}
                    className="flex items-center justify-center w-10 h-10 rounded-xl text-white bg-[#652f8e] hover:bg-[#502570] shadow-sm transition-colors"
                    title="Tambah Kurikulum Manual"
                >
                    <Plus size={20} />
                </button>
            </div>
        );
        return () => setHeaderActions(null);
    }, [generating, activeVersionId, versions]);

    if (loading) return (
        <div className="flex items-center justify-center py-24 text-gray-400 gap-3">
            <Loader2 size={28} className="animate-spin text-[#652f8e]" />
            Memuat data sertifikat...
        </div>
    );

    // ─── Determine versions ───────────────────────────────────────
    const hasData = versions.length > 0 || (certData?.items);
    const activeVersion = versions.find(v => v.versionId === activeVersionId) || versions[0];

    return (
        <div className="space-y-6 pb-20">

            {/* ── Status Card ──────────────────────────────────────── */}
            {!hasData ? (
                <div className="card-group p-16 text-center" style={{borderStyle:'dashed'}}>
                    <Award size={40} className="mx-auto mb-3 text-gray-200" />
                    <h3 className="font-bold text-gray-400 mb-1">Belum ada kurikulum sertifikat</h3>
                    <p className="text-sm text-gray-400 mb-6">Buat kurikulum manual atau auto-generate dari materi kelas ini.</p>
                    <div className="flex justify-center gap-3 flex-wrap">
                        <button
                            onClick={handleAutoGenerate}
                            disabled={generating}
                            className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-amber-700 border-2 border-amber-400 bg-amber-50 hover:bg-amber-100 transition-colors disabled:opacity-50"
                        >
                            {generating ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
                            Auto-Generate
                        </button>
                        <button
                            onClick={() => navigate(`/class-management/${kodeBasis}/sertifikat/edit`)}
                            className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-white bg-[#652f8e] hover:bg-[#502570] transition-colors shadow-sm"
                        >
                            <Plus size={15} /> Buat Manual
                        </button>
                    </div>
                </div>
            ) : (
                <>
                    {/* ── Versi Aktif Summary ───────────────────────── */}
                    <div className="card-group">
                        <div className="p-4 bg-green-50 border-b border-green-100 flex items-center gap-3">
                            <CheckCircle size={18} className="text-emerald-600 shrink-0" />
                            <div className="flex-1 min-w-0">
                                <p className="text-sm font-bold text-emerald-800">Versi Aktif: {activeVersion?.label || 'Default'}</p>
                                <p className="text-xs text-emerald-600">{activeVersion?.items?.length || 0} kompetensi tersimpan · ID: {activeVersion?.versionId || 'v1'}</p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                                <button
                                    onClick={() => navigate(`/class-management/${kodeBasis}/sertifikat/edit?v=${activeVersion?.versionId}`)}
                                    className="p-2 text-emerald-600 hover:bg-emerald-100 rounded-lg transition-colors"
                                    title="Edit Versi Aktif"
                                >
                                    <Edit3 size={18} />
                                </button>
                                <span className="bg-emerald-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 tracking-wider">AKTIF</span>
                            </div>
                        </div>

                        {/* Competency List Preview */}
                        <div className="divide-y divide-gray-50">
                            {(activeVersion?.items || []).slice(0, 5).map((comp, i) => (
                                <div key={i} className="px-5 py-3 flex items-start gap-3">
                                    <div className="w-7 h-7 rounded-lg bg-purple-50 text-[#652f8e] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">{i + 1}</div>
                                    <div className="flex-1 min-w-0">
                                        <p className="font-semibold text-sm text-[#2e1a47] truncate">{comp.nama_kompetensi}</p>
                                        <p className="text-xs text-gray-400">{comp.topiks?.length || 0} topik</p>
                                    </div>
                                </div>
                            ))}
                            {(activeVersion?.items?.length || 0) > 5 && (
                                <div className="px-5 py-3 text-xs text-gray-400 text-center">
                                    +{activeVersion.items.length - 5} kompetensi lainnya
                                </div>
                            )}
                        </div>
                    </div>

            {/* Template Management Section */}
            <div className="card-group p-6">
                <div className="flex items-center justify-between mb-4">
                    <div>
                        <h2 className="text-lg font-semibold text-[#2e1a47] flex items-center gap-2">🖼️ Template Sertifikat</h2>
                        <p className="text-xs text-gray-400 mt-0.5">Atur ID Google Slides khusus untuk kelas ini (Opsional).</p>
                    </div>
                </div>

                <div className="flex items-end gap-3 max-w-2xl">
                    <div className="flex-1 space-y-1.5">
                        <label className="text-[10px] text-gray-400 uppercase font-bold px-1">ID Google Slides</label>
                        <input 
                            type="text"
                            value={customTemplateId || ''}
                            onChange={(e) => setCustomTemplateId(e.target.value)}
                            placeholder="Biarkan kosong untuk menggunakan template default"
                            className="w-full px-4 py-2.5 bg-gray-50 border border-gray-100 rounded-xl text-sm font-mono focus:ring-2 focus:ring-[#652f8e]/20 outline-none"
                        />
                    </div>
                    <button
                        onClick={async () => {
                            const res = await certCurriculumService.saveCustomTemplate(kodeBasis, customTemplateId);
                            if (res.success) {
                                Swal.fire('Tersimpan!', 'Template khusus berhasil disimpan.', 'success');
                            } else {
                                Swal.fire('Error', res.error, 'error');
                            }
                        }}
                        className="px-6 py-2.5 bg-[#652f8e] text-white rounded-xl text-sm font-bold hover:bg-[#4d236d] transition-colors shadow-sm"
                    >
                        Simpan
                    </button>
                </div>
                
                {!customTemplateId && (
                    <div className="mt-3 p-3 bg-purple-50/50 rounded-lg border border-purple-100/50">
                        <p className="text-[11px] text-purple-600 font-medium flex items-center gap-2">
                            ✨ Saat ini menggunakan template default program.
                        </p>
                    </div>
                )}
            </div>

            {/* Riwayat Versi */}
            {versions.length > 1 && (
                <div className="card-group">
                    <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <input 
                                type="checkbox" 
                                checked={versions.length > 0 && selectedVersions.length === versions.length}
                                onChange={toggleSelectAll}
                                className="w-4 h-4 rounded border-gray-300 text-[#652f8e] focus:ring-[#652f8e] cursor-pointer"
                            />
                            <span className="font-bold text-sm text-gray-700">
                                Riwayat Versi ({versions.length})
                                {selectedVersions.length > 0 && (
                                    <span className="ml-2 text-xs font-medium text-gray-400">
                                        · {selectedVersions.length} dipilih
                                    </span>
                                )}
                            </span>
                        </div>
                        {selectedVersions.length > 0 && (
                            <button
                                onClick={handleBulkDelete}
                                disabled={deleting}
                                className="flex items-center gap-2 px-3 py-1.5 bg-red-50 text-red-600 rounded-lg text-xs font-bold hover:bg-red-100 transition-colors"
                            >
                                <Trash2 size={14} /> Hapus Terpilih
                            </button>
                        )}
                    </div>
                    <div className="divide-y divide-gray-50">
                        {versions.map((v) => {
                            const isActive = v.versionId === activeVersionId;
                            const isSelected = selectedVersions.includes(v.versionId);
                            const dateStr = v.createdAt?.toDate ? v.createdAt.toDate().toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-';
                            return (
                                <div key={v.versionId} className={`px-5 py-4 flex items-center justify-between hover:bg-gray-50 transition-colors ${isActive ? 'bg-purple-50/30' : ''} ${isSelected ? 'bg-blue-50/20' : ''}`}>
                                    <div className="flex items-center gap-4">
                                        <input 
                                            type="checkbox" 
                                            checked={isSelected}
                                            onChange={() => toggleSelectVersion(v.versionId)}
                                            className="w-4 h-4 rounded border-gray-300 text-[#652f8e] focus:ring-[#652f8e] cursor-pointer"
                                        />
                                        <div className="flex items-center gap-3">
                                            <div className={`w-2 h-2 rounded-full ${isActive ? 'bg-[#652f8e]' : 'bg-gray-300'}`} />
                                            <div>
                                                <p className="text-sm font-bold text-gray-800">{v.label} {isActive && <span className="ml-2 text-[10px] bg-[#652f8e] text-white px-2 py-0.5 rounded-full uppercase tracking-wider">Aktif</span>}</p>
                                                <p className="text-xs text-gray-400">{v.versionId} · {dateStr}</p>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        <button
                                            onClick={() => navigate(`/class-management/${kodeBasis}/sertifikat/preview?v=${v.versionId}`)}
                                            className="text-xs font-bold px-2.5 py-1.5 rounded-lg border border-gray-200 text-gray-400 hover:bg-gray-50 hover:text-[#652f8e] transition-colors"
                                            title="Preview Versi Ini"
                                        >
                                            <Eye size={13} />
                                        </button>
                                        <button
                                            onClick={() => navigate(`/class-management/${kodeBasis}/sertifikat/edit?v=${v.versionId}`)}
                                            className="text-xs font-bold px-2.5 py-1.5 rounded-lg border border-gray-200 text-gray-400 hover:bg-gray-50 hover:text-[#652f8e] transition-colors"
                                            title="Edit Versi Ini"
                                        >
                                            <Edit3 size={13} />
                                        </button>
                                        {!isActive && (
                                            <button
                                                onClick={() => handleSetActive(v.versionId)}
                                                className="text-xs font-bold px-3 py-1.5 rounded-lg border border-[#652f8e] text-[#652f8e] hover:bg-purple-50 transition-colors"
                                            >
                                                Jadikan Aktif
                                            </button>
                                        )}
                                        <button
                                            onClick={() => handleDeleteVersion(v.versionId, v.label)}
                                            className="text-xs font-bold px-2.5 py-1.5 rounded-lg border border-red-200 text-red-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                                            title={isActive ? 'Hapus versi ini (versi lain akan jadi aktif)' : 'Hapus versi ini'}
                                        >
                                            <Trash2 size={13} />
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}
        </>
    )}

    {/* ── Modal Hapus ───────────────────────────────────── */}
    <AnimatePresence>
        {deleteModalOpen && (
            <motion.div
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
            >
                <motion.div
                    initial={{ scale: 0.95 }} animate={{ scale: 1 }} exit={{ scale: 0.95 }}
                    className="bg-white rounded-2xl w-full max-w-sm shadow-2xl p-6 text-center"
                >
                    <div className="w-16 h-16 rounded-full bg-red-100 flex items-center justify-center mx-auto mb-4">
                        <Trash2 className="w-8 h-8 text-red-600" />
                    </div>
                    <h3 className="font-bold text-xl text-[#2e1a47] mb-2">Hapus Kurikulum?</h3>
                    <p className="text-gray-500 text-sm mb-6 leading-relaxed">
                        Semua versi kurikulum sertifikat untuk kelas <strong>{kodeBasis}</strong> akan dihapus permanen.
                    </p>
                    <div className="flex gap-3">
                        <button
                            onClick={() => setDeleteModalOpen(false)}
                            disabled={deleting}
                            className="flex-1 py-3 bg-gray-100 text-gray-700 font-medium rounded-xl hover:bg-gray-200 transition-colors disabled:opacity-50"
                        >
                            Batal
                        </button>
                        <button
                            onClick={handleDelete}
                            disabled={deleting}
                            className="flex-1 py-3 bg-red-600 text-white font-bold rounded-xl hover:bg-red-700 transition-colors flex items-center justify-center gap-2 disabled:opacity-70"
                        >
                            {deleting ? <><Loader2 size={16} className="animate-spin" /> ...</> : <><Trash2 size={16} /> Ya, Hapus</>}
                        </button>
                    </div>
                </motion.div>
            </motion.div>
        )}
    </AnimatePresence>
</div>
);
}
