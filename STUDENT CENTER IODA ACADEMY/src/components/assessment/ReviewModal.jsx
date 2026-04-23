import React from 'react';
import { X, Check, FileText, Eye, EyeOff, Clock, Award } from 'lucide-react';

/**
 * ReviewModal - Modal untuk menampilkan review jawaban dari dashboard
 * 
 * Props:
 * - isOpen: boolean
 * - onClose: function
 * - reviewData: object dari getReviewData
 * - moduleInfo: { Topik, Tipe, ID_Kompetensi }
 * - showCorrectAnswers: boolean (true jika kesempatan habis)
 */
export default function ReviewModal({ isOpen, onClose, reviewData, moduleInfo, showCorrectAnswers }) {
    if (!isOpen) return null;

    const items = reviewData?.reviewData || [];
    const score = reviewData?.score || 0;
    const kkm = reviewData?.kkm || 0;
    const isPassed = reviewData?.isPassed || false;
    const attempts = reviewData?.attempts || 0;
    const timestamp = reviewData?.timestamp || '-';
    const isLegacyData = reviewData?.isLegacyData || false;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-hidden flex flex-col">

                {/* Header */}
                <div className={`p-6 text-white relative ${isPassed ? 'bg-gradient-to-r from-green-500 to-green-600' : 'bg-gradient-to-r from-amber-500 to-orange-500'}`}>
                    <button
                        onClick={onClose}
                        className="absolute top-4 right-4 p-2 rounded-full bg-white/20 hover:bg-white/30 transition"
                    >
                        <X size={20} />
                    </button>

                    <div className="flex items-center gap-3 mb-2">
                        <FileText size={28} />
                        <div>
                            <h2 className="text-xl font-bold">Review Jawaban</h2>
                            <p className="text-white/80 text-sm">{moduleInfo?.Topik || moduleInfo?.Tipe || 'Assessment'}</p>
                        </div>
                    </div>

                    <div className="flex flex-wrap gap-4 mt-4 text-sm">
                        <div className="flex items-center gap-2 bg-white/20 px-3 py-1.5 rounded-full">
                            <Award size={16} />
                            <span>Nilai: <strong>{score}</strong> (KKM: {kkm})</span>
                        </div>
                        <div className="flex items-center gap-2 bg-white/20 px-3 py-1.5 rounded-full">
                            <Clock size={16} />
                            <span>Percobaan ke-{attempts}</span>
                        </div>
                        {showCorrectAnswers && (
                            <div className="flex items-center gap-2 bg-white/20 px-3 py-1.5 rounded-full">
                                <Eye size={16} />
                                <span>Mode Review Lengkap</span>
                            </div>
                        )}
                    </div>
                </div>

                {/* Info Banner - Legacy Data */}
                {isLegacyData && (
                    <div className="bg-amber-50 border-b border-amber-100 px-6 py-3 flex items-center gap-3">
                        <EyeOff size={18} className="text-amber-500 flex-shrink-0" />
                        <p className="text-sm text-amber-700">
                            Assessment ini dikerjakan sebelum fitur review diaktifkan. Data jawaban tidak tersedia.
                        </p>
                    </div>
                )}

                {/* Info Banner - Hidden Correct Answers */}
                {!isLegacyData && !showCorrectAnswers && (
                    <div className="bg-blue-50 border-b border-blue-100 px-6 py-3 flex items-center gap-3">
                        <EyeOff size={18} className="text-blue-500" />
                        <p className="text-sm text-blue-700">
                            Jawaban benar disembunyikan. Akan ditampilkan setelah kesempatan mengerjakan habis.
                        </p>
                    </div>
                )}

                {/* Content - Scrollable */}
                <div className="flex-1 overflow-y-auto p-6">
                    {items.length === 0 ? (
                        <div className="text-center py-8">
                            {/* Legacy Data - Tampilkan Ringkasan */}
                            <div className="bg-gradient-to-br from-purple-50 to-indigo-50 rounded-2xl p-8 border border-purple-100 mb-6">
                                <div className="text-6xl font-black text-[#652f8e] mb-2">{score}</div>
                                <div className="text-gray-500 text-sm mb-4">Nilai Tertinggi</div>

                                <div className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-bold ${isPassed ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                                    {isPassed ? <Check size={16} /> : <X size={16} />}
                                    {isPassed ? 'Lulus (KKM: ' + kkm + ')' : 'Belum Lulus (KKM: ' + kkm + ')'}
                                </div>
                            </div>

                            <div className="bg-gray-50 rounded-xl p-6 border border-gray-100">
                                <FileText size={32} className="mx-auto mb-3 text-gray-300" />
                                <p className="text-gray-500 font-medium mb-2">Detail Review Per Soal Tidak Tersedia</p>
                                <p className="text-gray-400 text-sm">
                                    Assessment ini dikerjakan sebelum fitur review diaktifkan.
                                    Untuk assessment berikutnya, detail jawaban akan tersimpan dan dapat direview.
                                </p>
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            {items.map((item, idx) => {
                                const isCorrect = item.isCorrect;
                                const isLegacy = isCorrect === null;

                                // Styling berdasarkan status
                                let bgClass = 'bg-gray-50 border-gray-200';
                                let iconColor = 'text-gray-400';

                                if (!isLegacy) {
                                    bgClass = isCorrect ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200';
                                    iconColor = isCorrect ? 'text-green-600' : 'text-red-600';
                                }

                                return (
                                    <div key={idx} className={`p-5 rounded-xl border ${bgClass} transition-all hover:shadow-sm`}>
                                        <div className="flex gap-4">
                                            {/* Icon */}
                                            <div className={`flex-shrink-0 mt-1 p-1.5 rounded-full bg-white h-fit ${iconColor}`}>
                                                {isLegacy ? (
                                                    <FileText size={18} />
                                                ) : isCorrect ? (
                                                    <Check size={18} />
                                                ) : (
                                                    <X size={18} />
                                                )}
                                            </div>

                                            <div className="flex-1 min-w-0">
                                                {/* Pertanyaan */}
                                                <p className="font-bold text-[#2e1a47] mb-3 leading-snug">
                                                    {idx + 1}. {item.pertanyaan}
                                                </p>

                                                {/* Jawaban Section */}
                                                <div className="space-y-2 text-sm mb-3">
                                                    {/* Untuk data BARU: tampilkan jawaban siswa */}
                                                    {!isLegacy && (
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <span className="text-gray-500">Jawaban Kamu:</span>
                                                            <span className={`font-bold ${isCorrect ? 'text-green-700' : 'text-red-700'}`}>
                                                                {item.userAnswer}
                                                            </span>
                                                        </div>
                                                    )}

                                                    {/* Untuk data LAMA: Jawaban Kamu TIDAK DITAMPILKAN (sesuai request) */}

                                                    {/* Jawaban Benar - Tampil untuk data LAMA atau jika kesempatan habis */}
                                                    {(isLegacy || (showCorrectAnswers && !isCorrect)) && item.correctAnswer && (
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <span className="text-gray-500">Jawaban Benar:</span>
                                                            <span className="font-bold text-green-700">
                                                                {item.correctAnswer}
                                                            </span>
                                                        </div>
                                                    )}
                                                </div>

                                                {/* Feedback */}
                                                <div className="bg-white/60 p-3 rounded-lg border border-dashed border-gray-300 text-sm">
                                                    <span className="font-bold text-gray-400 text-[10px] uppercase tracking-wider block mb-1">
                                                        Penjelasan
                                                    </span>
                                                    <span className="text-gray-700 italic">
                                                        "{item.feedbackMessage}"
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )
                    }
                </div>

                {/* Footer */}
                <div className="border-t border-gray-100 p-4 bg-gray-50">
                    <button
                        onClick={onClose}
                        className="w-full py-3 bg-[#652f8e] text-white rounded-xl font-bold hover:bg-[#502570] transition"
                    >
                        Tutup Review
                    </button>
                </div>
            </div>
        </div>
    );
}
