import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { assessmentService } from '../services/assessmentService';
import { runSeed } from '../utils/seedDatabase'; // TEMP SEED
import { useAuth } from '../hooks/useAuth';
import ModuleCard from './assessment/ModuleCard';
import QuizRunner from './assessment/QuizRunner';      // IMPORT BARU
import AssessmentResult from './assessment/AssessmentResult'; // IMPORT BARU
import { Layers, Award, RefreshCw, AlertCircle } from 'lucide-react';

import Modal from './common/Modal'; // IMPORT MODAL

export default function AssessmentView() {
    const { user, loading: authLoading } = useAuth();
    const [searchParams, setSearchParams] = useSearchParams();

    // VIEW STATE: 'dashboard' | 'quiz' | 'result'
    const [view, setView] = useState('loading');

    // MODAL STATE
    const [popup, setPopup] = useState({
        isOpen: false,
        type: 'alert',
        title: '',
        message: '',
        onConfirm: () => { },
        onCancel: () => { }
    });

    // DATA STATE
    const [modules, setModules] = useState([]);
    const [stats, setStats] = useState({});

    // QUIZ STATE
    const [currentModule, setCurrentModule] = useState(null); // Modul yang sedang dikerjakan
    const [quizData, setQuizData] = useState(null);           // Soal & Durasi
    const [resultData, setResultData] = useState(null);       // Hasil Kuis (Score, Passed, dll)

    const [loading, setLoading] = useState(true);

    // Initial Data Fetch
    useEffect(() => {
        if (!authLoading) {
            loadDashboardData();
        }
    }, [authLoading]);

    // Load Data Dashboard (User, Modules, Stats)
    const loadDashboardData = async () => {
        setLoading(true);
        try {
            // Check if user exists, otherwise fail gracefully
            if (!user?.redeemCode) {
                console.warn("User context missing redeemCode", user);
            }
            const res = await assessmentService.login(user?.redeemCode);
            if (res.status === 'success') {
                setModules(res.modules);
                setStats(res.stats);

                // FIX: Only switch to dashboard if we are in loading or dashboard view. 
                // Don't overwrite 'quiz' view if restored from session!
                setView(prev => {
                    if (prev === 'quiz') return 'quiz';

                    // If going to dashboard, clear URL params (make it clean)
                    setSearchParams({});
                    return 'dashboard';
                });

            } else {
                alert("Gagal memuat data: " + res.message);
            }
        } catch (error) {
            console.error("Error loading assessment data:", error);
            alert("Terjadi kesalahan koneksi.");
        } finally {
            setLoading(false);
        }
    };

    // --- LOGIC: Organize Modules (Pre, Competencies, Post) ---
    const organizedModules = useMemo(() => {
        if (!modules || modules.length === 0) return { pre: [], post: [], competencies: {} };

        const pre = [];
        const post = [];
        const competencies = {};

        modules.forEach(mod => {
            const type = (mod.Tipe || '').toLowerCase();
            if (type.includes('pretest')) {
                pre.push(mod);
            } else if (type.includes('posttest')) {
                post.push(mod);
            } else {
                const key = mod.ID_Kompetensi || 'General';
                if (!competencies[key]) {
                    let cleanTitle = mod.Topik || `Kompetensi ${key}`;
                    cleanTitle = cleanTitle.replace(/\s*[-â€“]\s*(Knowledge|Skill|Pengetahuan|Keterampilan|Teori|Praktek).*$/i, '').trim();

                    competencies[key] = { id: key, title: cleanTitle, items: [] };
                }
                competencies[key].items.push(mod);
            }
        });
        return { pre, post, competencies };
    }, [modules]);

    // 0. RESTORE SESSION ON LOAD
    useEffect(() => {
        const savedSession = localStorage.getItem('assessment_active_session');
        if (savedSession) {
            try {
                const parsed = JSON.parse(savedSession);
                // Validasi sederhana (expiry 24 jam?)
                // if (Date.now() - parsed.timestamp > 86400000) ...

                setCurrentModule(parsed.module);
                setQuizData(parsed.quiz);
                setView('quiz');

                // SYNC URL
                setSearchParams({ action: 'quiz', mid: parsed.module.ID });

                console.log("RESTORED QUIZ SESSION");
            } catch (error) {
                console.error("Failed to restore session", error);
                localStorage.removeItem('assessment_active_session');
            }
        }
    }, []);

    // 1. MEMULAI KUIS (Klik tombol di ModuleCard)
    const handleInitQuiz = (module) => {
        if (module.status === 'LOCKED') return;

        // SECURITY CHECK
        if (module.remaining <= 0) {
            setPopup({
                isOpen: true,
                type: 'alert',
                title: 'Kuota Habis',
                message: 'Kuota percobaan Kamu untuk modul ini telah habis.',
                onConfirm: () => setPopup(prev => ({ ...prev, isOpen: false })),
                onCancel: () => setPopup(prev => ({ ...prev, isOpen: false }))
            });
            return;
        }

        // CONFIRMATION POPUP
        setPopup({
            isOpen: true,
            type: 'confirm',
            title: 'Mulai Kuis?', // Reverted Title
            message: `Apakah Kamu siap mengerjakan Evaluasi Kompetensi Keahlian ini?\n\nKamu punya ${module.remaining} kesempatan lagi.`,
            confirmText: 'Mulai Sekarang',
            onConfirm: () => {
                setPopup(prev => ({ ...prev, isOpen: false }));
                executeStartQuiz(module);
            },
            onCancel: () => setPopup(prev => ({ ...prev, isOpen: false }))
        });
    };

    // ACTUAL START LOGIC
    const executeStartQuiz = async (module) => {
        setLoading(true);
        try {
            const params = {
                idKompetensi: module.ID_Kompetensi,
                tipeSoal: module.Tipe,
                kodeBasis: module.Kode_Basis
            };
            console.log("DEBUG: Requesting Quiz with:", params);

            // Ambil Soal dari Service
            const res = await assessmentService.getQuiz(params);

            if (res.status === 'success') {
                setCurrentModule(module);
                setQuizData({ questions: res.questions, duration: res.duration });
                setView('quiz'); // Pindah ke tampilan Kuis

                // SAVE SESSION
                localStorage.setItem('assessment_active_session', JSON.stringify({
                    module: module,
                    quiz: { questions: res.questions, duration: res.duration },
                    timestamp: Date.now()
                }));

                // UPDATE URL
                setSearchParams({ action: 'quiz', mid: module.ID });

                window.scrollTo(0, 0);
            } else {
                setPopup({
                    isOpen: true,
                    type: 'alert',
                    title: 'Gagal Memuat',
                    message: res.message,
                    onConfirm: () => setPopup(prev => ({ ...prev, isOpen: false })),
                    onCancel: () => setPopup(prev => ({ ...prev, isOpen: false }))
                });
            }
        } catch (error) {
            console.error("Error starting quiz:", error);
            setPopup({
                isOpen: true,
                type: 'alert',
                title: 'Error',
                message: 'Gagal memulai kuis. Cek koneksi internet Kamu.',
                onConfirm: () => setPopup(prev => ({ ...prev, isOpen: false })),
                onCancel: () => setPopup(prev => ({ ...prev, isOpen: false }))
            });
        } finally {
            setLoading(false);
        }
    };

    // 2. SUBMIT JAWABAN (Dari QuizRunner)
    const handleSubmitQuiz = async (userAnswers) => {
        setLoading(true);
        try {
            const res = await assessmentService.submitQuiz({
                userAnswers: userAnswers,   // FIX: Rename to userAnswers
                questions: quizData.questions, // FIX: ADD THIS! Service needs it to grade.
                idKompetensi: currentModule.ID_Kompetensi,
                tipeSoal: currentModule.Tipe,
                kodeBasis: currentModule.Kode_Basis,
                kodeKelas: user.Kode_Kelas || user.kodeKelas || user.classCode || "-",
                nama: user.Nama || user.nama || "Siswa",
                moduleId: currentModule.ID,
                kodeRedeem: user.Kode_Redeem || user.redeemCode, // Fallback to raw field
                kkm: currentModule.KKM,
                // Data user tambahan bisa diambil dari context/state user jika perlu
            });

            if (res.status === 'success') {
                setResultData(res);
                setView('result'); // Pindah ke tampilan Hasil

                // UPDATE URL
                setSearchParams({ action: 'result' });

                // CLEAR SESSIONS
                localStorage.removeItem('assessment_active_session');
                localStorage.removeItem(`quiz_progress_${currentModule.ID}`); // Clear Runner progress too

                window.scrollTo(0, 0);

                // Update data dashboard di background supaya saat kembali datanya fresh
                // (Optional optimization: bisa dilakukan saat tombol Kembali ditekan)
            } else {
                alert("Gagal mengirim jawaban: " + res.message);

                // Note: Jangan clear session dulu kalau gagal, biar user bisa retry submit?
                // Tapi kalau balik dashboard, clear.
                loadDashboardData();
                localStorage.removeItem('assessment_active_session');
            }
        } catch (error) {
            console.error("Error submitting quiz:", error);
            alert("Terjadi kesalahan saat kirim jawaban.");
        } finally {
            setLoading(false);
        }
    };

    // 3. SELESAI / KEMBALI KE DASHBOARD
    const handleBackToDashboard = () => {
        loadDashboardData(); // Refresh data biar status modul terupdate (misal jadi DONE)
    };

    // RENDER: LOADING
    if (loading) {
        return (
            <div className="h-64 flex flex-col items-center justify-center text-gray-500 animate-pulse">
                <div className="w-10 h-10 border-4 border-[#652f8e] border-t-transparent rounded-full animate-spin mb-4"></div>
                <p className="font-semibold">Mohon tunggu...</p>
            </div>
        );
    }

    // RENDER: QUIZ RUNNER
    if (view === 'quiz' && currentModule && quizData) {
        return (
            <QuizRunner
                moduleData={currentModule}
                questions={quizData.questions}
                duration={quizData.duration}
                onFinish={handleSubmitQuiz}
            />
        );
    }

    // RENDER: RESULT SCREEN
    if (view === 'result' && resultData) {
        return (
            <>
                <AssessmentResult
                    resultData={resultData}
                    currentModule={currentModule}
                    onBackToDashboard={handleBackToDashboard}
                    onTryAgain={() => handleInitQuiz(currentModule)}
                />

                {/* GLOBAL MODAL */}
                <Modal
                    isOpen={popup.isOpen}
                    type={popup.type}
                    title={popup.title}
                    message={popup.message}
                    onConfirm={popup.onConfirm}
                    onCancel={popup.onCancel}
                    confirmText={popup.confirmText}
                />
            </>
        );
    }

    // RENDER: EMPTY STATE
    if (modules.length === 0) {
        return (
            <div className="max-w-7xl mx-auto px-4 md:px-8 py-8 animate-fade-in">
                <div className="text-center py-20 bg-white rounded-3xl border-2 border-dashed border-gray-200">
                    <h3 className="text-lg font-bold text-gray-400">Belum ada assessment tersedia.</h3>
                </div>
            </div>
        );
    }

    // RENDER: DASHBOARD (Default)
    return (
        <div className="max-w-7xl mx-auto px-4 md:px-8 py-8 space-y-8 animate-fade-in pb-24 md:pb-12">
            {/* STATS CARDS */}
            <div className={`grid grid-cols-2 ${stats.hasSkillModules ? 'md:grid-cols-4' : 'md:grid-cols-3'} gap-4 mb-8`}>

                {/* 1. Pretest */}
                <div className="bg-white p-4 rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 border border-[#e6dceb] flex flex-col items-center justify-center text-center relative overflow-hidden group hover:shadow-md transition">
                    <span className="text-[10px] text-[#6b5b7b] uppercase font-bold tracking-wider mb-1">Pre-Test</span>
                    <span className="text-2xl font-black text-[#2e1a47]">{stats.pretest}</span>
                </div>

                {/* LOGIC: Show SKILL/KNOWLEDGE if Bootcamp (hasSkillModules), else Show Rata-rata Kuis */}
                {stats.hasSkillModules ? (
                    <>
                        <div className="bg-white p-4 rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 border border-[#e6dceb] flex flex-col items-center justify-center text-center relative overflow-hidden group hover:shadow-md transition">
                            <div className="hidden group-hover:block absolute -right-4 -top-4 w-16 h-16 bg-[#652f8e] opacity-10 rounded-full blur-xl"></div>
                            <span className="text-[10px] text-[#6b5b7b] uppercase font-bold tracking-wider mb-1">Rata-Rata Skill</span>
                            <span className="text-2xl font-black text-[#652f8e]">{stats.avgSkill}</span>
                        </div>
                        <div className="bg-white p-4 rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 border border-[#e6dceb] flex flex-col items-center justify-center text-center relative overflow-hidden group hover:shadow-md transition">
                            <span className="text-[10px] text-[#6b5b7b] uppercase font-bold tracking-wider mb-1">Rata-Rata Knowledge</span>
                            <span className="text-2xl font-black text-[#652f8e]">{stats.avgKnow}</span>
                        </div>
                    </>
                ) : (
                    // WPB Layout
                    <div className="bg-white p-4 rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 border border-[#e6dceb] flex flex-col items-center justify-center text-center relative overflow-hidden group hover:shadow-md transition">
                        <span className="text-[10px] text-[#6b5b7b] uppercase font-bold tracking-wider mb-1">Rata-Rata Kuis</span>
                        <span className="text-2xl font-black text-[#652f8e]">{stats.avgKnow}</span>
                    </div>
                )}

                {/* Posttest */}
                <div className="bg-white p-4 rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 border border-[#e6dceb] flex flex-col items-center justify-center text-center relative overflow-hidden group hover:shadow-md transition">
                    <span className="text-[10px] text-[#6b5b7b] uppercase font-bold tracking-wider mb-1">Post-Test</span>
                    <span className="text-2xl font-black text-[#2e1a47]">{stats.postest}</span>
                </div>
            </div>

            {/* Pre-Test Section */}
            {organizedModules.pre.length > 0 && (
                <div className="space-y-4">
                    <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-cyan-100 text-cyan-700 flex items-center justify-center font-bold shadow-sm">1</div>
                        <h2 className="text-lg font-bold text-gray-800">Evaluasi Pemahaman Awal</h2>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {organizedModules.pre.map((mod, idx) => (
                            <ModuleCard key={`pre-${idx}`} mod={mod} onInit={handleInitQuiz} />
                        ))}
                    </div>
                </div>
            )}

            {/* 3. Competency Modules / Kuis Materi */}
            <div className="space-y-4">
                <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-purple-100 text-purple-700 flex items-center justify-center font-bold shadow-sm">2</div>
                    <h2 className="text-lg font-bold text-gray-800">
                        {stats.avgSkill !== '-' ? 'Evaluasi Kompetensi Keahlian' : 'Evaluasi Materi dan Kuis'}
                    </h2>
                </div>

                <div className="space-y-6">
                    {Object.keys(organizedModules.competencies).length === 0 && (
                        <div className="p-8 text-center bg-gray-50 rounded-2xl border border-dashed border-gray-300 text-gray-400">
                            Belum ada modul kompetensi.
                        </div>
                    )}

                    {Object.values(organizedModules.competencies).map((group) => (
                        <div key={group.id} className="bg-white rounded-2xl border border-gray-200 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 overflow-hidden">
                            <div className="bg-gray-50 px-6 py-4 border-b border-gray-100 flex items-center gap-3">
                                <Layers size={18} className="text-[#652f8e]" />
                                <h3 className="font-bold text-gray-700">{group.title}</h3>
                            </div>
                            <div className="p-6 bg-white">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    {group.items.sort((a, b) => a.Urutan - b.Urutan).map((mod, mIdx) => (
                                        <ModuleCard
                                            key={`comp-${group.id}-${mIdx}`}
                                            mod={mod}
                                            onInit={handleInitQuiz}
                                            hideTitle={true}
                                        />
                                    ))}
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            {/* Post-Test Section */}
            {organizedModules.post.length > 0 && (
                <div className="space-y-4">
                    <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-orange-100 text-orange-700 flex items-center justify-center font-bold shadow-sm">3</div>
                        <h2 className="text-lg font-bold text-gray-800">Evaluasi Pemahaman Akhir</h2>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {organizedModules.post.map((mod, idx) => (
                            <ModuleCard key={`post-${idx}`} mod={mod} onInit={handleInitQuiz} />
                        ))}
                    </div>
                </div>
            )}
            {/* GLOBAL MODAL */}
            <Modal
                isOpen={popup.isOpen}
                type={popup.type}
                title={popup.title}
                message={popup.message}
                onConfirm={popup.onConfirm}
                onCancel={popup.onCancel}
                confirmText={popup.confirmText}
            />
        </div>
    );
}
