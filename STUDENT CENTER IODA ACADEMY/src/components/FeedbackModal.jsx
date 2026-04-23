import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { db } from '../lib/firebase';
import { feedbackDb } from '../lib/feedbackFirebase';
import { doc, getDoc, updateDoc, setDoc, collection, serverTimestamp } from 'firebase/firestore';
import { useAuth } from '../hooks/useAuth';
import { Star, CheckCircle2, Loader2, AlertCircle } from 'lucide-react';

// ─── Question Renderers ────────────────────────────────────────────────────────

function LikertQuestion({ question, value, onChange }) {
    return (
        <div className="mb-6">
            <p className="text-sm font-semibold text-gray-800 mb-3 leading-relaxed">{question.text}</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {question.options.map(opt => (
                    <button
                        key={opt.value}
                        type="button"
                        onClick={() => onChange(question.id, opt.value)}
                        className={`text-xs py-2.5 px-3 rounded-xl border-2 font-semibold transition-all ${
                            value === opt.value
                                ? 'bg-[#652f8e] text-white border-[#652f8e] shadow-md scale-[1.02]'
                                : 'bg-white text-gray-600 border-gray-200 hover:border-[#652f8e]/50'
                        }`}
                    >
                        {opt.label}
                    </button>
                ))}
            </div>
        </div>
    );
}

function StarRatingQuestion({ question, value, onChange }) {
    const [hover, setHover] = useState(0);
    return (
        <div className="mb-6">
            <p className="text-sm font-semibold text-gray-800 mb-3">{question.text}</p>
            <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map(star => (
                    <button
                        key={star}
                        type="button"
                        onClick={() => onChange(question.id, star)}
                        onMouseEnter={() => setHover(star)}
                        onMouseLeave={() => setHover(0)}
                        className="transition-transform hover:scale-110"
                    >
                        <Star
                            size={32}
                            className={`transition-colors ${
                                star <= (hover || value)
                                    ? 'text-yellow-400 fill-yellow-400'
                                    : 'text-gray-200 fill-gray-200'
                            }`}
                        />
                    </button>
                ))}
                {value > 0 && question.labels && (
                    <span className="ml-2 text-sm font-medium text-[#652f8e]">{question.labels[String(value)]}</span>
                )}
            </div>
        </div>
    );
}

function MultipleChoiceQuestion({ question, value, onChange }) {
    return (
        <div className="mb-6">
            <p className="text-sm font-semibold text-gray-800 mb-3 leading-relaxed">{question.text}</p>
            <div className="space-y-2">
                {question.options.map(opt => (
                    <button
                        key={opt.value}
                        type="button"
                        onClick={() => onChange(question.id, opt.value)}
                        className={`w-full text-left text-sm py-3 px-4 rounded-xl border-2 font-medium transition-all ${
                            value === opt.value
                                ? 'bg-[#fcf8ff] text-[#652f8e] border-[#652f8e] shadow-sm'
                                : 'bg-white text-gray-700 border-gray-200 hover:border-[#652f8e]/40'
                        }`}
                    >
                        <span className="font-bold mr-2">{opt.value}.</span> {opt.label}
                    </button>
                ))}
            </div>
        </div>
    );
}

function TextQuestion({ question, value, onChange }) {
    return (
        <div className="mb-6">
            <p className="text-sm font-semibold text-gray-800 mb-1 leading-relaxed">{question.text}</p>
            {question.sub_text && <p className="text-xs text-gray-500 mb-2">{question.sub_text}</p>}
            <textarea
                rows={3}
                value={value || ''}
                onChange={e => onChange(question.id, e.target.value)}
                placeholder={question.placeholder || 'Tuliskan jawaban Anda...'}
                className="w-full text-sm border-2 border-gray-200 rounded-xl p-3 focus:outline-none focus:border-[#652f8e] resize-none transition-colors"
            />
        </div>
    );
}

// ─── Section Renderer ──────────────────────────────────────────────────────────

