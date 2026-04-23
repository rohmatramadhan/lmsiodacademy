import React from 'react';
import { Award, RefreshCw, Check, X, FileText, ArrowRight } from 'lucide-react';

export default function AssessmentResult({ resultData, currentModule, onTryAgain, onBackToDashboard }) {
    // resultData berisi: score, isPassed, kkm, reviewData (list jawaban benar/salah + feedback)

    // Scroll To Top Logic
    const [showScrollTop, setShowScrollTop] = React.useState(false);

    React.useEffect(() => {
        const handleScroll = () => {
            if (window.scrollY > 300) {
                setShowScrollTop(true);
            } else {
                setShowScrollTop(false);
            }
        };

        window.addEventListener('scroll', handleScroll);
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    const scrollToTop = () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    return (
        <div className="flex flex-col items-center justify-start p-6 md:p-8 min-h-screen bg-[#fdfaff] animate-fade-in relative">
            <div className="bg-white rounded-3xl shadow-xl w-full max-w-3xl overflow-hidden text-center relative border border-[#f3eafa] mb-12">

                {/* 1. Header Hasil (Warna Hijau jika Lulus, Kuning jika Belum) */}
                <div className={`h-40 flex items-center justify-center text-white relative overflow-hidden
                    ${resultData.isPassed ? 'bg-gradient-to-br from-green-400 to-green-600' : 'bg-gradient-to-br from-yellow-400 to-orange-400'}`}>

                    {/* Background Pattern Overlay */}
                    <div className="absolute inset-0 opacity-10 bg-[url('https://www.transparenttextures.com/patterns/cubes.png')]"></div>

                    <div className={`relative z-10 p-4 rounded-full bg-white/20 backdrop-blur-md shadow-inner`}>
                        {resultData.isPassed ? <Award size={64} className="drop-shadow-md" /> : <RefreshCw size={64} className="drop-shadow-md" />}
                    </div>
                </div>

                {/* 2. Isi Detail Nilai */}
                <div className="p-8 -mt-10 relative z-20">
                    {/* Kotak Nilai */}
                    <div className="bg-white rounded-2xl shadow-[0_10px_40px_-10px_rgba(0,0,0,0.1)] p-6 mb-8 border border-gray-50 mx-auto max-w-xs">
                        <p className="text-[#6b5b7b] text-xs font-bold tracking-widest uppercase mb-2">Kamu Mendapatkan Nilai</p>
                        <h1 className="text-6xl font-black text-[#2e1a47] mb-2 tracking-tighter">{resultData.score}</h1>
                        <div className="inline-block px-3 py-1 rounded-full bg-gray-100 text-xs font-bold text-gray-500">
                            KKM Minimal: {resultData.kkm}
                        </div>
                    </div>

                    {/* Pesan Status */}
                    <h2 className="text-2xl font-bold text-[#2e1a47] mb-2">
                        {resultData.isPassed ? 'Kompetensi Tercapai! 🎉' : 'Belum Mencapai Nilai Minimal 💪'}
                    </h2>
                    <p className="text-[#6b5b7b] mb-8 text-base max-w-md mx-auto leading-relaxed">
                        {resultData.isPassed
                            ? 'Luar biasa! Kamu telah menguasai materi ini. Silakan lanjut ke modul berikutnya.'
                            : 'Jangan menyerah! Pelajari lagi materinya, lalu coba kerjakan ulang kuis ini.'}
                    </p>

                    {/* Tombol Aksi Utama */}
                    <div className="space-y-3 mb-12">
                        {/* Tombol Coba Lagi (Hanya jika belum lulus / ingin perbaikan) */}
                        {!resultData.isPassed && (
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

                    {/* 3. Rekap Jawaban (Review) */}
                    <div className="text-left border-t border-gray-100 pt-8">
                        <h3 className="font-bold text-[#2e1a47] mb-6 flex items-center gap-2 text-lg">
                            <FileText size={24} className="text-[#652f8e]" />
                            Rekap Jawaban dan Feedback
                        </h3>

                        <div className="space-y-4">
                            {resultData.reviewData && resultData.reviewData.length > 0 ? (
                                resultData.reviewData.map((item, idx) => {
                                    // Style dinamis berdasarkan Benar/Salah
                                    const isCorrect = item.isCorrect;
                                    const bgClass = isCorrect ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200';
                                    const iconColor = isCorrect ? 'text-green-600' : 'text-red-600';

                                    return (
                                        <div key={idx} className={`p-5 rounded-2xl border ${bgClass} transition-all hover:shadow-sm`}>
                                            <div className="flex gap-4">
                                                {/* Ikon Check/X */}
                                                <div className={`flex-shrink-0 mt-1 p-1 rounded-full bg-white/50 h-fit ${iconColor}`}>
                                                    {isCorrect ? <Check size={20} /> : <X size={20} />}
                                                </div>

                                                <div className="flex-1 min-w-0">
                                                    <p className="font-bold text-[#2e1a47] mb-2 leading-snug">
                                                        {idx + 1}. {item.pertanyaan}
                                                    </p>

                                                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-6 text-sm mb-3">
                                                        <span className="text-gray-500">
                                                            Jawaban Kamu: <span className={`font-bold ${isCorrect ? 'text-green-700' : 'text-red-700'}`}>{item.userAnswer}</span>
                                                        </span>
                                                    </div>

                                                    {/* Kotak Feedback */}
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
                                })
                            ) : (
                                <p className="text-center text-gray-400 italic">Tidak ada detail review tersedia.</p>
                            )}
                        </div>
                    </div>

                </div>
            </div>

            {/* SCROLL TO TOP BUTTON */}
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
