import { useState, useEffect } from 'react';
import { Power, AlertTriangle, Clock, User, Save } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../hooks/useAuth';
import { getMaintenanceStatus, setMaintenanceStatus, subscribeToMaintenance } from '../services/maintenanceService';

export default function MaintenanceToggle() {
    const { user } = useAuth();
    const [enabled, setEnabled] = useState(false);
    const [message, setMessage] = useState('Sistem sedang dalam maintenance. Silakan coba beberapa saat lagi.');
    const [updatedBy, setUpdatedBy] = useState('');
    const [updatedAt, setUpdatedAt] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [showConfirm, setShowConfirm] = useState(false);
    const [pendingState, setPendingState] = useState(null);

    useEffect(() => {
        // Subscribe to realtime updates
        const unsubscribe = subscribeToMaintenance((status) => {
            setEnabled(status.enabled);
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
            await setMaintenanceStatus(pendingState, message, user?.name || 'Unknown');
            setShowConfirm(false);
        } catch (error) {
            alert('Gagal mengubah status maintenance: ' + error.message);
        } finally {
            setSaving(false);
            setPendingState(null);
        }
    };

    const handleSaveMessage = async () => {
        setSaving(true);
        try {
            await setMaintenanceStatus(enabled, message, user?.name || 'Unknown');
        } catch (error) {
            alert('Gagal menyimpan pesan: ' + error.message);
        } finally {
            setSaving(false);
        }
    };

    const formatDate = (date) => {
        if (!date) return '-';
        return new Intl.DateTimeFormat('id-ID', {
            dateStyle: 'medium',
            timeStyle: 'short'
        }).format(date);
    };

    if (loading) {
        return (
            <div className="bg-white rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 border border-gray-100 p-6">
                <div className="flex items-center justify-center py-8">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#d32f2f]"></div>
                </div>
            </div>
        );
    }

    return (
        <>
            <div className={`rounded-2xl shadow-sm border-2 p-6 transition-all ${enabled
                ? 'bg-red-50 border-red-300'
                : 'bg-white border-gray-100'
                }`}>
                {/* Header */}
                <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center gap-3">
                        <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${enabled ? 'bg-red-500' : 'bg-gray-200'
                            }`}>
                            <Power className={`w-6 h-6 ${enabled ? 'text-white' : 'text-gray-500'}`} />
                        </div>
                        <div>
                            <h3 className="font-black text-gray-900 tracking-tighter uppercase text-sm">Maintenance Mode</h3>
                            <p className={`text-[10px] font-bold uppercase tracking-wider ${enabled ? 'text-red-500' : 'text-gray-400'}`}>
                                {enabled ? 'AKTIF - LMS tidak bisa diakses user' : 'Non-aktif - LMS berjalan normal'}
                            </p>
                        </div>
                    </div>

                    {/* Toggle Switch */}
                    <button
                        onClick={() => handleToggle(!enabled)}
                        disabled={saving}
                        className={`relative w-16 h-8 rounded-full transition-all duration-300 ${enabled ? 'bg-red-500' : 'bg-gray-300'
                            } ${saving ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                        <motion.div
                            className="absolute top-1 w-6 h-6 bg-white rounded-full shadow-md"
                            animate={{ left: enabled ? '2.25rem' : '0.25rem' }}
                            transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                        />
                    </button>
                </div>

                {/* Warning when enabled */}
                <AnimatePresence>
                    {enabled && (
                        <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            className="mb-4"
                        >
                            <div className="flex items-start gap-2 p-3 bg-red-100 rounded-lg border border-red-200">
                                <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                                <p className="text-sm text-red-700">
                                    <strong>Perhatian:</strong> Semua siswa dan mentor tidak dapat mengakses LMS saat ini.
                                    Hanya Admin yang bisa masuk ke sistem.
                                </p>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* Message Input */}
                <div className="space-y-2 mb-4">
                    <label className="text-sm font-medium text-gray-700">Pesan Maintenance</label>
                    <textarea
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        className="w-full p-3 border border-gray-200 rounded-lg resize-none focus:ring-2 focus:ring-[#d32f2f] focus:border-transparent transition-all"
                        rows={3}
                        placeholder="Tulis pesan yang akan ditampilkan kepada user..."
                    />
                    <button
                        onClick={handleSaveMessage}
                        disabled={saving}
                        className="flex items-center gap-2 px-4 py-2 bg-gray-100 hover:bg-gray-200 rounded-lg text-sm font-medium text-gray-700 transition-colors disabled:opacity-50"
                    >
                        <Save className="w-4 h-4" />
                        {saving ? 'Menyimpan...' : 'Simpan Pesan'}
                    </button>
                </div>

                {/* Last Updated Info */}
                {updatedBy && (
                    <div className="flex flex-wrap gap-4 pt-4 border-t border-gray-200 text-sm text-gray-500">
                        <div className="flex items-center gap-1.5">
                            <User className="w-4 h-4" />
                            <span>Diubah oleh: <strong>{updatedBy}</strong></span>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <Clock className="w-4 h-4" />
                            <span>{formatDate(updatedAt)}</span>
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
                            <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 ${pendingState ? 'bg-red-100' : 'bg-green-100'
                                }`}>
                                <Power className={`w-8 h-8 ${pendingState ? 'text-red-600' : 'text-green-600'}`} />
                            </div>

                            <h3 className="text-xl font-bold text-center text-[#2e1a47] mb-2">
                                {pendingState ? 'Aktifkan Maintenance?' : 'Nonaktifkan Maintenance?'}
                            </h3>

                            <p className="text-gray-600 text-center mb-6">
                                {pendingState
                                    ? 'Semua siswa dan mentor tidak akan bisa mengakses LMS sampai maintenance dinonaktifkan.'
                                    : 'LMS akan kembali dapat diakses oleh semua user.'}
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
                                        ? 'bg-red-500 hover:bg-red-600'
                                        : 'bg-green-500 hover:bg-green-600'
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
