import React, { useState, useEffect } from 'react';
import Modal from '../common/Modal';

// Fungsi bantu untuk format waktu (Detik -> MM:SS)
const formatTime = (seconds) => {
    if (seconds <= 0) return "00:00";
    const m = Math.floor(seconds / 60).toString().padStart(2, '0');
    const s = (seconds % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
};

export default function QuizRunner({ questions, duration, onFinish, onCancel }) {
    // STATE
    const [currentQIndex, setCurrentQIndex] = useState(0); 
    const [userAnswers, setUserAnswers] = useState({}); 
    const [timeLeft, setTimeLeft] = useState(duration);

    // MODAL STATE
    const [popup, setPopup] = useState({
        isOpen: false,
        type: 'alert',
        title: '',
        message: '',
        onConfirm: () => { },
        onCancel: () => { }
    });

    // EFEK: Timer Hitung Mundur Sederhana
    useEffect(() => {
        if (timeLeft <= 0) {
            handleTimeOut();
            return;
        }

        const timerId = setInterval(() => {
            setTimeLeft(prev => prev - 1);
        }, 1000);

        return () => clearInterval(timerId);
    }, [timeLeft]);

    // FUNGSI: Saat waktu habis
    const handleTimeOut = () => {
        setPopup({
            isOpen: true,
            type: 'alert',
            title: 'Waktu Habis!',
            message: 'Waktu pengerjaan Kamu telah habis. Jawaban akan otomatis dikirim.',
            confirmText: 'Kirim Jawaban',
            onConfirm: () => {
                setPopup(prev => ({ ...prev, isOpen: false }));
                onFinish(userAnswers);
            },
            onCancel: () => {
                setPopup(prev => ({ ...prev, isOpen: false }));
                onFinish(userAnswers);
            }
        });
    };

    // FUNGSI: Memilih Jawaban
    const handleAnswer = (questionId, optionKey) => {
        setUserAnswers(prev => ({
            ...prev,
            [questionId]: optionKey
        }));
    };

    // HELPER: VALIDATE & SUBMIT
    const handleTrySubmit = () => {
        const missing = [];
        questions.forEach((q, idx) => {
            if (!userAnswers[q.Soal_ID]) {
                missing.push(idx + 1);
            }
        });

        if (missing.length > 0) {
            setPopup({
                isOpen: true,
                type: 'alert',
                title: 'Jawaban Belum Lengkap',
                message: `Soal no ${missing.join(", ")} belum kamu jawab! Mohon lengkapi sebelum mengirim.`,
                onConfirm: () => {
                    setPopup(prev => ({ ...prev, isOpen: false }));
                    setCurrentQIndex(missing[0] - 1);
                },
                onCancel: () => setPopup(prev => ({ ...prev, isOpen: false }))
            });
            return;
        }

        setPopup({
            isOpen: true,
            type: 'confirm',
            title: 'Kirim Jawaban?',
            message: 'Pastikan semua jawaban sudah benar. Kamu tidak bisa mengubahnya setelah dikirim.',
            confirmText: 'Ya, Kirim',
            cancelText: 'Periksa Lagi',
            onConfirm: () => {
                setPopup(prev => ({ ...prev, isOpen: false }));
                onFinish(userAnswers);
            },
            onCancel: () => setPopup(prev => ({ ...prev, isOpen: false }))
        });
    };

    const currentQuestion = questions?.[currentQIndex];
    if (!currentQuestion) return null;

    const currentOpsi = Array.isArray(currentQuestion.Opsi) ? currentQuestion.Opsi : [];

    return (
        <div className="fixed inset-0 z-[100] overflow-y-auto flex flex-col bg-slate-50 h-screen animate-fade-in" style={{ height: '100dvh' }}>
            {/* 1. HEADER */}
            <div className="sticky top-0 z-50 shadow-md">
                <div className="bg-[#2e1a47] text-white p-4">
                    <div className="max-w-3xl mx-auto flex justify-between items-center">
                        <button 
                            onClick={onCancel}
                            className="text-xs bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg transition flex items-center gap-2"
                        >
                            <span>✕</span> Keluar
                        </button>
                        
                        <div className={`font-mono text-xl font-bold ${timeLeft < 60 ? 'text-red-500 animate-pulse' : 'text-[#ffc107]'}`}>
                            {formatTime(timeLeft)}
                        </div>

                        <div className="text-sm opacity-80">
                            {currentQIndex + 1} / {questions.length}
                        </div>
                    </div>
                </div>
                <div className="w-full bg-[#f3eafa] h-1.5">
                    <div
                        className="bg-[#652f8e] h-1.5 transition-all duration-300"
                        style={{ width: `${((currentQIndex + 1) / questions.length) * 100}%` }}
                    ></div>
                </div>
            </div>

            {/* 2. AREA SOAL */}
            <div className="flex-1 max-w-3xl mx-auto w-full p-6 pb-24 flex flex-col">
                <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100 min-h-[300px]">
                    <h2 className="text-base md:text-lg font-bold text-[#2e1a47] mb-6 leading-relaxed whitespace-pre-wrap">
                        {currentQuestion.Pertanyaan}
                    </h2>

                    <div className="space-y-3">
                        {currentOpsi.map((opt, idx) => {
                            const isSelected = userAnswers[currentQuestion.Soal_ID] === opt.key;
                            return (
                                <button
                                    key={idx}
                                    onClick={() => handleAnswer(currentQuestion.Soal_ID, opt.key)}
                                    className={`w-full text-left p-3.5 rounded-xl border-2 transition-all flex items-center gap-4 group 
                                        ${isSelected
                                            ? 'border-[#652f8e] bg-[#f3eafa] shadow-sm'
                                            : 'border-gray-100 hover:border-gray-200 hover:bg-gray-50'
                                        }`}
                                >
                                    <div className={`w-8 h-8 rounded-full border-2 flex items-center justify-center text-xs font-bold transition-colors
                                        ${isSelected ? 'bg-[#652f8e] border-[#652f8e] text-white' : 'bg-white border-gray-200 text-gray-400 group-hover:border-gray-300'}`}>
                                        {opt.key}
                                    </div>
                                    <span className={`flex-1 font-medium text-sm md:text-base ${isSelected ? 'text-[#652f8e]' : 'text-gray-700'}`}>
                                        {opt.text}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* 3. FOOTER */}
            <div className="p-4 border-t border-[#f3eafa] bg-white text-center sticky bottom-0 z-50">
                <div className="max-w-3xl mx-auto flex justify-between gap-4">
                    <button
                        onClick={() => setCurrentQIndex(prev => Math.max(0, prev - 1))}
                        disabled={currentQIndex === 0}
                        className="px-6 py-2.5 rounded-xl font-bold text-[#6b5b7b] bg-slate-50 disabled:opacity-30 hover:bg-slate-100 transition"
                    >
                        Sebelumnya
                    </button>

                    {currentQIndex < questions.length - 1 ? (
                        <button
                            onClick={() => setCurrentQIndex(prev => prev + 1)}
                            className="px-8 py-2.5 bg-[#2e1a47] text-white rounded-xl font-bold hover:bg-[#432360] transition shadow-md"
                        >
                            Berikutnya
                        </button>
                    ) : (
                        <button
                            onClick={handleTrySubmit}
                            className="px-8 py-2.5 bg-[#652f8e] text-white rounded-xl font-bold hover:bg-[#7a3eae] transition shadow-md"
                        >
                            Selesai & Kirim
                        </button>
                    )}
                </div>
            </div>

            <Modal
                isOpen={popup.isOpen}
                type={popup.type}
                title={popup.title}
                message={popup.message}
                onConfirm={popup.onConfirm}
                onCancel={popup.onCancel}
                confirmText={popup.confirmText}
                cancelText={popup.cancelText}
            />
        </div>
    );
}
