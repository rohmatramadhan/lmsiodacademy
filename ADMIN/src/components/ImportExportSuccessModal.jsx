import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle, X, History, Clock, FileSpreadsheet } from 'lucide-react';

/**
 * Modal sukses untuk menampilkan feedback setelah import/export berhasil
 * @param {boolean} show - Status tampil/sembunyikan modal
 * @param {function} onClose - Callback saat modal ditutup
 * @param {string} type - Tipe aksi: "import" atau "export"
 * @param {number} totalRecords - Jumlah data yang diproses
 * @param {string} timestamp - Waktu proses (format ISO atau tanggal readable)
 * @param {function} onViewHistory - Callback saat tombol "Lihat Riwayat" diklik
 * @param {string} fileName - Nama file (khusus untuk export)
 */
export default function ImportExportSuccessModal({ 
    show, 
    onClose, 
    type = "import", 
    totalRecords = 0, 
    timestamp,
    onViewHistory,
    fileName = ""
}) {
    if (!show) return null;

    const isImport = type === "import";
    const title = isImport ? "Import Berhasil!" : "Export Berhasil!";
    const icon = isImport ? FileSpreadsheet : CheckCircle;
    const Icon = icon;

    // Format timestamp ke format yang mudah dibaca
    const formatTime = (time) => {
        if (!time) return new Date().toLocaleString('id-ID');
        const date = new Date(time);
        return date.toLocaleString('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    };

    return (
        <AnimatePresence>
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
                onClick={onClose}
            >
                <motion.div
                    initial={{ scale: 0.8, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.8, opacity: 0 }}
                    transition={{ type: "spring", duration: 0.5 }}
                    className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden"
                    onClick={(e) => e.stopPropagation()}
                >
                    {/* Header dengan animasi icon */}
                    <div className="relative bg-gradient-to-br from-green-50 to-emerald-50 px-6 py-8 text-center border-b border-green-100">
                        {/* Close button */}
                        <button
                            onClick={onClose}
                            className="absolute top-4 right-4 p-1 text-gray-400 hover:text-gray-600 hover:bg-white/50 rounded-lg transition-colors"
                        >
                            <X size={20} />
                        </button>

                        {/* Animated Icon */}
                        <motion.div
                            initial={{ scale: 0 }}
                            animate={{ scale: 1, rotate: 360 }}
                            transition={{ delay: 0.2, type: "spring", stiffness: 200 }}
                            className="inline-flex items-center justify-center w-16 h-16 bg-green-500 rounded-full mb-4"
                        >
                            <Icon className="w-8 h-8 text-white" />
                        </motion.div>

                        <h3 className="text-2xl font-bold text-gray-800 mb-1">{title}</h3>
                        <p className="text-sm text-gray-500">
                            Data berhasil {isImport ? "diimport ke sistem" : "diexport dari sistem"}
                        </p>
                    </div>

                    {/* Body - Info Detail */}
                    <div className="px-6 py-6 space-y-4">
                        {/* Total Records */}
                        <div className="flex items-center justify-between p-4 bg-gray-50 rounded-xl">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
                                    <FileSpreadsheet className="w-5 h-5 text-blue-600" />
                                </div>
                                <div>
                                    <p className="text-xs text-gray-500">Total Data</p>
                                    <p className="text-lg font-bold text-gray-800">{totalRecords} User</p>
                                </div>
                            </div>
                        </div>

                        {/* Timestamp */}
                        <div className="flex items-center justify-between p-4 bg-gray-50 rounded-xl">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 bg-purple-100 rounded-lg flex items-center justify-center">
                                    <Clock className="w-5 h-5 text-purple-600" />
                                </div>
                                <div>
                                    <p className="text-xs text-gray-500">Waktu Proses</p>
                                    <p className="text-sm font-medium text-gray-800">{formatTime(timestamp)}</p>
                                </div>
                            </div>
                        </div>

                        {/* File Name (khusus export) */}
                        {!isImport && fileName && (
                            <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl">
                                <p className="text-xs text-amber-700 font-medium mb-1">File tersimpan:</p>
                                <p className="text-sm text-amber-900 font-mono break-all">{fileName}</p>
                            </div>
                        )}

                        {/* Success Message */}
                        <div className="flex items-start gap-2 p-3 bg-green-50 border border-green-200 rounded-lg">
                            <CheckCircle className="w-5 h-5 text-green-600 mt-0.5 flex-shrink-0" />
                            <p className="text-sm text-green-800">
                                {isImport 
                                    ? "Data berhasil disinkronkan ke Firebase. Anda bisa melihat data baru di daftar user."
                                    : "File berhasil di-download. Anda bisa membuka file Excel untuk melihat datanya."
                                }
                            </p>
                        </div>
                    </div>

                    {/* Footer - Action Buttons */}
                    <div className="px-6 py-4 bg-gray-50 border-t border-gray-100 flex gap-3">
                        {onViewHistory && (
                            <button
                                onClick={() => {
                                    onViewHistory();
                                    onClose();
                                }}
                                className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 bg-white border border-gray-200 rounded-xl font-medium text-gray-700 hover:bg-gray-100 transition-colors"
                            >
                                <History size={16} />
                                Lihat Riwayat
                            </button>
                        )}
                        <button
                            onClick={onClose}
                            className="flex-1 py-2.5 px-4 bg-[#FFC107] text-black rounded-xl font-bold hover:bg-[#ffca28] transition-colors"
                        >
                            Tutup
                        </button>
                    </div>
                </motion.div>
            </motion.div>
        </AnimatePresence>
    );
}
