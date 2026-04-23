import { useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { useNavigate } from 'react-router-dom';
import { Loader2, ArrowRight } from 'lucide-react';
import { motion } from 'framer-motion';

export default function Login() {
    const [code, setCode] = useState('');
    const [error, setError] = useState('');
    const [isLoggingIn, setIsLoggingIn] = useState(false);
    const { login } = useAuth();
    const navigate = useNavigate();

    const handleLogin = async (e) => {
        e.preventDefault();
        setError('');
        setIsLoggingIn(true);

        if (!code.trim()) {
            setError("Masukkan kode redeem dulu ya!");
            setIsLoggingIn(false);
            return;
        }

        try {
            // Auto Uppercase input agar match dengan Database
            const userData = await login(code.toUpperCase());
            // Cek role
            const role = userData.role?.toLowerCase();
            if (role === 'admin') {
                // Redirect ke aplikasi Admin dengan full URL karena beda build/subfolder
                window.location.href = 'https://app.iodacademy.id/portal-belajar/admin';
            } else if (role === 'mentor') {
                navigate('/dashboard/project');
            } else {
                navigate('/welcome');
            }
        } catch (err) {
            setError("Kode tidak ditemukan. Pastikan huruf besar/kecil benar.");
        } finally {
            setIsLoggingIn(false);
        }
    };

    return (
        <div className="min-h-screen flex flex-col items-center justify-center bg-[#fdfaff] p-4 relative overflow-hidden">
            {/* Background Blobs */}
            <div className="absolute -top-20 -right-20 w-64 h-64 bg-[#652f8e] rounded-full blur-3xl opacity-10"></div>
            <div className="absolute -bottom-20 -left-20 w-80 h-80 bg-[#ffc107] rounded-full blur-3xl opacity-10"></div>

            {/* Card Container */}
            <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="w-full max-w-md bg-white rounded-3xl shadow-xl overflow-hidden relative z-10"
            >
                {/* MATCHING EXACTLY: Top Border using hex */}
                <div className="h-2 bg-[#652f8e] w-full"></div>

                <div className="p-8 pb-10">
                    {/* Logo Header matches Portal Beasiswa */}
                    <div className="flex justify-center mb-6">
                        <div className="w-24 h-24 bg-[#f3e8ff] rounded-2xl flex items-center justify-center p-4 shadow-sm">
                            <img src={`${import.meta.env.BASE_URL}logo.png`} alt="Logo" className="w-full h-full object-contain" />
                        </div>
                    </div>

                    {/* Title */}
                    <div className="text-center mb-10">
                        <h1 className="text-2xl font-extrabold text-[#2e1a47] mb-2">Student Center Ioda Academy</h1>
                        <p className="text-gray-500 text-sm">Satu akun untuk semua akses</p>
                    </div>

                    {/* Form */}
                    <form onSubmit={handleLogin} className="space-y-6">
                        <div className="space-y-2">
                            <label htmlFor="code" className="text-xs font-bold text-gray-400 uppercase tracking-wider block ml-1">
                                Kode Redeem
                            </label>
                            <input
                                type="text"
                                id="code"
                                value={code}
                                onChange={(e) => setCode(e.target.value)}
                                placeholder="CONTOH: SISWA-01"
                                className="w-full text-center text-xl tracking-[0.1em] font-bold py-4 bg-gray-50 border-2 border-gray-200 rounded-xl text-[#2e1a47] focus:outline-none focus:border-[#652f8e] focus:bg-white transition placeholder:text-gray-300 uppercase"
                            />
                        </div>

                        {error && (
                            <div className="p-3 bg-red-50 text-red-600 text-sm rounded-xl text-center font-medium animate-pulse">
                                {error}
                            </div>
                        )}

                        {/* MATCHING EXACTLY: Button Color Primary Hex */}
                        <button
                            type="submit"
                            disabled={isLoggingIn}
                            className="w-full py-4 bg-[#652f8e] text-white font-bold rounded-xl transition-all transform active:scale-[0.98] flex items-center justify-center gap-2 text-lg shadow-lg hover:bg-[#572375] disabled:opacity-70 disabled:cursor-not-allowed"
                        >
                            {isLoggingIn ? (
                                <Loader2 className="w-6 h-6 animate-spin" />
                            ) : (
                                <>
                                    Masuk Portal <ArrowRight size={20} />
                                </>
                            )}
                        </button>
                    </form>
                </div>
            </motion.div>

            {/* Footer Text */}
            <p className="mt-8 text-gray-400 text-sm font-medium relative z-10">
                Butuh bantuan? Hubungi Class Manager (CM) kamu
            </p>
        </div>
    );
}
