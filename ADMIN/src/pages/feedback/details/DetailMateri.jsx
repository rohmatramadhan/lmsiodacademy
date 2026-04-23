import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import { feedbackDb } from '../../../lib/feedbackFirebase';
import { 
    ChevronLeft, Star, MessageSquare, User, 
    Calendar, Bookmark, AlertCircle, Loader, 
    CheckCircle2
} from 'lucide-react';

export default function DetailMateri() {
    const { id } = useParams();
    const navigate = useNavigate();
    const [loading, setLoading] = useState(true);
    const [fb, setFb] = useState(null);

    useEffect(() => {
        const fetchDetail = async () => {
            setLoading(true);
            try {
                const docRef = doc(feedbackDb, 'feedback_materi', id);
                const snap = await getDoc(docRef);
                if (snap.exists()) {
                    setFb({ id: snap.id, ...snap.data() });
                }
            } catch (err) {
                console.error(err);
            } finally {
                setLoading(false);
            }
        };
        fetchDetail();
    }, [id]);

    if (loading) return (
        <div className="min-h-[400px] flex flex-col items-center justify-center text-gray-400">
            <Loader className="animate-spin mb-2" />
            <p className="text-sm font-medium">Memuat Detail Feedback...</p>
        </div>
    );

    if (!fb) return (
        <div className="p-10 text-center">
            <AlertCircle size={40} className="mx-auto text-red-400 mb-3" />
            <p className="text-gray-500 font-bold">Feedback tidak ditemukan.</p>
            <button onClick={() => navigate('/feedback-dashboard')} className="mt-4 text-sm text-blue-600 font-bold hover:underline">Kembali ke Dashboard</button>
        </div>
    );

    return (
        <div className="max-w-4xl mx-auto space-y-6 pb-12">
            {/* Header / Nav */}
            <div className="flex items-center gap-4">
                <button 
                    onClick={() => navigate('/feedback-dashboard')}
                    className="w-10 h-10 rounded-2xl bg-white border border-gray-200 flex items-center justify-center text-gray-500 hover:bg-gray-50 transition-all shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 shrink-0"
                >
                    <ChevronLeft size={20} />
                </button>
                <div>
                    <h1 className="text-xl font-black text-gray-900 tracking-tight">Detail Ulasan Materi</h1>
                    <p className="text-gray-500 text-sm">Informasi lengkap ulasan dari {fb.Nama_Peserta || 'Peserta Anonim'}.</p>
                </div>
            </div>

            <div className="bg-white rounded-3xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 overflow-hidden">
                {/* Visual Header */}
                <div className="bg-gradient-to-r from-violet-600 to-indigo-600 p-8 text-white relative">
                    <div className="absolute top-0 right-0 p-8 opacity-10">
                        <MessageSquare size={120} />
                    </div>
                    <div className="relative z-10 flex flex-col md:flex-row md:items-end justify-between gap-6">
                        <div className="space-y-4">
                            <div className="flex items-center gap-2 text-violet-100 text-xs font-black uppercase tracking-widest">
                                <Bookmark size={14} /> {fb.Program || 'PROGRAM TIDAK DIKETAHUI'}
                            </div>
                            <h2 className="text-4xl font-black tracking-tighter">{fb.Kode_Kelas}</h2>
                            <div className="flex items-center gap-3">
                                <div className="flex items-center gap-1">
                                    {[1,2,3,4,5].map(s => (
                                        <Star key={s} size={20} fill={s <= (fb.materi_rating || 0) ? '#f59e0b' : 'none'} stroke={s <= (fb.materi_rating || 0) ? '#f59e0b' : 'white'} />
                                    ))}
                                </div>
                                <span className="text-xl font-bold">{fb.materi_rating}/5.0</span>
                            </div>
                        </div>
                        <div className="bg-white/10 backdrop-blur-md rounded-2xl p-4 border border-white/20">
                            <p className="text-[10px] uppercase font-black opacity-60 mb-1">Tanggal Feedback</p>
                            <p className="text-sm font-bold flex items-center gap-2">
                                <Calendar size={14} /> 
                                {fb.Timestamp?.toDate ? fb.Timestamp.toDate().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : 'N/A'}
                            </p>
                        </div>
                    </div>
                </div>

                {/* Content Body */}
                <div className="p-8 space-y-8">
                    {/* User Info Section */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pb-8 border-b border-gray-100">
                        <div className="flex items-start gap-4">
                            <div className="w-12 h-12 rounded-2xl bg-gray-50 flex items-center justify-center text-gray-400">
                                <User size={24} />
                            </div>
                            <div>
                                <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Nama Peserta</p>
                                <p className="text-lg font-bold text-gray-800">{fb.Nama_Peserta || 'Anonim'}</p>
                                <p className="text-xs text-gray-500">{fb.Email_Peserta || 'Tidak ada email'}</p>
                            </div>
                        </div>
                        <div className="flex items-start gap-4">
                            <div className="w-12 h-12 rounded-2xl bg-violet-50 flex items-center justify-center text-violet-500">
                                <CheckCircle2 size={24} />
                            </div>
                            <div>
                                <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Status Verifikasi</p>
                                <p className="text-lg font-bold text-emerald-600">Terverifikasi</p>
                                <p className="text-xs text-gray-500">Feedback dikirim melalui Student Center.</p>
                            </div>
                        </div>
                    </div>

                    {/* Feedback Text Section */}
                    <div className="space-y-6">
                        <div>
                            <h3 className="text-xs font-black text-gray-400 uppercase tracking-widest mb-4 flex items-center gap-2">
                                <span className="w-1 h-3 bg-violet-600 rounded-full" /> Kritik & Saran Materi
                            </h3>
                            <div className="bg-gray-50 rounded-3xl p-6 border border-gray-100 italic text-gray-700 leading-relaxed text-lg">
                                "{fb.materi_kritik || 'Tidak ada pesan tertulis yang ditinggalkan.'}"
                            </div>
                        </div>

                        {fb.materi_saran_judul && (
                            <div className="bg-violet-50 rounded-3xl p-6 border border-violet-100">
                                <h3 className="text-xs font-black text-violet-600 uppercase tracking-widest mb-3 flex items-center gap-2">
                                    ðŸ’¡ Saran Topik Kelas Baru
                                </h3>
                                <p className="text-lg font-bold text-violet-900">{fb.materi_saran_judul}</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Quick Actions Footer */}
            <div className="flex justify-center">
                <button 
                    onClick={() => navigate(`/feedback-per-kelas/detail/${fb.Kode_Basis || fb.Kode_Kelas}`)}
                    className="flex items-center gap-3 bg-white border border-gray-200 px-6 py-3 rounded-2xl text-sm font-bold text-gray-600 hover:bg-gray-50 transition-all shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 group"
                >
                    Lihat Performa Keseluruhan <span className="text-violet-600 uppercase font-black">{fb.Kode_Basis || 'Kelas'}</span>
                </button>
            </div>
        </div>
    );
}
