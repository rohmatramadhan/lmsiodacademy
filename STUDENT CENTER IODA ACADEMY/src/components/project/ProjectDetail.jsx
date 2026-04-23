import React, { useState, useEffect, useRef } from 'react';
import { projectService } from '../../services/projectService';
import { subscribeToProjectSchedule } from '../../services/projectScheduleService';
import { ArrowLeft, Download, Link, Upload, Send, AlertTriangle, CheckCircle, ExternalLink, RefreshCw, Calendar, Target } from 'lucide-react';
import { formatDateIndonesian, calculateServiceDeadline, formatFirestoreTimestamp } from '../../utils/helpers';

export default function ProjectDetail({ projectId, onBack, user }) {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);

    // FORM STATE
    const [activeTab, setActiveTab] = useState('link'); // 'link' | 'file'
    const [linkUrl, setLinkUrl] = useState('');
    const [selectedFile, setSelectedFile] = useState(null);

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState('');
    const [submitSuccess, setSubmitSuccess] = useState(false);
    const errorRef = useRef(null);

    // DYNAMIC QUOTA STATE
    const [usedQuota, setUsedQuota] = useState(0);

    // SCHEDULE OVERRIDE STATE
    const [scheduleOverride, setScheduleOverride] = useState(false);

    // Load Quota on Mount & when user changes
    useEffect(() => {
        if (user) {
            projectService.getUsedQuota(user).then(count => setUsedQuota(count));
        }
    }, [user]);

    // Refresh Quota after successful submission
    useEffect(() => {
        if (submitSuccess && user) {
            projectService.getUsedQuota(user).then(count => setUsedQuota(count));
        }
    }, [submitSuccess, user]);

    // Auto-scroll to error
    useEffect(() => {
        if (submitError && errorRef.current) {
            errorRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    }, [submitError]);

    // SUBSCRIBE TO SCHEDULE OVERRIDE (realtime)
    useEffect(() => {
        const unsubscribe = subscribeToProjectSchedule((status) => {
            setScheduleOverride(status.overrideEnabled);
        });
        return () => unsubscribe();
    }, []);

    // LOAD DETAIL
    useEffect(() => {
        if (projectId && user) {
            loadDetail();
        }
    }, [projectId, user]);

    const loadDetail = async () => {
        setLoading(true);
        try {
            const result = await projectService.getProjectDetail(projectId, user);
            setData(result);
        } catch (err) {
            console.error(err);
            setData(null);
        } finally {
            setLoading(false);
        }
    };

    // SUBMIT HANDLER
    const handleSubmit = async (e) => {
        e.preventDefault();
        setSubmitError('');
        setSubmitSuccess(false);

        // VALIDASI AWAL
        if (activeTab === 'link') {
            if (!linkUrl.trim()) return setSubmitError("Link tidak boleh kosong.");
            if (!linkUrl.startsWith('http')) return setSubmitError("Link harus valid (http/https).");
        } else {
            if (!selectedFile) return setSubmitError("Pilih file terlebih dahulu.");
            if (selectedFile.size > 500 * 1024) return setSubmitError("Ukuran file maksimal 500KB.");
        }

        setIsSubmitting(true);
        try {
            let finalLinkUrl = linkUrl;
            let finalFileUrl = '';
            let finalFileId = '';
            let finalFileName = 'Link Submission';

            // JIKA TAB UPLOAD FILE
            if (activeTab === 'file') {
                // 1. Upload ke GAS Drive
                // Param ke-3: ID File Lama (Jika ada) -> Trigger delete di GAS
                const oldFileId = data?.submission?.fileId;

                const uploadResult = await projectService.uploadProjectFile(selectedFile, user, oldFileId);

                finalFileUrl = uploadResult.url;
                finalFileId = uploadResult.fileId;
                // Kita gunakan Link Drive yang direturn GAS sebagai linkUrl juga
                finalLinkUrl = finalFileUrl;
                finalFileName = selectedFile.name;
            }

            // 2. Submit Data ke Firebase
            const submissionPayload = {
                linkUrl: finalLinkUrl,
                fileUrl: finalFileUrl,
                fileId: finalFileId, // Simpan ID biar bisa dihapus nanti
                fileName: finalFileName
            };

            await projectService.submitProject(user, projectId, submissionPayload);

            setSubmitSuccess(true);
            loadDetail(); // Refresh data
            // Reset form
            setSelectedFile(null);
            setLinkUrl('');

        } catch (err) {
            setSubmitError(err.message || "Gagal mengirim tugas.");
        } finally {
            setIsSubmitting(false);
        }
    };

    if (loading) return <div className="p-8 text-center text-gray-400">Memuat detail project...</div>;
    if (!data) return <div className="p-8 text-center text-red-500">Data tidak ditemukan.</div>;

    const { project, submission } = data;
    const isReviewed = submission?.status === 'reviewed';

    return (
        <div className="animate-fade-in space-y-6">

            {/* NAVIGASI BACK */}
            <button
                onClick={onBack}
                className="flex items-center gap-2 text-gray-500 hover:text-[#652f8e] font-bold transition-colors mb-4"
            >
                <ArrowLeft size={20} /> Kembali ke Daftar Project
            </button>

            {/* HEADER PROJECT */}
            <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm relative overflow-hidden">
                <div className="absolute top-0 right-0 p-4 opacity-10">
                    <Send size={120} className="text-[#652f8e]" />
                </div>

                <div className="relative z-10">
                    <span className="px-3 py-1 rounded-full bg-purple-100 text-[#652f8e] text-xs font-bold uppercase tracking-wider mb-2 inline-block">
                        Project {project.level || 'Mandiri'}
                    </span>
                    <h1 className="text-2xl md:text-3xl font-black text-[#2e1a47] mb-4 leading-tight">
                        {project.judul || project.title}
                    </h1>

                    {/* Deskripsi / Tools */}
                    <div className="text-gray-600 mb-6 prose prose-sm max-w-none">
                        <p>{project.deskripsi || project.description || "Silakan kerjakan project ini sesuai instruksi."}</p>

                        {project.tools && (
                            <div className="mt-4 flex flex-wrap gap-2">
                                {project.tools.split(',').map((t, i) => (
                                    <span key={i} className="text-xs bg-gray-100 px-2 py-1 rounded text-gray-500 font-medium border border-gray-200">
                                        {t.trim()}
                                    </span>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Tombol Download Instruksi */}
                    {project.link_project || project.url ? (
                        <a
                            href={project.link_project || project.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-2 px-6 py-3 bg-[#2e1a47] text-white rounded-xl font-bold hover:bg-[#45276a] transition-all shadow-lg hover:shadow-xl hover:-translate-y-1"
                        >
                            <Download size={20} /> Download Instruksi
                        </a>
                    ) : (
                        <div className="inline-flex items-center gap-2 px-6 py-3 bg-gray-200 text-gray-400 rounded-xl font-bold cursor-not-allowed">
                            <Download size={20} /> Instruksi Belum Tersedia
                        </div>
                    )}
                </div>
            </div>

            {/* STATUS SUBMISSION */}
            {/* STATUS SUBMISSION & HASIL REVIEW */}
            {submission && (
                <div className="space-y-6">
                    {/* 1. Status Bar */}
                    <div className={`p-4 rounded-xl flex items-start gap-3 border ${isReviewed ? 'bg-green-50 border-green-200' : 'bg-yellow-50 border-yellow-200'}`}>
                        <div>
                            <h3 className={`font-bold ${isReviewed ? 'text-green-800' : 'text-yellow-800'}`}>
                                {isReviewed ? "Project Selesai dan Direview" : "Menunggu Review Mentor"}
                            </h3>
                            <p className="text-sm text-gray-600 mt-1">
                                Kamu mengirim project ini pada: <strong>{formatFirestoreTimestamp(submission.submittedAt)}</strong>
                            </p>
                            <div className="mt-3 bg-white/50 p-3 rounded-lg border border-gray-200/50">
                                <span className="text-xs font-bold text-gray-500 uppercase block mb-1">Data Project:</span>
                                {submission.linkUrl ? (
                                    <a href={submission.linkUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-sm text-[#652f8e] font-bold hover:underline transition-all">

                                        <span className="truncate max-w-[250px] md:max-w-md">
                                            {submission.fileName && submission.fileName !== 'Link Submission' ? submission.fileName : submission.linkUrl}
                                        </span>
                                        <ExternalLink size={12} className="text-gray-400 shrink-0" />
                                    </a>
                                ) : (
                                    <span className="text-sm text-gray-400 italic">Link tidak ditemukan</span>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* 2. HASIL REVIEW (Muncul jika sudah direview) */}
                    {isReviewed && (
                        <div className="bg-white p-6 rounded-3xl border border-purple-100 shadow-sm relative overflow-hidden">
                            {/* Header Review */}
                            <div className="flex items-center gap-3 mb-6 pb-4 border-b border-gray-100">
                                <div className="w-10 h-10 rounded-full bg-purple-100 flex items-center justify-center text-[#652f8e]">
                                    <CheckCircle size={20} />
                                </div>
                                <div>
                                    <h2 className="font-bold text-lg text-[#2e1a47]">Hasil Review Mentor</h2>
                                    <p className="text-xs text-gray-400">
                                        Direview oleh <span className="font-bold text-[#652f8e]">{submission.reviewedBy || 'Mentor'}</span> • {formatFirestoreTimestamp(submission.reviewedAt)}
                                    </p>
                                </div>
                            </div>

                            {/* Content Review */}
                            <div className="space-y-6">
                                {/* SCORE BADGE (Adaptive: Only show if score exists) */}
                                {submission.score !== null && submission.score !== undefined && (
                                    <div>
                                        <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">SKOR PROJECT</p>
                                        <div className="inline-flex items-center gap-2 bg-[#fdfaff] border border-purple-200 px-6 py-3 rounded-2xl">
                                            <span className="text-3xl font-black text-[#652f8e]">{submission.score}</span>
                                            <span className="text-gray-400 font-bold text-sm">/ 100</span>
                                        </div>
                                    </div>
                                )}

                                {/* FEEDBACK CONTENT */}
                                <div className="space-y-4">
                                    {/* 1. Dokumen Review (Jika Ada) */}
                                    {submission.feedbackFileUrl && (
                                        <div>
                                            <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">DOKUMEN REVIEW</p>
                                            <a
                                                href={submission.feedbackFileUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="flex items-center gap-3 bg-purple-50 p-4 rounded-xl border border-purple-100 hover:bg-purple-100 transition-colors text-[#652f8e] font-bold"
                                            >
                                                <div className="bg-white p-2 rounded-lg shadow-sm">
                                                    <Download size={20} />
                                                </div>
                                                <span className="truncate">{submission.feedbackFileName || 'Download Review Mentor'}</span>
                                            </a>
                                        </div>
                                    )}

                                    {/* 2. Feedback Text (Jika Ada) */}
                                    {submission.feedback && (
                                        <div>
                                            <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">UMPAN BALIK (FEEDBACK)</p>
                                            <div className="bg-gray-50 p-5 rounded-2xl text-gray-700 italic border border-gray-100 leading-relaxed">
                                                "{submission.feedback}"
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* FORM AREA */}
            {/* FORM AREA */}
            {!isReviewed && (
                <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm">
                    <h2 className="text-lg font-bold text-[#2e1a47] mb-6 flex items-center gap-2">
                        Kirim Project
                    </h2>

                    {/* INFO LAYANAN & KUOTA */}
                    <div className="mb-6 grid grid-cols-1 md:grid-cols-2 gap-4">
                        {/* 1. Deadline Layanan */}
                        <div className={`p-4 rounded-xl border flex flex-col justify-between relative overflow-hidden ${(() => {
                            // Logic Hitung Hari
                            let deadline = null;
                            if (user?.Tanggal_Sesi_Terakhir) {
                                deadline = calculateServiceDeadline(user.Tanggal_Sesi_Terakhir);
                            } else if (user?.Tanggal_Selesai) {
                                deadline = calculateServiceDeadline(user.Tanggal_Selesai);
                            } else if (user?.Tanggal_Daftar) {
                                deadline = calculateServiceDeadline(user.Tanggal_Daftar);
                            }

                            if (!deadline) return 'bg-gray-50 border-gray-100 text-gray-500';

                            const diffTime = deadline - new Date();
                            const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
                            return diffDays < 3 ? 'bg-red-50 border-red-200 text-red-800' : 'bg-blue-50 border-blue-200 text-blue-800';
                        })()
                            }`}>
                            <div className="flex items-start justify-between z-10 relative">
                                <div>
                                    <span className="text-xs font-bold uppercase tracking-wider opacity-70 mb-1 block">LAYANAN REVIEW</span>
                                    {(() => {
                                        let deadline = null;
                                        if (user?.Tanggal_Sesi_Terakhir) {
                                            deadline = calculateServiceDeadline(user.Tanggal_Sesi_Terakhir);
                                        } else if (user?.Tanggal_Selesai) {
                                            deadline = calculateServiceDeadline(user.Tanggal_Selesai);
                                        } else if (user?.Tanggal_Daftar) {
                                            deadline = calculateServiceDeadline(user.Tanggal_Daftar);
                                        }

                                        if (!deadline) return <span className="font-bold text-lg">-</span>;

                                        const diffTime = deadline - new Date();
                                        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

                                        const isExpired = diffDays < 0;

                                        return (
                                            <div>
                                                <div className="text-lg md:text-xl font-black mb-1">
                                                    {isExpired ? "Sudah Berakhir" : `${diffDays} Hari Lagi`}
                                                </div>
                                                <div className="text-xs font-medium opacity-80 flex items-center gap-1">
                                                    Sampai: {formatDateIndonesian(deadline)}
                                                </div>
                                            </div>
                                        );
                                    })()}
                                </div>
                                <Calendar size={24} className="opacity-20" />
                            </div>
                        </div>

                        {/* 2. Sisa Kuota */}
                        <div className="bg-purple-50 p-4 rounded-xl border border-purple-100 flex flex-col justify-between relative overflow-hidden text-[#652f8e]">
                            <div className="flex items-start justify-between z-10 relative">
                                <div>
                                    <span className="text-xs font-bold uppercase tracking-wider opacity-70 mb-1 block">SISA KUOTA</span>
                                    <div className="text-3xl font-black">
                                        {Math.max(0, (user?.Project !== undefined ? parseInt(user.Project) : 0) - usedQuota)}
                                    </div>
                                    <div className="text-xs font-medium opacity-80 mt-1">Kesempatan Kirim</div>
                                </div>
                                <Target size={24} className="opacity-20 translate-x-2 translate-y-2" />
                            </div>
                        </div>
                    </div>

                    {/* TABS SELECTION */}
                    <div className="flex p-1 bg-gray-100 rounded-xl mb-6">
                        <button
                            onClick={() => setActiveTab('link')}
                            className={`flex-1 py-2 px-4 rounded-lg text-sm font-bold transition-all flex items-center justify-center gap-2 ${activeTab === 'link' ? 'bg-white text-[#652f8e] shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
                        >
                            <Link size={16} /> Kirim Link
                        </button>
                        <button
                            onClick={() => setActiveTab('file')}
                            className={`flex-1 py-2 px-4 rounded-lg text-sm font-bold transition-all flex items-center justify-center gap-2 ${activeTab === 'file' ? 'bg-white text-[#652f8e] shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
                        >
                            <Upload size={16} /> Upload File
                        </button>
                    </div>

                    {/* TAB CONTENT: LINK */}
                    {activeTab === 'link' && (
                        <div className="animate-fade-in">
                            <form onSubmit={handleSubmit} className="space-y-4">
                                <div>
                                    <label className="block text-sm font-bold text-gray-700 mb-2">Link Google Drive / Github Project</label>
                                    <div className="relative">
                                        <Link className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
                                        <input
                                            type="url"
                                            placeholder="https://drive.google.com/..."
                                            value={linkUrl}
                                            onChange={(e) => setLinkUrl(e.target.value)}
                                            className="w-full pl-12 pr-4 py-3 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#652f8e] transition font-medium"
                                            disabled={isSubmitting}
                                        />
                                    </div>
                                </div>

                                {(() => {
                                    const today = new Date().getDay();
                                    const isWeekend = [0, 6].includes(today);
                                    const isScheduleOpen = isWeekend || scheduleOverride;

                                    if (!isScheduleOpen) {
                                        return (
                                            <div className="bg-red-50 text-red-600 p-3 rounded-xl text-sm font-bold border border-red-100 flex items-center gap-2">
                                                <AlertTriangle size={16} className="shrink-0" />
                                                Formulir Pengumpulan Project HANYA BUKA hari Sabtu dan Minggu.
                                            </div>
                                        );
                                    }
                                    return null;
                                })()}

                                <ErrorMessage error={submitError} innerRef={errorRef} />
                                <SuccessMessage show={submitSuccess} />
                                <SubmitButton
                                    isSubmitting={isSubmitting}
                                    isDisabled={!linkUrl || (!([0, 6].includes(new Date().getDay())) && !scheduleOverride)}
                                    label={submission ? "Kirim Ulang Link" : "Kirim Link"}
                                    isScheduleOpen={[0, 6].includes(new Date().getDay()) || scheduleOverride}
                                />
                            </form>
                        </div>
                    )}

                    {/* TAB CONTENT: FILE UPLOAD (DIRECT) */}
                    {activeTab === 'file' && (
                        <div className="animate-fade-in">
                            <form onSubmit={handleSubmit} className="space-y-4">
                                <div>
                                    <label className="block text-sm font-bold text-gray-700 mb-2">Pilih File Tugas (PDF/ZIP/IMG)</label>
                                    <div className="relative border-2 border-dashed border-gray-300 rounded-xl p-8 text-center hover:bg-gray-50 transition-colors group cursor-pointer">
                                        <input
                                            type="file"
                                            onChange={(e) => {
                                                const file = e.target.files[0];
                                                if (file) {
                                                    if (file.size > 500 * 1024) {
                                                        setSubmitError("Maaf, ukuran file maks 500KB ⚠️");
                                                        e.target.value = ""; // Reset input
                                                        setSelectedFile(null); // Clear state
                                                        return;
                                                    }
                                                    setSelectedFile(file);
                                                    setSubmitError(''); // Clear error if any
                                                }
                                            }}
                                            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                            disabled={isSubmitting}
                                            accept=".pdf,.zip,.rar,.doc,.docx,.jpg,.jpeg,.png"
                                        />
                                        <div className="flex flex-col items-center gap-2 text-gray-400 group-hover:text-[#652f8e]">
                                            <Upload size={40} />
                                            <span className="font-bold text-sm">
                                                {selectedFile ? selectedFile.name : "Klik atau Geser file ke sini"}
                                            </span>
                                            {selectedFile && <span className="text-xs text-green-600 font-bold bg-green-100 px-2 py-1 rounded">File Terpilih</span>}
                                        </div>
                                    </div>
                                </div>

                                {(() => {
                                    const today = new Date().getDay();
                                    const isWeekend = [0, 6].includes(today);
                                    const isScheduleOpen = isWeekend || scheduleOverride;

                                    if (!isScheduleOpen) {
                                        return (
                                            <div className="bg-red-50 text-red-600 p-3 rounded-xl text-sm font-bold border border-red-100 flex items-center gap-2">
                                                <AlertTriangle size={16} className="shrink-0" />
                                                Formulir Pengumpulan Project HANYA BUKA hari Sabtu dan Minggu.
                                            </div>
                                        );
                                    }
                                    return null;
                                })()}

                                <ErrorMessage error={submitError} innerRef={errorRef} />
                                <SuccessMessage show={submitSuccess} />
                                <SubmitButton
                                    isSubmitting={isSubmitting}
                                    isDisabled={!selectedFile || (!([0, 6].includes(new Date().getDay())) && !scheduleOverride)}
                                    label={submission ? "Kirim Ulang File" : "Upload dan Kirim"}
                                    isScheduleOpen={[0, 6].includes(new Date().getDay()) || scheduleOverride}
                                />
                            </form>
                        </div>
                    )}
                </div>
            )}

        </div >
    );
}

// Helpers Components for cleaner code
const ErrorMessage = ({ error, innerRef }) => error && (
    <div ref={innerRef} className="text-red-500 text-sm font-bold bg-red-50 p-3 rounded-lg animate-pulse">{error}</div>
);

const SuccessMessage = ({ show }) => show && (
    <div className="text-green-600 text-sm font-bold bg-green-50 p-3 rounded-lg">Project berhasil dikirim! Refresh halaman untuk lihat status.</div>
);

const SubmitButton = ({ isSubmitting, isDisabled, label }) => (
    <button
        type="submit"
        disabled={isSubmitting || isDisabled}
        className={`w-full py-4 rounded-xl font-bold text-white text-lg shadow-lg transition-all flex items-center justify-center gap-2
    ${isSubmitting || isDisabled ? 'bg-gray-400 cursor-not-allowed' : 'bg-[#652f8e] hover:bg-[#522575] hover:-translate-y-1 active:scale-[0.98]'}`}
    >
        {isSubmitting ? 'Sedang Memproses...' : label}
    </button>
);
