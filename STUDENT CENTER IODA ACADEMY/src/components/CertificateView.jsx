import React, { useState, useEffect } from 'react';
import { useAuth } from '../hooks/useAuth';
import { certificateService } from '../services/certificateService';
import {
    Award, CheckCircle, XCircle, Loader2, Download, AlertCircle,
    FileText, ChevronRight, Lock, Unlock, Trophy, RefreshCw, Clock,
    Link as LinkIcon, Copy, Check
} from 'lucide-react';
import PresenceSection from './PresenceSection';
import FeedbackModal from './FeedbackModal';
import { useFeedback } from '../hooks/useFeedback';

/**
 * CertificateView — Student certificate claim & download page.
 * 
 * States: loading → check → form → claiming → done
 */
export default function CertificateView() {
    const { user } = useAuth();

    // Page state
    const [state, setState] = useState('loading'); // loading | check | form | claiming | done
    const [certType, setCertType] = useState(null); // 'completion' | 'competency'
    const [showRules, setShowRules] = useState(true); // Rules modal visibility
    
    // Feedback 2 State (via custom hook)
    const { loading: fbLoading, feedback2Done, markAsDone } = useFeedback(user);
    const [showFeedback2, setShowFeedback2] = useState(false); // Feedback 2 Trigger

    // Data
    const [eligibility, setEligibility] = useState({ completion: null, competency: null });
    const [existingCerts, setExistingCerts] = useState({ completion: null, competency: null });
    const [certCurriculum, setCertCurriculum] = useState(null);
    const [competenciesWithScores, setCompetenciesWithScores] = useState([]);

    // Form
    const [displayName, setDisplayName] = useState('');

    // Result
    const [claimResult, setClaimResult] = useState(null);
    const [error, setError] = useState(null);
    const [generating, setGenerating] = useState(null); // credential_code being generated
    const [copiedId, setCopiedId] = useState(null); // copy feedback

    // Determine program type
    const programStr = (user?.Program || user?.program || '').toUpperCase();
    const isBootcamp = programStr.includes('BOOTCAMP');
    const isVL = programStr.includes('VIDEO') || user?._collection === 'users_vl';

    // ============================================================
    // LOAD DATA
    // ============================================================
    useEffect(() => {
        if (!user) return;
        loadData();
    }, [user]);

    const loadData = async () => {
        setState('loading');
        setError(null);
        try {
            const [completionElig, competencyElig, certs, curriculum] = await Promise.all([
                certificateService.checkEligibility(user, 'completion'),
                isBootcamp ? certificateService.checkEligibility(user, 'competency') : { eligible: false, reason: 'Bukan Bootcamp' },
                certificateService.getCertificateStatus(user),
                certificateService.getCertCurriculum(user.Kode_Basis || user.basis),
            ]);

            setEligibility({ completion: completionElig, competency: competencyElig });
            setExistingCerts(certs);
            setCertCurriculum(curriculum);
            setDisplayName(user?.name || user?.Nama_Peserta || '');

            setState('check');
        } catch (err) {
            console.error('CertificateView loadData error:', err);
            setError('Gagal memuat data sertifikat.');
            setState('check');
        }
    };

    // ============================================================
    // CLAIM HANDLER
    // ============================================================
    const handleClaim = async () => {
        if (!certType || !displayName.trim()) return;
        setState('claiming');
        setError(null);

        try {
            // Step 1: Claim certificate (save to Firestore)
            const result = await certificateService.claimCertificate(user, certType, displayName.trim());
            if (!result.success) {
                setError(result.error || 'Gagal mengklaim sertifikat.');
                setState('check');
                return;
            }

            // If competency, load scores
            if (certType === 'competency') {
                const scores = await certificateService.getScoresFromLinkedQuizzes(user);
                setCompetenciesWithScores(scores);
            }

            // Step 2: Generate PDF immediately (same flow)
            let genResult = null;
            try {
                genResult = await certificateService.generatePDF(result.certData);
            } catch (genErr) {
                console.error('Auto-generate failed:', genErr);
            }

            // Step 3: Refresh certs and go back to card view
            const updatedCerts = await certificateService.getCertificateStatus(user);
            setExistingCerts(updatedCerts);
            setState('check');

            // Step 4: Auto-download PDF if generation succeeded
            if (genResult?.success && genResult.file_id) {
                const downloadUrl = `https://drive.google.com/uc?export=download&id=${genResult.file_id}`;
                const a = document.createElement('a');
                a.href = downloadUrl;
                a.target = '_blank';
                a.click();
            }

        } catch (err) {
            console.error('Claim error:', err);
            setError('Terjadi kesalahan saat mengklaim.');
            setState('check');
        }
    };

    // ============================================================
    // DOWNLOAD HANDLER
    // ============================================================
    const handleDownload = async (certData) => {
        const result = await certificateService.downloadCertificate(certData);
        if (!result.success) {
            if (result.expired) {
                // Refresh data to show expired state
                loadData();
            }
            setError(result.error);
        }
    };

    // ============================================================
    // GENERATE PDF HANDLER
    // ============================================================
    const handleGenerate = async (certData) => {
        setGenerating(certData.credential_code);
        setError(null);

        try {
            const result = await certificateService.generatePDF(certData);
            if (result.success) {
                // Refresh data to show updated status
                const updatedCerts = await certificateService.getCertificateStatus(user);
                setExistingCerts(updatedCerts);
            } else {
                setError(result.error || 'Gagal generate PDF.');
            }
        } catch (err) {
            console.error('Generate error:', err);
            setError('Gagal generate PDF: ' + err.message);
        } finally {
            setGenerating(null);
        }
    };

    // ============================================================
    // RENDER: LOADING
    // ============================================================
    if (state === 'loading') {
        return (
            <div className="flex items-center justify-center p-12">
                <Loader2 size={32} className="animate-spin text-[#652f8e]" />
                <span className="ml-3 text-gray-500 font-medium">Memuat data sertifikat...</span>
            </div>
        );
    }

    // ============================================================
    // COPY LINK HANDLER
    // ============================================================
    const handleCopyLink = (code) => {
        // Construct full URL dynamically based on deployment path
        const baseUrl = import.meta.env.BASE_URL;
        const cleanBase = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
        const url = `${window.location.origin}${cleanBase}/verify/${code}`;

        navigator.clipboard.writeText(url);
        setCopiedId(code);
        setTimeout(() => setCopiedId(null), 2000);
    };

    // ============================================================
    // RENDER: CERTIFICATE CARDS (check state)
    // ============================================================
    const renderCertCard = (type, label, emoji, eligible, existing) => {
        const isEligible = eligible?.eligible;
        const alreadyClaimed = !!existing;
        const isExpired = existing ? certificateService.isExpired(existing) : false;
        const remainingDays = existing ? certificateService.getRemainingDays(existing) : null;
        const isGen = generating === existing?.credential_code;

        // Dynamic display URL
        const baseUrl = import.meta.env.BASE_URL;
        const cleanBase = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
        const displayUrl = `${window.location.host}${cleanBase}/verify/${existing?.credential_code}`;

        // Status badge (top-right) — sama seperti "Hadir" / "Belum Buka" di Presensi
        const statusBadge = alreadyClaimed ? (
            <div className="inline-flex items-center gap-1.5 text-sm font-bold text-green-700 bg-green-100 px-3 py-1.5 rounded-lg border border-green-200 shrink-0">
                <CheckCircle size={16}/> Sudah Diklaim
            </div>
        ) : isEligible ? (
            <div className="inline-flex items-center gap-1.5 text-sm font-bold text-[#652f8e] bg-purple-100 px-3 py-1.5 rounded-lg border border-purple-200 shrink-0">
                <Unlock size={16}/> Bisa Diklaim
            </div>
        ) : (
            <div className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 bg-gray-200 px-3 py-1.5 rounded-lg border border-gray-300 opacity-80 shrink-0">
                <Lock size={16}/> Belum Memenuhi
            </div>
        );

        return (
            <div className="flex flex-col p-4 bg-gray-50 border border-gray-200 rounded-xl hover:border-purple-200 transition-colors gap-3">
                {/* Row 1: Label + Status Badge */}
                <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                        <span className="text-base">{emoji}</span>
                        <div>
                            <span className="text-xs font-bold text-[#652f8e] bg-purple-100 px-2 py-0.5 rounded">
                                {label}
                            </span>
                            <p className="text-xs text-gray-500 mt-1">
                                {type === 'completion' ? 'Sertifikat penyelesaian program' : 'Sertifikat dengan nilai kompetensi'}
                            </p>
                        </div>
                    </div>
                    {statusBadge}
                </div>

                {/* Row 2: Action Area */}
                <div>
                    {alreadyClaimed ? (
                        <div className="space-y-2">
                            {/* Credential */}
                            <div className="flex items-center gap-2 text-sm text-green-700 bg-green-50 px-3 py-2 rounded-lg">
                                <Trophy size={14} />
                                <span className="font-medium text-xs">Credential: <span className="font-bold font-mono">{existing.credential_code}</span></span>
                            </div>

                            {/* Verification Link */}
                            <div
                                onClick={() => handleCopyLink(existing.credential_code)}
                                className="flex items-center gap-2 text-xs text-blue-700 bg-blue-50 px-3 py-2 rounded-lg cursor-pointer hover:bg-blue-100 transition-colors group"
                                title="Klik untuk menyalin link verifikasi"
                            >
                                <LinkIcon size={13} className="shrink-0" />
                                <p className="font-medium truncate flex-1">{displayUrl}</p>
                                {copiedId === existing.credential_code ? (
                                    <Check size={13} className="text-green-600 shrink-0" />
                                ) : (
                                    <Copy size={13} className="text-blue-400 group-hover:text-blue-600 shrink-0" />
                                )}
                            </div>

                            {/* Download / Generate Button */}
                            {existing.status === 'generated' && existing.file_url && !isExpired ? (
                                <div className="space-y-1.5">
                                    <button onClick={() => handleDownload(existing)}
                                        className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-bold text-white bg-gradient-to-r from-green-500 to-emerald-500 hover:from-green-600 hover:to-emerald-600 transition-all">
                                        <Download size={15} /> Download Sertifikat
                                    </button>
                                    {remainingDays !== null && (
                                        <p className="text-[10px] text-gray-400 text-center">PDF tersedia {remainingDays} hari lagi</p>
                                    )}
                                </div>
                            ) : existing.status === 'generated' && isExpired ? (
                                <div className="space-y-1.5">
                                    <p className="text-xs text-amber-600 bg-amber-50 px-3 py-2 rounded-lg">PDF sudah kedaluwarsa (lebih dari 10 hari).</p>
                                    <button onClick={() => handleGenerate(existing)} disabled={isGen}
                                        className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-bold text-white bg-gradient-to-r from-[#652f8e] to-[#8b45b8] transition-all disabled:opacity-70">
                                        {isGen ? <><Loader2 size={15} className="animate-spin" /> Generating...</> : <><RefreshCw size={15} /> Generate Ulang</>}
                                    </button>
                                </div>
                            ) : existing.status === 'pending' ? (
                                <button onClick={() => handleGenerate(existing)} disabled={isGen}
                                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-bold text-[#652f8e] bg-purple-50 hover:bg-purple-100 border border-purple-200 transition-all disabled:opacity-70">
                                    {isGen ? <><Loader2 size={15} className="animate-spin" /> Generating...</> : <><RefreshCw size={15} /> Generate PDF Sekarang</>}
                                </button>
                            ) : existing ? (
                                <p className="text-xs text-red-600 bg-red-50 px-3 py-2 rounded-lg">Status: {existing.status}. Hubungi admin.</p>
                            ) : null}

                            <p className="text-[10px] text-gray-400 text-center">File PDF hanya tersedia 10 hari. Setelah itu harus dibuat ulang.</p>
                        </div>
                    ) : isEligible ? (
                        <button onClick={() => {
                            setCertType(type);
                            if (!isVL && !feedback2Done) {
                                setShowFeedback2(true);
                            } else {
                                setState('form');
                            }
                        }}
                            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-bold text-white bg-gradient-to-r from-[#652f8e] to-[#8b45b8] hover:from-[#502570] hover:to-[#7a3ca5] transition-all">
                            Klaim Sertifikat <ChevronRight size={16} />
                        </button>
                    ) : (
                        <div className="bg-red-50 px-3 py-2.5 rounded-lg border border-red-100">
                            <p className="text-xs font-bold text-red-700 mb-1">Kamu belum berhak klaim sertifikat karena:</p>
                            {eligible?.details?.failures ? (
                                <ol className="text-xs text-red-600 space-y-0.5 ml-4 list-decimal">
                                    {eligible.details.failures.map((f, i) => (
                                        <li key={i}>{f}</li>
                                    ))}
                                </ol>
                            ) : (
                                <p className="text-xs text-red-600">{eligible?.reason}</p>
                            )}
                        </div>
                    )}
                </div>
            </div>
        );
    };

    // ============================================================
    // RENDER: MAIN
    // ============================================================
    return (
        <div className="max-w-7xl mx-auto p-4 md:p-6 lg:p-8">

            {/* ── MAIN 2-COLUMN LAYOUT (md+) ──────────────────────── */}
            <div className="flex flex-col md:flex-row gap-6 items-start">

                {/* ── LEFT: PRESENSI ──────────────────────────────── */}
                <div className="w-full md:w-1/2">
                    <PresenceSection />
                </div>

                {/* ── RIGHT: SERTIFIKAT ───────────────────────────── */}
                <div className="w-full md:w-1/2 space-y-4">

                    {/* Error Banner */}
                    {error && (
                        <div className="flex items-center gap-2 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
                            <AlertCircle size={16} /> <span className="font-medium">{error}</span>
                            <button onClick={() => setError(null)} className="ml-auto text-red-400 hover:text-red-600 text-xs font-bold">Tutup</button>
                        </div>
                    )}

                    {/* CERTIFICATE CARDS */}
                    {state === 'check' && (
                        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                            <div className="bg-[#fcf8ff] px-6 py-4 border-b border-gray-100 flex items-center gap-3">
                                <Award className="text-[#652f8e]" size={24}/>
                                <div>
                                    <h2 className="text-lg font-bold text-[#2e1a47]">Sertifikat Kelas</h2>
                                </div>
                            </div>
                            <div className="p-6 space-y-4">
                                {renderCertCard('completion', 'Sertifikat Penyelesaian', '📜', eligibility.completion, existingCerts.completion)}
                                {isBootcamp && renderCertCard('competency', 'Sertifikat Kompetensi', '🏆', eligibility.competency, existingCerts.competency)}
                            </div>
                        </div>
                    )}

                    {/* FORM STATE — Name Input */}
                    {state === 'form' && (
                        <div className="bg-white rounded-2xl border-2 border-purple-200 shadow-lg p-6 space-y-5">
                            <div className="text-center">
                                <span className="text-3xl mb-2 block">{certType === 'completion' ? '📜' : '🏆'}</span>
                                <h2 className="text-lg font-bold text-[#2e1a47]">
                                    Klaim {certType === 'completion' ? 'Sertifikat Penyelesaian' : 'Sertifikat Kompetensi'}
                                </h2>
                                <p className="text-xs text-gray-500 mt-1">Masukkan nama yang akan ditampilkan di sertifikat</p>
                            </div>
                            <div>
                                <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1.5">Nama Lengkap</label>
                                <input type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)}
                                    placeholder="Nama sesuai sertifikat..."
                                    className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl text-sm font-bold text-[#2e1a47] focus:ring-2 focus:ring-[#652f8e]/20 focus:border-[#652f8e] outline-none transition-all text-center"
                                    autoFocus
                                />
                                <p className="text-[10px] text-gray-400 mt-1.5 text-center">Pastikan nama sudah benar, tidak bisa diubah setelah klaim.</p>
                            </div>
                            <div className="flex gap-3">
                                <button onClick={() => { setState('check'); setCertType(null); }}
                                    className="flex-1 px-5 py-3 rounded-xl text-sm font-bold text-gray-500 bg-gray-100 hover:bg-gray-200 transition-all">
                                    Batal
                                </button>
                                <button onClick={handleClaim} disabled={!displayName.trim()}
                                    className={`flex-1 px-5 py-3 rounded-xl text-sm font-bold text-white transition-all shadow-md ${displayName.trim()
                                        ? 'bg-gradient-to-r from-[#652f8e] to-[#8b45b8] hover:from-[#502570] hover:to-[#7a3ca5]'
                                        : 'bg-gray-300 cursor-not-allowed'
                                        }`}>
                                    Klaim Sertifikat
                                </button>
                            </div>
                        </div>
                    )}

                    {/* DONE STATE */}
                    {state === 'done' && claimResult && (
                        <div className="bg-white rounded-2xl border-2 border-green-200 shadow-lg p-6 space-y-4 text-center">
                            <div className="w-16 h-16 mx-auto bg-green-100 rounded-full flex items-center justify-center">
                                <CheckCircle size={36} className="text-green-500" />
                            </div>
                            <div>
                                <h2 className="text-lg font-bold text-[#2e1a47]">Sertifikat Berhasil Diklaim! 🎉</h2>
                                <p className="text-sm text-gray-500 mt-1">Berikut detail sertifikat kamu:</p>
                            </div>
                            <div className="bg-gray-50 rounded-xl p-4 space-y-2 text-left">
                                <div className="flex justify-between text-sm">
                                    <span className="text-gray-500">Nama</span>
                                    <span className="font-bold text-[#2e1a47]">{claimResult.certData.name}</span>
                                </div>
                                <div className="flex justify-between text-sm">
                                    <span className="text-gray-500">Tipe</span>
                                    <span className="font-bold text-[#2e1a47]">{claimResult.certData.type === 'completion' ? 'Penyelesaian' : 'Kompetensi'}</span>
                                </div>
                                <div className="flex justify-between text-sm">
                                    <span className="text-gray-500">Credential Code</span>
                                    <span className="font-bold font-mono text-[#652f8e]">{claimResult.credentialCode}</span>
                                </div>
                            </div>
                            {generating ? (
                                <div className="bg-purple-50 border border-purple-200 rounded-xl p-3 text-xs text-purple-700">
                                    <Loader2 size={14} className="animate-spin inline mr-1.5" />
                                    Sedang men-generate PDF sertifikat...
                                </div>
                            ) : claimResult.certData.status === 'generated' ? (
                                <div className="bg-green-50 border border-green-200 rounded-xl p-3 text-xs text-green-700">
                                    <CheckCircle size={14} className="inline mr-1.5" />
                                    PDF sertifikat berhasil di-generate! Klik "Kembali" untuk download.
                                </div>
                            ) : (
                                <div className="space-y-2">
                                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-700">
                                        <Clock size={14} className="inline mr-1.5" />
                                        Sertifikat diklaim. Klik tombol di bawah untuk generate PDF.
                                    </div>
                                    <button onClick={() => handleGenerate(claimResult.certData)}
                                        className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-[#652f8e] to-[#8b45b8] hover:from-[#502570] hover:to-[#7a3ca5] shadow-md transition-all">
                                        <RefreshCw size={16} /> Generate PDF Sekarang
                                    </button>
                                </div>
                            )}
                            <button onClick={() => { setState('check'); setClaimResult(null); loadData(); }}
                                className="w-full px-5 py-3 rounded-xl text-sm font-bold text-[#652f8e] bg-purple-50 hover:bg-purple-100 border-2 border-purple-200 transition-all">
                                Kembali
                            </button>
                        </div>
                    )}

                </div>
                {/* ── END RIGHT COL ─────────────────────────────────── */}

            </div>
            {/* ── END 2-COLUMN LAYOUT ─────────────────────────────── */}

            {/* FEEDBACK 2 TRIGGER */}
            <FeedbackModal
                isOpen={showFeedback2}
                feedbackType="feedback_2"
                onComplete={() => {
                    markAsDone('feedback_2');
                    setShowFeedback2(false);
                    if (user) user.feedback2_submitted = true;
                    setState('form');
                }}
            />

            {/* CLAIMING STATE OVERLAY */}
            {state === 'claiming' && (
                <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center">
                    <div className="bg-white rounded-2xl shadow-2xl p-10 text-center max-w-sm mx-4">
                        <Loader2 size={48} className="animate-spin text-[#652f8e] mx-auto mb-4" />
                        <h3 className="text-lg font-bold text-[#2e1a47] mb-1">Membuat Sertifikat...</h3>
                        <p className="text-sm text-gray-500">Mohon tunggu sebentar.</p>
                    </div>
                </div>
            )}

            {/* RULES MODAL */}
            <CertificateRulesModal
                isOpen={showRules}
                onClose={() => setShowRules(false)}
                program={user?.Program || user?.program || ''}
                collection={user?._collection || ''}
                hasAssessment={user?.hasAssessmentAccess !== false}
            />

            {/* Floating Info Button (if modal closed) */}
            {!showRules && (
                <button
                    onClick={() => setShowRules(true)}
                    className="fixed bottom-6 right-6 bg-[#652f8e] text-white p-3 rounded-full shadow-lg hover:bg-[#502570] transition-all z-40 flex items-center gap-2"
                    title="Syarat Klaim Sertifikat"
                >
                    <AlertCircle size={24} />
                    <span className="text-xs font-bold hidden sm:inline">Syarat Klaim</span>
                </button>
            )}
        </div>
    );
}

// ============================================================
// RULES MODAL COMPONENT
// ============================================================
const CertificateRulesModal = ({ isOpen, onClose, program, collection, hasAssessment }) => {
    if (!isOpen) return null;

    const progLimit = program.toUpperCase();
    const isBootcamp = progLimit.includes('BOOTCAMP');
    const isVL = progLimit.includes('VIDEO') || collection === 'users_vl';
    const isWPB = progLimit.includes('WPB') || (!isBootcamp && !isVL);
    const isVLNoAssessment = isVL && !hasAssessment;

    return (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden animate-in fade-in zoom-in duration-300">
                {/* Header */}
                <div className="bg-[#652f8e] p-6 text-white text-center relative">
                    <Award size={48} className="mx-auto mb-3 opacity-90" />
                    <h2 className="text-xl font-bold">Syarat Klaim Sertifikat</h2>
                    <p className="text-purple-200 text-xs mt-1 uppercase tracking-wider font-semibold">
                        {isBootcamp ? 'Program Bootcamp' : isVL ? 'Program Video Learning' : 'Program Workshop Project Based'}
                    </p>
                    <button onClick={onClose} className="absolute top-4 right-4 text-white/70 hover:text-white">
                        <XCircle size={24} />
                    </button>
                </div>

                {/* Body */}
                <div className="p-6 max-h-[60vh] overflow-y-auto custom-scrollbar space-y-6">

                    {/* 1. SERTIFIKAT PENYELESAIAN */}
                    <div className="space-y-3">
                        <div className="flex items-center gap-2 border-b border-gray-100 pb-2">
                            <span className="text-lg">📜</span>
                            <h3 className="font-bold text-[#2e1a47]">Sertifikat Penyelesaian</h3>
                        </div>

                        {isVLNoAssessment ? (
                            /* VL TANPA ASSESSMENT — Time-based rules */
                            <ul className="space-y-2 text-sm text-gray-600">
                                <li className="flex items-start gap-2">
                                    <Clock size={16} className="text-amber-500 mt-0.5 shrink-0" />
                                    <span>Bisa diklaim <b>2 hari setelah</b> beli kelas</span>
                                </li>
                            </ul>
                        ) : (
                            /* ASSESSMENT-BASED rules */
                            <ul className="space-y-2 text-sm text-gray-600">
                                {hasAssessment && (
                                    <>
                                        <li className="flex items-start gap-2">
                                            <CheckCircle size={16} className="text-green-500 mt-0.5 shrink-0" />
                                            <span>Mengerjakan Pre-test</span>
                                        </li>
                                        {isVL && (
                                            <li className="flex items-start gap-2">
                                                <CheckCircle size={16} className="text-green-500 mt-0.5 shrink-0" />
                                                <span>Mengerjakan <b>Seluruh Kuis</b> (Nilai minimal 70)</span>
                                            </li>
                                        )}
                                        <li className="flex items-start gap-2">
                                            <CheckCircle size={16} className="text-green-500 mt-0.5 shrink-0" />
                                            <span>Mengerjakan Post-test (Nilai minimal 70)</span>
                                        </li>
                                    </>
                                )}
                                {!isVL && (
                                    <>
                                        <li className="flex items-start gap-2">
                                            <Clock size={16} className="text-amber-500 mt-0.5 shrink-0" />
                                            <span>Hadir minimal 1 Sesi Live Class</span>
                                        </li>
                                        <li className="flex items-start gap-2">
                                            <Clock size={16} className="text-amber-500 mt-0.5 shrink-0" />
                                            <span>Sertifikat bisa diklaim <b>H+1 setelah</b> seluruh rangkaian jadwal kelas berakhir</span>
                                        </li>
                                    </>
                                )}
                            </ul>
                        )}
                    </div>

                    {/* 2. SERTIFIKAT KOMPETENSI (Bootcamp Only) */}
                    {isBootcamp && (
                        <div className="space-y-3">
                            <div className="flex items-center gap-2 border-b border-gray-100 pb-2">
                                <span className="text-lg">🏆</span>
                                <h3 className="font-bold text-[#2e1a47]">Sertifikat Kompetensi</h3>
                            </div>
                            <ul className="space-y-2 text-sm text-gray-600">
                                <li className="flex items-start gap-2">
                                    <CheckCircle size={16} className="text-green-500 mt-0.5 shrink-0" />
                                    <span>Mengerjakan Pre-test</span>
                                </li>
                                <li className="flex items-start gap-2">
                                    <CheckCircle size={16} className="text-green-500 mt-0.5 shrink-0" />
                                    <span>Mengerjakan <b>Seluruh Kuis</b> (Nilai minimal 70)</span>
                                </li>
                                <li className="flex items-start gap-2">
                                    <CheckCircle size={16} className="text-green-500 mt-0.5 shrink-0" />
                                    <span>Mengerjakan Post-test (Nilai minimal 70)</span>
                                </li>
                                <li className="flex items-start gap-2">
                                    <Clock size={16} className="text-amber-500 mt-0.5 shrink-0" />
                                    <span>Hadir minimal sesuai ketentuan program (6 sesi / 3 sesi)</span>
                                </li>
                                <li className="flex items-start gap-2">
                                    <Clock size={16} className="text-amber-500 mt-0.5 shrink-0" />
                                    <span>Sertifikat bisa diklaim <b>H+1 setelah</b> seluruh rangkaian jadwal kelas berakhir</span>
                                </li>
                            </ul>
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="p-4 bg-gray-50 text-center border-t border-gray-100">
                    <button onClick={onClose} className="w-full py-3 bg-[#652f8e] text-white rounded-xl font-bold hover:bg-[#502570] transition-colors shadow-lg">
                        Saya Mengerti
                    </button>
                </div>
            </div>
        </div>
    );
};
