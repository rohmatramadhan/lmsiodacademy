
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { CheckCircle2, XCircle, Loader2, Calendar, User, BookOpen, Award } from 'lucide-react';

const CertificateVerification = () => {
    const { credentialCode } = useParams();
    const [certData, setCertData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        const fetchCertificate = async () => {
            if (!credentialCode) {
                setError('Kode kredensial tidak ditemukan.');
                setLoading(false);
                return;
            }

            try {
                const docRef = doc(db, 'certificates', credentialCode);
                const docSnap = await getDoc(docRef);

                if (docSnap.exists()) {
                    setCertData(docSnap.data());
                } else {
                    setError('Sertifikat tidak ditemukan atau kode tidak valid.');
                }
            } catch (err) {
                console.error('Error fetching certificate:', err);
                setError('Gagal memuat data sertifikat.');
            } finally {
                setLoading(false);
            }
        };

        fetchCertificate();
    }, [credentialCode]);

    if (loading) {
        return (
            <div className="min-h-screen bg-gray-50 flex items-center justify-center">
                <Loader2 size={48} className="animate-spin text-[#652f8e]" />
            </div>
        );
    }

    if (error) {
        return (
            <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
                <div className="bg-white rounded-2xl shadow-xl p-8 max-w-md w-full text-center">
                    <XCircle size={64} className="text-red-500 mx-auto mb-4" />
                    <h2 className="text-2xl font-bold text-gray-800 mb-2">Verifikasi Gagal</h2>
                    <p className="text-gray-500">{error}</p>
                </div>
            </div>
        );
    }

    // Format dates
    const formatDate = (timestamp) => {
        if (!timestamp) return '-';
        const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
        return new Intl.DateTimeFormat('id-ID', {
            day: 'numeric',
            month: 'long',
            year: 'numeric'
        }).format(date);
    };

    return (
        <div className="fixed inset-0 h-screen w-screen bg-gray-50 flex items-center justify-center overflow-hidden p-4">
            <div className="bg-white rounded-3xl shadow-2xl overflow-hidden max-w-2xl w-full max-h-[90vh] flex flex-col">
                {/* Header Badge */}
                <div className="bg-[#652f8e] p-6 text-center text-white relative overflow-hidden shrink-0">
                    <div className="absolute top-0 left-0 w-full h-full bg-white opacity-5 transform -skew-y-6 origin-top-left scale-150"></div>
                    <CheckCircle2 size={48} className="mx-auto mb-3 relative z-10" />
                    <h1 className="text-2xl font-bold relative z-10">Sertifikat Terverifikasi</h1>
                    <p className="text-purple-200 mt-1 relative z-10 font-mono tracking-wider text-sm">{certData.credential_code}</p>
                </div>

                {/* Content - Scrollable if needed inside fixed container */}
                <div className="p-6 sm:p-8 overflow-y-auto custom-scrollbar">
                    <div className="grid gap-6">
                        {/* Name Section */}
                        <div className="text-center pb-6 border-b border-gray-100">
                            <p className="text-xs font-medium text-gray-400 uppercase tracking-widest mb-1">Diberikan Kepada</p>
                            <h2 className="text-2xl sm:text-3xl font-bold text-gray-900">{certData.name}</h2>
                        </div>

                        {/* Details Grid */}
                        <div className="grid sm:grid-cols-2 gap-4">
                            {/* Program */}
                            <div className="bg-gray-50 rounded-xl p-4">
                                <div className="flex items-center gap-2 mb-1">
                                    <div className="p-1.5 bg-purple-100 rounded-lg text-[#652f8e]">
                                        <Award size={16} />
                                    </div>
                                    <span className="text-xs font-medium text-gray-500">Program</span>
                                </div>
                                <p className="font-semibold text-sm text-gray-900">
                                    {certData.program === 'users_vl' ? 'Video Learning' :
                                        certData.program === 'users_bootcamp' ? 'Bootcamp' :
                                            certData.program === 'users_wpb' ? 'Workshop Praktikal Berproject (WPB)' : certData.program}
                                </p>
                            </div>

                            {/* Class */}
                            <div className="bg-gray-50 rounded-xl p-4">
                                <div className="flex items-center gap-2 mb-1">
                                    <div className="p-1.5 bg-purple-100 rounded-lg text-[#652f8e]">
                                        <BookOpen size={16} />
                                    </div>
                                    <span className="text-xs font-medium text-gray-500">Kelas</span>
                                </div>
                                <p className="font-semibold text-sm text-gray-900">{certData.nama_kelas_sertif || certData.kode_kelas || '-'}</p>
                            </div>

                            {/* Start Date */}
                            <div className="bg-gray-50 rounded-xl p-4">
                                <div className="flex items-center gap-2 mb-1">
                                    <div className="p-1.5 bg-purple-100 rounded-lg text-[#652f8e]">
                                        <Calendar size={16} />
                                    </div>
                                    <span className="text-xs font-medium text-gray-500">Jadwal Mulai</span>
                                </div>
                                <p className="font-semibold text-sm text-gray-900">{formatDate(certData.program_start_date)}</p>
                            </div>

                            {/* Claim/Issue Date */}
                            <div className="bg-gray-50 rounded-xl p-4">
                                <div className="flex items-center gap-2 mb-1">
                                    <div className="p-1.5 bg-purple-100 rounded-lg text-[#652f8e]">
                                        <CheckCircle2 size={16} />
                                    </div>
                                    <span className="text-xs font-medium text-gray-500">Tanggal Terbit</span>
                                </div>
                                <p className="font-semibold text-sm text-gray-900">{formatDate(certData.claimed_at)}</p>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Footer Removed */}
            </div>
        </div>
    );
};

export default CertificateVerification;
