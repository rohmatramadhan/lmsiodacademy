import React from 'react';
import { Award, RefreshCw, Check, X, FileText, ArrowRight, ClipboardCheck } from 'lucide-react';

export default function AssessmentResult({ resultData, currentModule, onTryAgain, onBackToDashboard }) {
    const [showScrollTop, setShowScrollTop] = React.useState(false);

    React.useEffect(() => {
        const handleScroll = () => setShowScrollTop(window.scrollY > 300);
        window.addEventListener('scroll', handleScroll);
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    const scrollToTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });

    // Deteksi tipe modul dari currentModule
    const tipeLower = String(currentModule?.Tipe || currentModule?.tipe || '').toLowerCase();
    const isPretest  = tipeLower.includes('pretest');
    const isPosttest = tipeLower.includes('posttest');
    const hasKKM     = Number(resultData.kkm) > 0;

    // Header config berbeda per tipe
    const headerConfig = (() => {
        if (isPretest) {
            return {
                gradient: 'from-blue-400 to-indigo-500',
                icon: <ClipboardCheck size={64} className="drop-shadow-md" />,
                title: 'Pretest Selesai! 📝',
                subtitle: 'Terima kasih! Hasil pretest kamu sudah tercatat. Silakan lanjutkan ke materi pembelajaran.'
            };
        }
        if (resultData.isPassed) {
            return {
                gradient: 'from-green-400 to-green-600',
                icon: <Award size={64} className="drop-shadow-md" />,
                title: isPosttest ? 'Posttest Lulus! 🎉' : 'Kompetensi Tercapai! 🎉',
                subtitle: 'Luar biasa! Kamu telah menguasai materi ini. Silakan lanjut ke modul berikutnya.'
            };
        }
        return {
            gradient: 'from-yellow-400 to-orange-400',
            icon: <RefreshCw size={64} className="drop-shadow-md" />,
            title: 'Belum Mencapai Nilai Minimal 💪',
            subtitle: 'Jangan menyerah! Pelajari lagi materinya, lalu coba kerjakan ulang kuis ini.'
        };
    })();

    return (
        <div className="flex flex-col items-center justify-start p-6 md:p-8 min-h-screen bg-[#fdfaff] animate-fade-in relative">
            <div className="bg-white rounded-3xl shadow-xl w-full max-w-3xl overflow-hidden text-center relative border border-[#f3eafa] mb-12">

                {/* 1. Header */}
                <div className={`h-40 flex items-center justify-center text-white relative overflow-hidden bg-gradient-to-br ${headerConfig.gradient}`}>
                    <div className="absolute inset-0 opacity-10 bg-[url('https://www.transparenttextures.com/patterns/cubes.png')]"></div>
                    <div className="relative z-10 p-4 rounded-full bg-white/20 backdrop-blur-md shadow-inner">
                        {headerConfig.icon}
                    </div>
                </div>

                {/* 2. Isi Detail Nilai */}
                <div className="p-8 -mt-10 relative z-20">

                    {/* Kotak Nilai */}
                    <div className="bg-white rounded-2xl shadow-[0_10px_40px_-10px_rgba(0,0,0,0.1)] p-6 mb-8 border border-gray-50 mx-auto max-w-xs">
                        <p className="text-[#6b5b7b] text-xs font-bold tracking-widest uppercase mb-2">
                            {isPretest ? 'Skor Pretest Kamu' : 'Kamu Mendapatkan Nilai'}
                        </p>
                        <h1 className="text-6xl font-black text-[#2e1a47] mb-3 tracking-tighter">{resultData.score}</h1>

                        {/* Badge: hanya tampil KKM jika bukan Pretest dan KKM > 0 */}
                        {!isPretest && hasKKM && (
                            <div className={`inline-block px-3 py-1 rounded-full text-xs font-bold ${
                                resultData.isPassed
                                    ? 'bg-green-100 text-green-700'
                                    : 'bg-red-100 text-red-700'
                            }`}>
                                KKM {resultData.kkm} — {resultData.isPassed ? '✓ Lulus' : '✗ Belum Lulus'}
                            </div>
                        )}

                        {/* Pretest: label netral tanpa KKM */}
                        {isPretest && (
                            <div className="inline-block px-3 py-1 rounded-full bg-blue-100 text-blue-700 text-xs font-bold">
                                Pretest · Tidak Ada KKM
                            </div>
                        )}
                    </div>

                    {/* Pesan Status */}
                    <h2 className="text-2xl font-bold text-[#2e1a47] mb-2">{headerConfig.title}</h2>
                    <p className="text-[#6b5b7b] mb-8 text-base max-w-md mx-auto leading-relaxed">{headerConfig.subtitle}</p>

                    {/* Tombol Aksi */}
                    <div className="space-y-3 mb-12">
                        {/* "Kerjakan Lagi" hanya untuk modul yang belum lulus & BUKAN Pretest */}
                        {!isPretest && !resultData.isPassed && (
                            <button
                                onClick={onTryAgain}
                                className="w-full py-3.5 bg-[#ffc107] text-[#2e1a47] rounded-xl font-bold hover:bg-[#ffcd38] transition-all flex items-center justify-center gap-2"
                            >
                                Kerjakan Lagi
                            </button>
                        )}

                        <button
                            onClick={onBackToDashboard}
                            className="w-full py-3.5 rounded-xl font-bold border-2 border-[#e6dceb] text-[#6b5b7b] hover:bg-[#fdfaff] hover:border-[#d1c4d6] transition flex items-center justify-center gap-2"
                        >
                            Kembali ke Dashboard
                        </button>
                    </div>

                    {/* 3. Rekap Jawaban */}
                    <div className="text-left border-t border-gray-100 pt-8">
                        <h3 className="font-bold text-[#2e1a47] mb-6 flex items-center gap-2 text-lg">
                            <FileText size={24} className="text-[#652f8e]" />
                            Rekap Jawaban dan Feedback
                        </h3>
                        <div className="space-y-4">
                            {resultData.reviewData && resultData.reviewData.length > 0 ? (
                                resultData.reviewData.map((item, idx) => {
                                    const isCorrect = item.isCorrect;
                                    return (
                                        <div key={idx} className={`p-5 rounded-2xl border transition-all hover:shadow-sm ${
                                            isCorrect ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'
                                        }`}>
                                            <div className="flex gap-4">
                                                <div className={`flex-shrink-0 mt-1 p-1 rounded-full bg-white/50 h-fit ${
                                                    isCorrect ? 'text-green-600' : 'text-red-600'
                                                }`}>
                                                    {isCorrect ? <Check size={20} /> : <X size={20} />}
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <p className="font-bold text-[#2e1a47] mb-2 leading-snug">
                                                        {idx + 1}. {item.pertanyaan}
                                                    </p>
                                                    <div className="text-sm mb-3 text-gray-500">
                                                        Jawaban Kamu:{' '}
                                                        <span className={`font-bold ${isCorrect ? 'text-green-700' : 'text-red-700'}`}>
                                                            {item.userAnswer}
                                                        </span>
                                                    </div>
                                                    <div className="bg-white/60 p-3 rounded-lg border border-dashed border-gray-300 text-sm">
                                                        <span className="font-bold text-gray-400 text-[10px] uppercase tracking-wider block mb-1">
                                                            Penjelasan
                                                        </span>
                                                        <span className="text-gray-700 italic">"{item.feedbackMessage}"</span>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })
                            ) : (
                                <p className="text-center text-gray-400 italic">Tidak ada detail review tersedia.</p>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* SCROLL TO TOP */}
            {showScrollTop && (
                <button
                    onClick={scrollToTop}
                    className="fixed bottom-8 right-8 p-3 bg-[#652f8e] text-white rounded-full shadow-lg hover:bg-[#502570] transition-all animate-bounce z-50 opacity-90 hover:opacity-100"
                    title="Kembali ke Atas"
                >
                    <ArrowRight size={24} className="-rotate-90" />
                </button>
            )}
        </div>
    );
}