function SectionRenderer({ sectionConfig, answers, onChange }) {
    if (!sectionConfig) return null;
    return (
        <div className="mb-6">
            <h3 className="text-base font-bold text-[#2e1a47] mb-4 pb-2 border-b border-purple-100">
                {sectionConfig.section_title}
            </h3>
            {sectionConfig.questions.map(q => {
                const val = answers[q.id];
                // Check conditional follow-up
                const showFollowUp = q.conditional
                    && q.conditional.trigger_values
                    && q.conditional.trigger_values.includes(val);
                const followUp = q.conditional?.follow_up;

                return (
                    <div key={q.id}>
                        {q.type === 'likert4' && <LikertQuestion question={q} value={val} onChange={onChange} />}
                        {q.type === 'star_rating' && <StarRatingQuestion question={q} value={val} onChange={onChange} />}
                        {q.type === 'multiple_choice' && <MultipleChoiceQuestion question={q} value={val} onChange={onChange} />}
                        {q.type === 'text' && <TextQuestion question={q} value={val} onChange={onChange} />}

                        {/* Conditional Follow-up */}
                        <AnimatePresence>
                            {showFollowUp && followUp && (
                                <motion.div
                                    initial={{ opacity: 0, height: 0 }}
                                    animate={{ opacity: 1, height: 'auto' }}
                                    exit={{ opacity: 0, height: 0 }}
                                    className="ml-4 pl-4 border-l-2 border-orange-300 mb-4"
                                >
                                    <TextQuestion
                                        question={{ ...followUp, text: '⚠️ ' + followUp.text }}
                                        value={answers[followUp.id]}
                                        onChange={onChange}
                                    />
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                );
            })}
        </div>
    );
}

// ─── Main Modal ────────────────────────────────────────────────────────────────

export default function FeedbackModal({ isOpen, feedbackType, onComplete }) {
    const { user } = useAuth();
    const [configs, setConfigs] = useState({});
    const [loadingConfig, setLoadingConfig] = useState(true);
    const [answers, setAnswers] = useState({});
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');
    const [done, setDone] = useState(false);

    // Determine sections to render
    const sectionsToShow = feedbackType === 'feedback_1'
        ? ['feedback_mentor']
        : ['feedback_materi', 'feedback_mentor', 'feedback_cm'];

    useEffect(() => {
        if (!isOpen) return;
        const fetchConfigs = async () => {
            setLoadingConfig(true);
            try {
                const snapshots = await Promise.all(
                    sectionsToShow.map(id => getDoc(doc(feedbackDb, 'system_config', id)))
                );
                const result = {};
                snapshots.forEach(snap => {
                    if (snap.exists()) result[snap.id] = snap.data();
                });
                setConfigs(result);
            } catch (e) {
                setError('Gagal memuat konfigurasi feedback.');
            } finally {
                setLoadingConfig(false);
            }
        };
        fetchConfigs();
        setAnswers({});
        setError('');
        setDone(false);
    }, [isOpen, feedbackType]);

    const handleChange = (id, val) => {
        setAnswers(prev => ({ ...prev, [id]: val }));
    };

    const validate = () => {
        for (const sectionId of sectionsToShow) {
            const cfg = configs[sectionId];
            if (!cfg) continue;
            for (const q of cfg.questions) {
                if (q.required && (answers[q.id] === undefined || answers[q.id] === '')) {
                    return `Pertanyaan "${q.text.substring(0, 40)}..." wajib diisi.`;
                }
                // Conditional follow-up required
                if (q.conditional && q.conditional.trigger_values.includes(answers[q.id])) {
                    const fu = q.conditional.follow_up;
                    if (fu && fu.required && !answers[fu.id]) {
                        return `Kolom tindak lanjut wajib diisi untuk pertanyaan: "${q.text.substring(0, 40)}..."`;
                    }
                }
            }
        }
        return null;
    };

    const handleSubmit = async () => {
        setError('');
        const validationError = validate();
        if (validationError) {
            setError(validationError);
            return;
        }
        setSubmitting(true);
        try {
            // 1. Ekstrak data metadata bawaan peserta
            const basePayload = {
                Kode_Basis: user.Kode_Basis || user.basis || '',
                Kode_Kelas: user.Kode_Kelas || user.classCode || '',
                Kode_Redeem: user.Kode_Redeem || user.redeemCode || '',
                Nama_Kelas_Sertif: user.Nama_Kelas_Sertif || user.className || '',
                Nama_Peserta: user.Nama_Peserta || user.name || '',
                Program: user.Program || '',
                Sumber_Feedback: feedbackType,
                Timestamp: serverTimestamp(),
                imported: true
            };

            // 2. Tembak ke masing-masing collection berdasarkan section
            for (const sectionId of sectionsToShow) {
                const payload = { ...basePayload };
                const cfg = configs[sectionId];
                if (!cfg) continue;
                
                // Tempelkan answer milik section ini
                for (const q of cfg.questions) {
                    if (answers[q.id] !== undefined) {
                        const val = answers[q.id];
                        // Jadikan integer jika itu rating
                        payload[q.id] = (q.type === 'likert4' || q.type === 'star_rating') ? Number(val) : val;
                    }
                    if (q.conditional?.follow_up?.id && answers[q.conditional.follow_up.id] !== undefined) {
                        payload[q.conditional.follow_up.id] = answers[q.conditional.follow_up.id];
                    }
                }
                
                // Aturan khusus Feedback Mentor (Berikan default - jika tidak diisi)
                if (sectionId === 'feedback_mentor') {
                    payload.mentor_open1 = payload.mentor_open1 || '-';
                    payload.mentor_open2 = payload.mentor_open2 || '-';
                }

                const newRef = doc(collection(feedbackDb, sectionId));
                await setDoc(newRef, payload);
            }

            // 2. Update Firestore field (setDoc merge agar tidak gagal jika doc belum ada)
            const colName = user._collection || 'users_bootcamp';
            const docId   = user.id || user.Kode_Redeem || user.redeemCode;
            if (docId) {
                const userDocRef = doc(db, colName, docId);
                const updateData = {};
                if (feedbackType === 'feedback_1') {
                    updateData.feedback1_submitted = true;
                    updateData.feedback1_submitted_at = new Date().toISOString();
                } else {
                    updateData.feedback2_submitted = true;
                    updateData.feedback2_submitted_at = new Date().toISOString();
                }
                await setDoc(userDocRef, updateData, { merge: true });
            }

            setDone(true);
            setTimeout(() => {
                if (onComplete) {
                    onComplete();
                }
                if (feedbackType === 'feedback_1') {
                    window.location.reload();
                }
            }, 1800);
        } catch (e) {
            setError('Gagal mengirim feedback: ' + e.message);
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <AnimatePresence>
            {isOpen && (
                <motion.div
                    key="feedback-overlay"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="fixed inset-x-0 top-0 bottom-[60px] sm:inset-0 sm:bottom-0 z-[80] flex items-end sm:items-center sm:justify-center bg-black/40 backdrop-blur-sm sm:p-4"
                >
                    <motion.div
                        initial={{ opacity: 0, scale: 0.9, y: 24 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.9, y: 24 }}
                        transition={{ type: 'spring', stiffness: 280, damping: 24 }}
                        className="bg-white rounded-none sm:rounded-2xl shadow-2xl w-full sm:max-w-2xl h-full sm:h-auto sm:max-h-[90vh] flex flex-col overflow-hidden"
                    >
                        {/* Header */}
                        <div className="bg-gradient-to-r from-[#2e1a47] to-[#652f8e] px-6 py-5 flex items-center gap-3 shrink-0">
                            <div className="flex-1">
                                <h2 className="text-white font-bold text-lg leading-tight">
                                    {feedbackType === 'feedback_1' ? '📝 Feedback Sesi 1' : '📋 Feedback Akhir'}
                                </h2>
                                <p className="text-purple-200 text-xs mt-1.5 leading-relaxed">
                                    {feedbackType === 'feedback_1'
                                        ? 'Bantu kami meningkatkan kualitas kelas dengan mengisi feedback ini.'
                                        : 'Satu langkah lagi sebelum kamu mendapatkan sertifikat!'}
                                </p>
                            </div>
                        </div>

                        {/* Body */}
                        <div className="flex-1 overflow-y-auto px-6 py-5">
                            {done ? (
                                <div className="flex flex-col items-center justify-center py-12 gap-4">
                                    <motion.div
                                        initial={{ scale: 0 }}
                                        animate={{ scale: 1 }}
                                        transition={{ type: 'spring', stiffness: 300 }}
                                    >
                                        <CheckCircle2 size={64} className="text-green-500" />
                                    </motion.div>
                                    <h3 className="text-xl font-bold text-[#2e1a47]">Terima Kasih!</h3>
                                    <p className="text-gray-500 text-sm text-center">Feedback kamu sudah kami terima. 🚀</p>
                                </div>
                            ) : loadingConfig ? (
                                <div className="flex items-center justify-center py-16 gap-2 text-gray-400">
                                    <Loader2 size={22} className="animate-spin text-[#652f8e]" />
                                    Memuat pertanyaan...
                                </div>
                            ) : (
                                <>
                                    {error && (
                                        <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl flex items-start gap-2">
                                            <AlertCircle size={16} className="mt-0.5 shrink-0" />
                                            {error}
                                        </div>
                                    )}
                                    {sectionsToShow.map(sectionId => (
                                        <SectionRenderer
                                            key={sectionId}
                                            sectionConfig={configs[sectionId]}
                                            answers={answers}
                                            onChange={handleChange}
                                        />
                                    ))}
                                </>
                            )}
                        </div>

                        {/* Footer */}
                        {!done && (
                            <div className="px-6 py-4 pb-6 sm:pb-4 border-t border-gray-100 bg-gray-50/50 shrink-0">
                                <button
                                    onClick={handleSubmit}
                                    disabled={submitting || loadingConfig}
                                    className="w-full bg-gradient-to-r from-[#652f8e] to-[#8b45b8] text-white font-bold py-3 rounded-xl hover:from-[#502570] hover:to-[#7a3ca5] transition-all disabled:opacity-60 flex items-center justify-center gap-2 shadow-md"
                                >
                                    {submitting
                                        ? <><Loader2 size={18} className="animate-spin" /> Mengirim...</>
                                        : feedbackType === 'feedback_2'
                                            ? '🎓 Kirim dan Ambil Sertifikat'
                                            : '✅ Kirim Feedback'
                                    }
                                </button>
                                <p className="text-center text-xs text-gray-400 mt-2">
                                    Feedback tidak bisa dilewati. Semua pertanyaan wajib diisi sebelum melanjutkan.
                                </p>
                            </div>
                        )}
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    );
}
