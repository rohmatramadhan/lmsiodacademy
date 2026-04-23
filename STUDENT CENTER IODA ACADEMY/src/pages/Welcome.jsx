import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { PartyPopper, ArrowRight } from 'lucide-react';

export default function Welcome() {
    const { user } = useAuth();
    const navigate = useNavigate();

    return (
        <div className="min-h-screen bg-white flex flex-col items-center justify-center p-6 text-center">
            <div className="max-w-xl w-full animate-fade-in text-center">
                {/* Icon Circle - Reduced Size */}
                <div className="inline-flex items-center justify-center p-4 bg-[#f3e8ff] text-[#652f8e] rounded-full mb-6 shadow-sm">
                    <PartyPopper size={36} strokeWidth={1.5} />
                </div>

                {/* Greeting Name - Reduced Size */}
                <h1 className="text-2xl md:text-3xl font-extrabold text-[#2e1a47] mb-5 leading-tight">
                    Selamat Datang,<br />
                    <span className="text-[#652f8e]">{user?.name || 'Siswa'}</span>!
                </h1>

                {/* Class Status Box - Reduced Size & Updated Fields */}
                <div className="bg-gray-50 p-6 rounded-2xl border border-gray-100 mb-8 mx-auto max-w-md">
                    <p className="text-gray-400 text-xs uppercase tracking-wider font-bold mb-2">
                        Status Pendaftaran
                    </p>
                    <p className="text-base md:text-lg text-[#2e1a47] font-medium leading-relaxed">
                        Kamu tergabung dalam <strong>{user?.Program || 'Program'}</strong><br />

                        {/* Static Label removed or kept? User requested "Judul Kelas" explicit text? */}
                        {/* User sample: "Judul Kelas \n Food Safety..." so I keep the label but careful with styling */}
                        {/* Actually user said: "judul kelas tampilkan filed Nama_Kelas [Kode_Kelas]" - wait, user wrote: "Judul Kelas" (new line) "Food Safety..." */}

                        <span className="text-xs font-normal text-gray-500 block mt-2 mb-1">Judul Kelas:</span>
                        <strong className="text-[#652f8e] text-lg md:text-xl">
                            {user?.Nama_Kelas || user?.classTitle} [{user?.Kode_Kelas || user?.classCode}]
                        </strong>
                    </p>
                </div>

                <p className="text-gray-400 text-sm mb-8 font-medium">
                    Silakan klik tombol di bawah untuk melanjutkan.
                </p>

                {/* Big Yellow Button - Reduced Size */}
                <button
                    onClick={() => navigate('/dashboard')}
                    className="px-8 py-3.5 font-bold text-[#2e1a47] bg-[#ffc107] rounded-full hover:bg-yellow-400 shadow-lg hover:-translate-y-1 transition-all flex items-center justify-center mx-auto gap-2 text-base"
                >
                    Mulai Belajar Sekarang <ArrowRight size={20} />
                </button>
            </div>
        </div>
    );
}
