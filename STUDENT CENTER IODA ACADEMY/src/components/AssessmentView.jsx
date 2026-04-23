import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { assessmentService } from '../services/assessmentService';
import { useAuth } from '../hooks/useAuth';
import ModuleCard from './assessment/ModuleCard';
import QuizRunner from './assessment/QuizRunner';      
import AssessmentResult from './assessment/AssessmentResult'; 
import ReviewModal from './assessment/ReviewModal'; 
import { Layers, GraduationCap } from 'lucide-react';
import Modal from './common/Modal'; 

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
    const [currentModule, setCurrentModule] = useState(null); 
    const [quizData, setQuizData] = useState(null);           
    const [resultData, setResultData] = useState(null);       

    // REVIEW MODAL STATE
    const [reviewModal, setReviewModal] = useState({
        isOpen: false,
        moduleInfo: null,
        reviewData: null,
        showCorrectAnswers: false,
        loading: false
    });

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
            const res = await assessmentService.login(user);
            if (res.status === 'success') {
                setModules(res.modules);
                setStats(res.stats);
                setView('dashboard');
                setSearchParams({});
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

    // Organize Modules Logic
    const organizedModules = useMemo(() => {
        if (!modules || modules.length === 0) return { pre: [], post: [], competencies: {} };

        const pre = [];
        const post = [];
        const competencies = {};

        modules.forEach(mod => {
            const type = (mod.Tipe || '').toLowerCase();
            if (type.includes('pretest')) {
                if (pre.length === 0) pre.push(mod);
            } else if (type.includes('posttest')) {
                if (post.length === 0) post.push(mod);
            } else {
                const key = mod.ID_Kompetensi || 'General';
                if (!competencies[key]) {
                    let rawTitle = mod.Topik || mod.nama_kompetensi || key;
                    let cleanTitle = rawTitle
                        .replace(/^[A-Z0-9]+_MODUL_/i, '') 
                        .replace(/_/g, ' ')               
                        .replace(/\s*[-–]\s*(Knowledge|Skill|Pengetahuan|Keterampilan|Teori|Praktek).*$/i, '') 
                        .trim();

                    cleanTitle = cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1);
                    competencies[key] = { id: key, title: cleanTitle, items: [] };
                }
                competencies[key].items.push(mod);
            }
        });
        return { pre, post, competencies };
    }, [modules]);

    // 1. MEMULAI KUIS
    const handleInitQuiz = (module) => {
        if (module.status === 'LOCKED') return;

        if (module.remaining <= 0) {
            setPopup({
                isOpen: true,
                type: 'alert',
                title: 'Kuota Habis',
                message: 'Kuota percobaan Kamu untuk modul ini telah habis.',
                onConfirm: () => setPopup(prev => ({ ...prev, isOpen: false }))
            });
            return;
        }

        setPopup({
            isOpen: true,
            type: 'confirm',
            title: 'Mulai Kuis?',
            message: `Apakah Kamu siap mengerjakan Evaluasi Kompetensi Keahlian ini?\n\nWaktu pengerjaan adalah ${module.Tipe?.includes('Pre') ? '15' : '30'} menit.`,
            confirmText: 'Mulai Sekarang',
            onConfirm: () => {
                setPopup(prev => ({ ...prev, isOpen: false }));
                executeStartQuiz(module);
            },
            onCancel: () => setPopup(prev => ({ ...prev, isOpen: false }))
        });
    };

    const executeStartQuiz = async (module) => {
        setLoading(true);
        try {
            const params = {
                idKompetensi: module.ID_Kompetensi,
                tipeSoal:     module.Tipe || module.tipe,
                kodeBasis:    module.Kode_Basis || module.kode_basis || user?.Kode_Basis || user?.basis,
                quizRef:      module.quizRef
            };

            const res = await assessmentService.getQuiz(params);
            if (res.status === 'success') {
                setCurrentModule(module);
                setQuizData({ 
                    questions: res.questions, 
                    duration: res.duration || 1800
                });
                setView('quiz'); 
                setSearchParams({ action: 'quiz', mid: module.ID_Kompetensi });
                window.scrollTo(0, 0);
            } else {
                alert(res.message);
            }
        } catch (error) {
            console.error("Error starting quiz:", error);
            alert('Gagal memulai kuis.');
        } finally {
            setLoading(false);
        }
    };

    // 2. SUBMIT JAWABAN
    const handleSubmitQuiz = async (userAnswers) => {
        setLoading(true);
        try {
            const res = await assessmentService.submitQuiz({
                userAnswers:  userAnswers,
                questions:    quizData.questions,
                idKompetensi: currentModule.ID_Kompetensi,
                tipeSoal:     currentModule.Tipe || currentModule.tipe || '',
                kodeBasis:    currentModule.Kode_Basis || currentModule.kode_basis || user?.Kode_Basis || user?.basis,
                kodeKelas:    user?.Kode_Kelas || user?.kodeKelas || user?.classCode || '-',
                nama:         user?.name || user?.Nama_Peserta || user?.Nama || user?.nama || 'Siswa',
                moduleId:     currentModule.ID,
                kodeRedeem:   user?.Kode_Redeem || user?.redeemCode,
                kkm:          currentModule.KKM ?? 0,
            });

            if (res.status === 'success') {
                setResultData(res);
                setView('result'); 
                setSearchParams({ action: 'result' });
                window.scrollTo(0, 0);
            } else {
                alert("Gagal mengirim jawaban: " + res.message);
                loadDashboardData();
            }
        } catch (error) {
            console.error("Error submitting quiz:", error);
            alert("Terjadi kesalahan saat kirim jawaban.");
        } finally {
            setLoading(false);
        }
    };

    const handleBackToDashboard = () => {
        loadDashboardData(); 
    };

    const handleOpenReview = async (module) => {
        setReviewModal(prev => ({ ...prev, isOpen: true, loading: true, moduleInfo: module }));
        const kodeBasis = module.Kode_Basis || module.kode_basis || module.basis || user?.basis || user?.Kode_Basis;
        const kodeRedeem = user?.redeemCode || user?.Kode_Redeem || user?.kode_redeem;

        try {
            const res = await assessmentService.getReviewData({
                kodeBasis: kodeBasis,
                kodeRedeem: kodeRedeem,
                kodeKelas: module.Kode_Kelas || module.kode_kelas || user?.classCode || user?.Kode_Kelas,
                idKompetensi: module.ID_Kompetensi || module.id_kompetensi,
                tipeSoal: module.Tipe || module.tipe,
                remaining: module.remaining || 0
            });

            if (res.status === 'success') {
                setReviewModal(prev => ({
                    ...prev,
                    loading: false,
                    reviewData: res,
                    showCorrectAnswers: res.showCorrectAnswers
                }));
            } else {
                setReviewModal(prev => ({ ...prev, isOpen: false, loading: false }));
                alert(res.message);
            }
        } catch (error) {
            console.error("Error loading review:", error);
            setReviewModal(prev => ({ ...prev, isOpen: false, loading: false }));
        }
    };

    const handleCloseReview = () => {
        setReviewModal({ isOpen: false, moduleInfo: null, reviewData: null, showCorrectAnswers: false, loading: false });
    };

    if (loading) {
        return (
            <div className="h-64 flex flex-col items-center justify-center text-gray-500 animate-pulse">
                <div className="w-10 h-10 border-4 border-[#652f8e] border-t-transparent rounded-full animate-spin mb-4"></div>
                <p className="font-semibold">Mohon tunggu...</p>
            </div>
        );
    }

    if (view === 'quiz' && currentModule && quizData) {
        return (
            <QuizRunner
                questions={quizData.questions}
                duration={quizData.duration}
                onFinish={handleSubmitQuiz}
                onCancel={() => {
                    setView('dashboard');
                    loadDashboardData();
                }}
            />
        );
    }

    if (view === 'result' && resultData) {
        return (
            <>
                <AssessmentResult
                    resultData={resultData}
                    currentModule={currentModule}
                    onBackToDashboard={handleBackToDashboard}
                    onTryAgain={() => handleInitQuiz(currentModule)}
                />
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

    if (modules.length === 0) {
        return (
            <div className="max-w-7xl mx-auto px-4 md:px-8 py-8 animate-fade-in text-center">
                <div className="py-20 bg-white rounded-3xl border-2 border-dashed border-gray-200">
                    <h3 className="text-lg font-bold text-gray-400">Belum ada assessment tersedia.</h3>
                </div>
            </div>
        );
    }

    return (
        <div className="max-w-7xl mx-auto px-4 md:px-8 py-8 space-y-8 animate-fade-in pb-24 md:pb-12">
            {/* STATS CARDS */}
            <div className={`grid grid-cols-2 ${stats.hasSkillModules ? 'md:grid-cols-4' : 'md:grid-cols-3'} gap-4 mb-8`}>
                <div className="bg-white p-4 rounded-2xl shadow-sm border border-[#e6dceb] flex flex-col items-center justify-center text-center">
                    <span className="text-[10px] text-[#6b5b7b] uppercase font-bold tracking-wider mb-1">Pre-Test</span>
                    <span className="text-2xl font-black text-[#2e1a47]">{stats.pretest}</span>
                </div>
                {stats.hasSkillModules ? (
                    <>
                        <div className="bg-white p-4 rounded-2xl shadow-sm border border-[#e6dceb] flex flex-col items-center justify-center text-center">
                            <span className="text-[10px] text-[#6b5b7b] uppercase font-bold tracking-wider mb-1">Rata-Rata Skill</span>
                            <span className="text-2xl font-black text-[#652f8e]">{stats.avgSkill}</span>
                        </div>
                        <div className="bg-white p-4 rounded-2xl shadow-sm border border-[#e6dceb] flex flex-col items-center justify-center text-center">
                            <span className="text-[10px] text-[#6b5b7b] uppercase font-bold tracking-wider mb-1">Rata-Rata Knowledge</span>
                            <span className="text-2xl font-black text-[#652f8e]">{stats.avgKnow}</span>
                        </div>
                    </>
                ) : (
                    <div className="bg-white p-4 rounded-2xl shadow-sm border border-[#e6dceb] flex flex-col items-center justify-center text-center">
                        <span className="text-[10px] text-[#6b5b7b] uppercase font-bold tracking-wider mb-1">Rata-Rata Kuis</span>
                        <span className="text-2xl font-black text-[#652f8e]">{stats.avgKnow}</span>
                    </div>
                )}
                <div className="bg-white p-4 rounded-2xl shadow-sm border border-[#e6dceb] flex flex-col items-center justify-center text-center">
                    <span className="text-[10px] text-[#6b5b7b] uppercase font-bold tracking-wider mb-1">Post-Test</span>
                    <span className="text-2xl font-black text-[#2e1a47]">{stats.postest}</span>
                </div>
            </div>

            {/* Modules Section */}
            {organizedModules.pre.length > 0 && (
                <div className="space-y-4">
                    <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2"><GraduationCap className="text-cyan-600" /> Evaluasi Pemahaman Awal</h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {organizedModules.pre.map((mod, idx) => (
                            <ModuleCard key={`pre-${idx}`} mod={mod} onInit={handleInitQuiz} onReview={handleOpenReview} sessionDate={user?.Tanggal_Sesi_Terakhir || user?.Tanggal_Selesai || user?.Tanggal_Daftar} />
                        ))}
                    </div>
                </div>
            )}

            <div className="space-y-4">
                <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2"><Layers className="text-purple-600" /> {stats.avgSkill !== '-' ? 'Evaluasi Kompetensi Keahlian' : 'Evaluasi Materi dan Kuis'}</h2>
                <div className="space-y-6">
                    {Object.values(organizedModules.competencies).map((group) => (
                        <div key={group.id} className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
                            <div className="bg-gray-50 px-6 py-4 border-b border-gray-100"><h3 className="font-bold text-gray-700">{group.title}</h3></div>
                            <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
                                {group.items.sort((a, b) => a.Urutan - b.Urutan).map((mod, mIdx) => (
                                    <ModuleCard key={`comp-${group.id}-${mIdx}`} mod={mod} onInit={handleInitQuiz} onReview={handleOpenReview} hideTitle={true} sessionDate={user?.Tanggal_Sesi_Terakhir || user?.Tanggal_Selesai || user?.Tanggal_Daftar} />
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            {organizedModules.post.length > 0 && (
                <div className="space-y-4">
                    <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2"><GraduationCap className="text-orange-600" /> Evaluasi Pemahaman Akhir</h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {organizedModules.post.map((mod, idx) => (
                            <ModuleCard key={`post-${idx}`} mod={mod} onInit={handleInitQuiz} onReview={handleOpenReview} sessionDate={user?.Tanggal_Sesi_Terakhir || user?.Tanggal_Selesai || user?.Tanggal_Daftar} />
                        ))}
                    </div>
                </div>
            )}

            <Modal isOpen={popup.isOpen} type={popup.type} title={popup.title} message={popup.message} onConfirm={popup.onConfirm} onCancel={popup.onCancel} confirmText={popup.confirmText} />
            <ReviewModal isOpen={reviewModal.isOpen} onClose={handleCloseReview} reviewData={reviewModal.reviewData} moduleInfo={reviewModal.moduleInfo} showCorrectAnswers={reviewModal.showCorrectAnswers} />
        </div>
    );
}
