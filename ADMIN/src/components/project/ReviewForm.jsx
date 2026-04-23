import React, { useState, useEffect, useRef } from 'react';
import { X, ExternalLink, Send, CheckCircle, AlertCircle, Edit, Download } from 'lucide-react';
import { projectService } from '../../services/projectService';
import { formatDateIndonesian } from '../../utils/helpers';

export default function ReviewForm({ submission, onClose, onReviewSuccess, user }) {
    // CUSTOM POPUP STATES
    const [showConfirmEdit, setShowConfirmEdit] = useState(false);

    // MODE: Jika status pending -> langsung edit. Jika reviewed -> read only dulu.
    const [isEditing, setIsEditing] = useState(submission.status === 'pending');

    // FORM STATE
    const [score, setScore] = useState(submission.score || '');
    const [feedback, setFeedback] = useState(submission.feedback || '');

    // UPLOAD STATES
    const [activeTab, setActiveTab] = useState('text'); // 'text' | 'file'
    const [selectedFile, setSelectedFile] = useState(null);

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState('');
    const errorRef = useRef(null);

    // Auto-scroll to error when it appears
    useEffect(() => {
        if (error && errorRef.current) {
            errorRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    }, [error]);

    // Pre-fill Active Tab based on existing review data
    useEffect(() => {
        if (submission.feedbackFileUrl) {
            setActiveTab('file');
        } else if (submission.feedback) {
            setActiveTab('text');
        }
    }, [submission]);

    const handleEditClick = () => {
        setShowConfirmEdit(true);
    };

    const confirmEdit = () => {
        setIsEditing(true);
        setShowConfirmEdit(false);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        // VALIDASI: Minimal satu jenis feedback harus ada
        if (activeTab === 'text' && !feedback.trim()) {
            setError("Mohon isi tulisan feedback.");
            return;
        }
        if (activeTab === 'file' && !selectedFile && !submission.feedbackFileUrl) {
            // Kalau misal dia switch ke tab file tapi gak milih file, dan sebelumnya gak ada file -> Error
            // Tapi kalau sebelumnya ada file (submission.feedbackFileUrl), dan dia gak milih baru -> Berarti pakai lama?
            // Logic simplenya: Kalau mau replace file, harus pilih baru. 
            // Kalau mode edit, user mungkin mau keep file lama atau ganti.
            // Kita atur logic: selctedFile required IF we want to upload new.
            // If submission already has fileUrl, we assume they might want to keep it?
            // For simplicity: If edit mode, and activeTab is file, REQUIRE a file selection if one isn't already there?
            // Or let them keep the old one?
            // Let's FORCE re-upload for now to keep it simple, or check logic below.

            if (!submission.feedbackFileUrl) {
                setError("Mohon pilih dokumen review terlebih dahulu.");
                return;
            }
        }

        // VALIDASI SIZE FILE (Max 500KB)
        if (activeTab === 'file' && selectedFile) {
            if (selectedFile.size > 500 * 1024) {
                setError("Ukuran file maksimal 500KB.");
                return;
            }
        }

        setIsSubmitting(true);
        setError('');

        try {
            let feedbackFileUrl = submission.feedbackFileUrl || null;
            let feedbackFileName = submission.feedbackFileName || null;

            // 1. Upload File jika Tab File aktif DAN User memilih file baru
            if (activeTab === 'file' && selectedFile) {
                // Upload via ProjectService (GAS Helper)
                const uploadResult = await projectService.uploadProjectFile(selectedFile, user);
                feedbackFileUrl = uploadResult.url;
                feedbackFileName = selectedFile.name;
            }
            // Jika Tab Text, maka file dianggap dihapus? Atau dibiarin?
            // Agar aman, jika switch ke Text, kita kosongkan file URL di DB? 
            // User request: "milih mau teks atau dokumen". Implies one or the other.
            if (activeTab === 'text') {
                feedbackFileUrl = null;
                feedbackFileName = null;
            }

            // 2. Submit Review Data
            await projectService.submitReview(submission.id, {
                score,
                feedback: activeTab === 'text' ? feedback : '',
                feedbackFileUrl,
                feedbackFileName,
                mentorName: user.name
            });

            onReviewSuccess();
        } catch (err) {
            console.error(err);
            setError(err.message || "Gagal mengirim review.");
            setIsSubmitting(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in">
            <div className="bg-white rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[90vh] relative">

                {/* HEADER */}
                <div className="p-6 border-b border-gray-100 flex items-center justify-between bg-[#fdfaff]">
                    <div>
                        <h3 className="font-bold text-xl text-[#2e1a47]">
                            {isEditing ? "Form Review" : "Hasil Review"}
                        </h3>
                        <p className="text-sm text-gray-500 max-w-[200px] truncate">{submission.projectTitle}</p>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-2 hover:bg-gray-100 rounded-full text-gray-400 transition-colors"
                    >
                        <X size={24} />
                    </button>
                </div>

                {/* SCROLLABLE CONTENT */}
                <div className="p-6 overflow-y-auto custom-scrollbar">

                    {/* INFO SISWA */}
                    <div className="bg-purple-50 p-4 rounded-2xl mb-6 border border-purple-100 flex items-center justify-between">
                        <div>
                            <p className="text-xs text-gray-500 uppercase font-bold tracking-wider">SISWA</p>
                            <p className="font-bold text-[#2e1a47]">{submission.namaSiswa}</p>
                        </div>
                        <a
                            href={submission.linkUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-2 text-[#652f8e] text-sm font-bold hover:underline bg-white px-3 py-2 rounded-2xl border border-purple-100 hover:shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 transition-all"
                        >
                            <ExternalLink size={16} /> Buka Tugas
                        </a>
                    </div>

                    {/* === VIEW MODE: READ ONLY === */}
                    {!isEditing && (
                        <div className="space-y-6 animate-fade-in">
                            {/* SCORE DISPLAY */}
                            <div className="text-center p-6 bg-gray-50 rounded-2xl border border-gray-100">
                                <p className="text-xs text-gray-400 font-bold uppercase tracking-wider mb-2">SKOR / HASIL</p>
                                <div className="text-5xl font-black text-[#652f8e] mb-1">{submission.score ?? '-'}</div>
                                <div className="text-sm text-gray-400 font-bold">/ 100</div>
                            </div>

                            {/* REVIEW CONTENT */}
                            <div>
                                <p className="text-xs text-gray-500 font-bold uppercase tracking-wider mb-2">DETAIL REVIEW</p>

                                {submission.feedbackFileUrl ? (
                                    <a
                                        href={submission.feedbackFileUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="flex items-center gap-3 bg-purple-50 p-4 rounded-2xl border border-purple-100 hover:bg-purple-100 transition-colors text-[#652f8e] font-bold group"
                                    >
                                        <div className="bg-white p-2 rounded-lg shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 group-hover:scale-110 transition-transform">
                                            <Download size={20} />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <p className="truncate text-sm">{submission.feedbackFileName || 'Dokumen Review'}</p>
                                            <p className="text-xs text-gray-400 font-normal">Klik untuk download</p>
                                        </div>
                                    </a>
                                ) : (
                                    <div className="bg-gray-50 p-4 rounded-2xl border border-gray-100 text-gray-700 italic min-h-[80px]">
                                        "{submission.feedback || 'Tidak ada catatan.'}"
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* === INPUT MODE: FORM === */}
                    {isEditing && (
                        <form id="reviewForm" onSubmit={handleSubmit} className="space-y-5 animate-slide-up">


                            {/* INPUT SKOR */}
                            <div>
                                <label className="block text-sm font-bold text-gray-700 mb-2">
                                    Skor Project (Opsional)
                                </label>
                                <input
                                    type="number"
                                    min="0"
                                    max="100"
                                    value={score}
                                    onChange={(e) => setScore(e.target.value)}
                                    className="w-full p-4 rounded-2xl border-2 border-gray-100 focus:border-[#652f8e] focus:outline-none transition-all text-lg font-bold text-[#2e1a47]"
                                    placeholder="0 - 100"
                                />
                            </div>

                            {/* TABS FEEDBACK TYPE */}
                            <div>
                                <label className="block text-sm font-bold text-gray-700 mb-2">
                                    Metode Review
                                </label>
                                <div className="flex p-1 bg-gray-100 rounded-2xl mb-3">
                                    <button
                                        type="button"
                                        onClick={() => setActiveTab('text')}
                                        className={`flex-1 py-2 px-3 rounded-lg text-sm font-bold transition-all ${activeTab === 'text' ? 'bg-white text-[#652f8e] shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100' : 'text-gray-500'}`}
                                    >
                                        Teks Komentar
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setActiveTab('file')}
                                        className={`flex-1 py-2 px-3 rounded-lg text-sm font-bold transition-all ${activeTab === 'file' ? 'bg-white text-[#652f8e] shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100' : 'text-gray-500'}`}
                                    >
                                        Upload Dokumen
                                    </button>
                                </div>

                                {/* TEXT COMPONENT */}
                                {activeTab === 'text' && (
                                    <div className="animate-fade-in">
                                        <textarea
                                            value={feedback}
                                            onChange={(e) => setFeedback(e.target.value)}
                                            className="w-full p-4 rounded-2xl border-2 border-gray-100 focus:border-[#652f8e] focus:outline-none transition-all min-h-[120px]"
                                            placeholder="Berikan komentar, saran, atau apresiasi..."
                                        />
                                        {error && (
                                            <div ref={errorRef} className="flex items-center gap-2 mt-2 text-red-600 text-sm animate-pulse">
                                                <AlertCircle size={16} />
                                                {error}
                                            </div>
                                        )}
                                    </div>
                                )}

                                {/* FILE COMPONENT */}
                                {activeTab === 'file' && (
                                    <div className="animate-fade-in">
                                        <div className="relative border-2 border-dashed border-gray-300 rounded-2xl p-6 text-center hover:bg-gray-50 transition-colors group cursor-pointer bg-white">
                                            <input
                                                type="file"
                                                onChange={(e) => {
                                                    const file = e.target.files[0];
                                                    if (file) {
                                                        if (file.size > 500 * 1024) {
                                                            setError("Maaf, ukuran file maks 500KB âš ï¸");
                                                            e.target.value = ""; // Reset input
                                                            setSelectedFile(null); // Clear state
                                                            return;
                                                        }
                                                        setSelectedFile(file);
                                                        setError(''); // Clear error if any
                                                    }
                                                }}
                                                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                                accept=".pdf,.doc,.docx,.jpg,.png"
                                            />
                                            <div className="flex flex-col items-center gap-2 text-gray-400 group-hover:text-[#652f8e]">
                                                <Send size={32} className="rotate-[-45deg]" />
                                                <span className="font-bold text-sm">
                                                    {selectedFile ? selectedFile.name : (submission.feedbackFileName ? `Ganti File (${submission.feedbackFileName})` : "Klik pilih file dokumen")}
                                                </span>
                                                {selectedFile && <span className="text-xs text-green-600 font-bold bg-green-100 px-2 py-1 rounded">Siap Upload</span>}
                                            </div>
                                        </div>
                                        <p className="text-xs text-gray-400 mt-2 text-center">File akan disimpan di Google Drive.</p>
                                        {error && (
                                            <div ref={errorRef} className="flex items-center justify-center gap-2 mt-3 p-2 bg-red-50 text-red-600 rounded-lg text-sm animate-pulse">
                                                <AlertCircle size={16} />
                                                {error}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </form>
                    )}
                </div>

                {/* FOOTER ACTIONS */}
                <div className="p-6 border-t border-gray-100 bg-gray-50/50 flex justify-end gap-3">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-6 py-3 rounded-2xl text-gray-500 font-bold hover:bg-gray-100 transition-colors"
                        disabled={isSubmitting}
                    >
                        Tutup
                    </button>

                    {!isEditing ? (
                        <button
                            onClick={handleEditClick}
                            className="px-6 py-3 rounded-2xl bg-white border-2 border-[#652f8e] text-[#652f8e] font-bold hover:bg-purple-50 transition-colors flex items-center gap-2"
                        >
                            <Edit size={18} />
                            Edit Review
                        </button>
                    ) : (
                        <button
                            type="submit"
                            form="reviewForm"
                            className="px-6 py-3 rounded-2xl bg-[#652f8e] text-white font-bold hover:bg-[#522574] transition-colors flex items-center gap-2 shadow-lg shadow-purple-200 disabled:opacity-50 disabled:cursor-not-allowed"
                            disabled={isSubmitting}
                        >
                            {isSubmitting ? (
                                <span className="flex items-center gap-2">Uploading...</span>
                            ) : (
                                <>
                                    <Send size={18} />
                                    Simpan Review
                                </>
                            )}
                        </button>
                    )}
                </div>

                {/* === CUSTOM CONFIRMATION OVERLAY === */}
                {showConfirmEdit && (
                    <div className="absolute inset-0 z-50 flex items-center justify-center p-4 bg-white/90 backdrop-blur-[2px] animate-fade-in">
                        <div className="bg-white rounded-2xl shadow-xl border border-gray-100 p-6 max-w-sm w-full text-center transform scale-100 animate-jump-in">
                            <div className="w-16 h-16 bg-yellow-50 text-yellow-500 rounded-full flex items-center justify-center mx-auto mb-4">
                                <Edit size={32} />
                            </div>
                            <h4 className="font-bold text-xl text-[#2e1a47] mb-2">Edit Review?</h4>
                            <p className="text-gray-500 text-sm mb-6">
                                Anda akan masuk ke mode edit. Perubahan sebelumnya mungkin akan tertimpa.
                            </p>
                            <div className="flex gap-3">
                                <button
                                    onClick={() => setShowConfirmEdit(false)}
                                    className="flex-1 py-3 bg-gray-100 text-gray-600 font-bold rounded-2xl hover:bg-gray-200 transition-colors"
                                >
                                    Batal
                                </button>
                                <button
                                    onClick={confirmEdit}
                                    className="flex-1 py-3 bg-[#652f8e] text-white font-bold rounded-2xl hover:bg-[#522574] transition-colors shadow-lg shadow-purple-200"
                                >
                                    Ya, Edit
                                </button>
                            </div>
                        </div>
                    </div>
                )}

            </div>
        </div>
    );
}
