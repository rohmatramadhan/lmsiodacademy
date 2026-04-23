import { useState, useEffect } from 'react';
import { Calendar, Clock, User, AlertCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../hooks/useAuth';
import {
    getProjectScheduleStatus,
    setProjectScheduleOverride,
    subscribeToProjectSchedule,
    formatDateWIB
} from '../services/projectScheduleService';

export default function ProjectScheduleToggle() {
    const { user } = useAuth();
    const [overrideEnabled, setOverrideEnabled] = useState(false);
    const [message, setMessage] = useState('');
    const [updatedBy, setUpdatedBy] = useState('');
    const [updatedAt, setUpdatedAt] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [showConfirm, setShowConfirm] = useState(false);
    const [pendingState, setPendingState] = useState(null);

    // Get current day info
    const today = new Date();
    const dayOfWeek = today.getDay();
    const isWeekend = [0, 6].includes(dayOfWeek);
    const dayNames = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
    const currentDayName = dayNames[dayOfWeek];

    useEffect(() => {
        // Subscribe to realtime updates
        const unsubscribe = subscribeToProjectSchedule((status) => {
            setOverrideEnabled(status.overrideEnabled);
            setMessage(status.message);
            setUpdatedBy(status.updatedBy);
            setUpdatedAt(status.updatedAt);
            setLoading(false);
        });

        return () => unsubscribe();
    }, []);

    const handleToggle = (newState) => {
        setPendingState(newState);
        setShowConfirm(true);
    };

    const confirmToggle = async () => {
        setSaving(true);
        try {
            await setProjectScheduleOverride(pendingState, message, user?.name || 'Unknown');
            setShowConfirm(false);
        } catch (error) {
            alert('Gagal mengubah status: ' + error.message);
        } finally {
            setSaving(false);
            setPendingState(null);
        }
    };

    if (loading) {
        return (
            <div className="bg-white rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 border border-gray-100 p-6">
                <div className="flex items-center justify-center py-8">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#652f8e]"></div>
                </div>
            </div>
        );
    }

    // Determine overall form status
    const isFormOpen = isWeekend || overrideEnabled;

    return (
        <>
            <div className={`rounded-2xl shadow-sm border-2 p-6 transition-all ${overrideEnabled
                    ? 'bg-green-50 border-green-300'
                    : 'bg-white border-gray-100'
                }`}>
                {/* Header */}
                <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-3">
                        <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${overrideEnabled ? 'bg-green-500' : 'bg-gray-200'
                            }`}>
                            <Calendar className={`w-6 h-6 ${overrideEnabled ? 'text-white' : 'text-gray-500'}`} />
                        </div>
                        <div>
                            <h3 className="font-black text-gray-900 tracking-tighter uppercase text-sm">Buka Form Project</h3>
                            <p className={`text-[10px] font-bold uppercase tracking-wider ${overrideEnabled ? 'text-emerald-500' : 'text-gray-400'}`}>
                                {overrideEnabled
                                    ? 'Override AKTIF - Form buka di luar jadwal'
                                    : 'Normal - Form hanya buka Sabtu & Minggu'
                                }
                            </p>
                        </div>
                    </div>

                    {/* Toggle Switch */}
                    <button
                        onClick={() => handleToggle(!overrideEnabled)}
                        disabled={saving}
                        className={`relative w-16 h-8 rounded-full transition-all duration-300 ${overrideEnabled ? 'bg-green-500' : 'bg-gray-300'
                            } ${saving ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                        <motion.div
                            className="absolute top-1 w-6 h-6 bg-white rounded-full shadow-md"
                            animate={{ left: overrideEnabled ? '2.25rem' : '0.25rem' }}
                            transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                        />
                    </button>
                </div>

                {/* Current Status Info */}
                <div className={`p-4 rounded-lg mb-4 ${isFormOpen
                        ? 'bg-green-100 border border-green-200'
                        : 'bg-yellow-50 border border-yellow-200'
                    }`}>
                    <div className="flex items-start gap-2">
                        <AlertCircle className={`w-5 h-5 shrink-0 mt-0.5 ${isFormOpen ? 'text-green-600' : 'text-yellow-600'
                            }`} />
                        <div>
                            <p className={`text-sm font-medium ${isFormOpen ? 'text-green-700' : 'text-yellow-700'
                                }`}>
                                Hari ini: <strong>{currentDayName}</strong>
                            </p>
                            <p className={`text-sm ${isFormOpen ? 'text-green-600' : 'text-yellow-600'
                                }`}>
                                {isWeekend
                                    ? '✅ Form pengumpulan project BUKA (jadwal normal)'
                                    : overrideEnabled
                                        ? '✅ Form pengumpulan project BUKA (override aktif)'
                                        : 'Form pengumpulan project TUTUP'
                                }
                            </p>
                        </div>
                    </div>
                </div>

                {/* Override Active Info */}
                <AnimatePresence>
                    {overrideEnabled && (
                        <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            className="mb-4"
                        >
                            <div className="flex items-start gap-2 p-3 bg-green-100 rounded-lg border border-green-200">
                                <Calendar className="w-5 h-5 text-green-600 shrink-0 mt-0.5" />
                                <p className="text-sm text-green-700">
                                    <strong>Override Aktif:</strong> Siswa bisa mengumpulkan project hari ini meskipun bukan Sabtu/Minggu.
                                    Matikan saklar untuk kembali ke jadwal normal.
                                </p>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* Last Updated Info */}
                {updatedBy && (
                    <div className="flex flex-wrap gap-4 pt-4 border-t border-gray-200 text-sm text-gray-500">
                        <div className="flex items-center gap-1.5">
                            <User className="w-4 h-4" />
                            <span>Diubah oleh: <strong>{updatedBy}</strong></span>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <Clock className="w-4 h-4" />
                            <span>{formatDateWIB(updatedAt)}</span>
                        </div>
                    </div>
                )}
            </div>

            {/* Confirmation Modal */}
            <AnimatePresence>
                {showConfirm && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
                        onClick={() => !saving && setShowConfirm(false)}
                    >
                        <motion.div
                            initial={{ scale: 0.9, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.9, opacity: 0 }}
                            className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 ${pendingState ? 'bg-green-100' : 'bg-gray-100'
                                }`}>
                                <Calendar className={`w-8 h-8 ${pendingState ? 'text-green-600' : 'text-gray-600'}`} />
                            </div>

                            <h3 className="text-xl font-bold text-center text-[#2e1a47] mb-2">
                                {pendingState ? 'Buka Form Project?' : 'Tutup Override?'}
                            </h3>

                            <p className="text-gray-600 text-center mb-6">
                                {pendingState
                                    ? 'Form pengumpulan project akan BUKA untuk semua siswa meskipun bukan hari Sabtu/Minggu.'
                                    : 'Form pengumpulan project akan kembali ke jadwal normal (hanya Sabtu & Minggu).'
                                }
                            </p>

                            <div className="flex gap-3">
                                <button
                                    onClick={() => setShowConfirm(false)}
                                    disabled={saving}
                                    className="flex-1 py-3 px-4 bg-gray-100 hover:bg-gray-200 rounded-2xl font-medium text-gray-700 transition-colors disabled:opacity-50"
                                >
                                    Batal
                                </button>
                                <button
                                    onClick={confirmToggle}
                                    disabled={saving}
                                    className={`flex-1 py-3 px-4 rounded-2xl font-medium text-white transition-colors disabled:opacity-50 ${pendingState
                                            ? 'bg-green-500 hover:bg-green-600'
                                            : 'bg-gray-500 hover:bg-gray-600'
                                        }`}
                                >
                                    {saving ? 'Memproses...' : 'Ya, Lanjutkan'}
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </>
    );
}
