import React, { useState, useEffect } from 'react';

// Fungsi bantu untuk format waktu (Detik -> MM:SS)
const formatTime = (seconds) => {
    const m = Math.floor(seconds / 60).toString().padStart(2, '0');
    const s = (seconds % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
};

import Modal from '../common/Modal'; // Import Modal

export default function QuizRunner({ moduleData, questions, duration, onFinish, onCancel }) {
    // STATE: Data yang berubah-ubah saat kuis berjalan
    const [currentQIndex, setCurrentQIndex] = useState(0); // Nomor soal yang aktif (mulai dari 0)
    const [userAnswers, setUserAnswers] = useState({}); // Jawaban yang dipilih user
    const [timeLeft, setTimeLeft] = useState(duration); // Sisa waktu dalam detik

    // MODAL STATE
    const [popup, setPopup] = useState({
        isOpen: false,
        type: 'alert',
        title: '',
        message: '',
        onConfirm: () => { },
        onCancel: () => { }
    });

    // EFEK: Restore Progress on Mount
    useEffect(() => {
        const key = `quiz_progress_${moduleData.ID}`;
        const saved = localStorage.getItem(key);
        if (saved) {
            try {
                const parsed = JSON.parse(saved);
                setCurrentQIndex(parsed.index || 0);
                setUserAnswers(parsed.answers || {});
                if (parsed.timeLeft) setTimeLeft(parsed.timeLeft);
            } catch (e) {
                console.error("Failed to restore progress");
            }
        }
    }, [moduleData.ID]);

    // EFEK: Save Progress on Change
    useEffect(() => {
        const key = `quiz_progress_${moduleData.ID}`;
        const data = {
            index: currentQIndex,
            answers: userAnswers,
            timeLeft: timeLeft
        };
        // Save to local storage
        localStorage.setItem(key, JSON.stringify(data));
    }, [currentQIndex, userAnswers, timeLeft, moduleData.ID]); // Updates every second due to timeLeft, effectively saving continuously.

    // EFEK: Timer Mundur
    useEffect(() => {
        // Jika waktu masih ada (>0), kurangi 1 detik setiap 1000 milidetik
        if (timeLeft > 0) {
            const timerId = setInterval(() => {
                setTimeLeft((prev) => {
                    if (prev <= 1) {
                        clearInterval(timerId); // Stop timer
                        handleTimeOut(); // Waktu habis!
                        return 0;
                    }
                    return prev - 1;
                });
            }, 1000);
            return () => clearInterval(timerId); // Bersihkan timer saat komponen hilang
        }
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
                // Force submit even on cancel/close
                setPopup(prev => ({ ...prev, isOpen: false }));
                onFinish(userAnswers);
            }
        });
    };

    // FUNGSI: Memilih Jawaban
    const handleAnswer = (questionId, optionKey) => {
        setUserAnswers(prev => ({
            ...prev,
            [questionId]: optionKey // Simpan jawaban: ID Soal -> Pilihan (A, B, C, D)
        }));
    };

    // HELPER: VALIDATE & SUBMIT
    const handleTrySubmit = () => {
        // VALIDATION: Check for unanswered questions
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
                    setCurrentQIndex(missing[0] - 1); // Redirect
                },
                onCancel: () => setPopup(prev => ({ ...prev, isOpen: false }))
            });
            return;
        }

        // CONFIRMATION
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

    // Data Soal saat ini
    const currentQuestion = questions[currentQIndex];

    return (
        <div className="fixed inset-0 z-[100] overflow-y-auto flex flex-col bg-slate-50 h-screen animate-fade-in">
            {/* 1. HEADER (Sticky di atas) */}
            <div className="sticky top-0 z-50 shadow-md">
                <div className="bg-[#2e1a47] text-white p-4">
                    <div className="max-w-3xl mx-auto flex justify-between items-center">
                        <div className="text-sm opacity-80">
                            Soal {currentQIndex + 1} / {questions.length}
                        </div>
                        {/* Timer: Warna merah jika sisa < 1 menit */}
                        <div className={`font-mono text-xl font-bold ${timeLeft < 60 ? 'text-red-500 animate-pulse' : 'text-[#ffc107]'}`}>
                            {formatTime(timeLeft)}
                        </div>
                    </div>
                </div>
                {/* Progress Bar Ungu */}
                <div className="w-full bg-[#f3eafa] h-2">
                    <div
                        className="bg-[#652f8e] h-2 transition-all duration-300"
                        style={{ width: `${((currentQIndex + 1) / questions.length) * 100}%` }}
                    ></div>
                </div>
            </div>

            {/* 2. AREA SOAL (Tengah) */}
            <div className="flex-1 max-w-3xl mx-auto w-full p-6 pb-24 flex flex-col justify-center">
                {/* Pertanyaan */}
                <h2 className="text-base md:text-lg font-bold text-[#2e1a47] mb-6 leading-relaxed whitespace-pre-wrap">
                    {currentQuestion.Pertanyaan}
                </h2>

                {/* Pilihan Jawaban */}
                <div className="space-y-3">
                    {currentQuestion.Opsi.map((opt, idx) => {
                        const isSelected = userAnswers[currentQuestion.Soal_ID] === opt.key;
                        return (
                            <button
                                key={idx}
                                onClick={() => handleAnswer(currentQuestion.Soal_ID, opt.key)}
                                className={`w-full text-left p-3 rounded-xl border-2 transition-all flex items-center gap-4 group 
                                    ${isSelected
                                        ? 'border-[#652f8e] bg-[#f3eafa] shadow-md'
                                        : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                                    }`}
                            >
                                {/* Huruf A/B/C/D */}
                                <div className={`w-8 h-8 rounded-full border-2 flex items-center justify-center text-xs font-bold transition-colors
                                    ${isSelected ? 'bg-[#652f8e] border-[#652f8e] text-white' : 'bg-white border-gray-300 text-gray-500 group-hover:border-gray-400'}`}>
                                    {String.fromCharCode(65 + idx)}
                                </div>
                                {/* Teks Jawaban */}
                                <span className={`flex-1 font-medium text-sm md:text-base ${isSelected ? 'text-[#652f8e]' : 'text-gray-700'}`}>
                                    {opt.text}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* 3. FOOTER (Tombol Navigasi) */}
            <div className="p-4 border-t border-[#f3eafa] bg-white text-center sticky bottom-0 z-50 shadow-[0_-5px_15px_rgba(0,0,0,0.05)]">
                <div className="max-w-3xl mx-auto flex justify-between gap-4">
                    {/* Tombol Kembali (Disabled di soal pertama) */}
                    <button
                        onClick={() => setCurrentQIndex(prev => Math.max(0, prev - 1))}
                        disabled={currentQIndex === 0}
                        className="px-6 py-2.5 rounded-xl font-bold text-[#6b5b7b] bg-slate-100 disabled:opacity-50 hover:bg-slate-200 transition"
                    >
                        Kembali
                    </button>

                    {/* Tombol Lanjut / Selesai */}
                    {currentQIndex < questions.length - 1 ? (
                        <button
                            onClick={() => setCurrentQIndex(prev => prev + 1)}
                            className="px-8 py-2.5 bg-[#2e1a47] text-white rounded-xl font-bold hover:bg-[#432360] transition shadow-lg"
                        >
                            Lanjut
                        </button>
                    ) : (
                        <button
                            onClick={handleTrySubmit}
                            className="px-8 py-2.5 bg-[#652f8e] text-white rounded-xl font-bold hover:bg-[#7a3eae] transition shadow-lg flex items-center gap-2"
                        >
                            Selesai dan Kirim
                        </button>
                    )}
                </div>
            </div>

            {/* MODAL */}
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
