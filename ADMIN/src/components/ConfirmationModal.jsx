import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle, X } from 'lucide-react';

/**
 * Reusable Confirmation Modal
 * Untuk konfirmasi aksi yang berbahaya seperti delete/rollback
 */
export default function ConfirmationModal({
    isOpen,
    onClose,
    onConfirm,
    title,
    message,
    warning,
    confirmText = "Confirm",
    cancelText = "Cancel",
    danger = false,
    isLoading = false
}) {
    if (!isOpen) return null;

    const handleConfirm = () => {
        onConfirm();
    };

    return (
        <AnimatePresence>
            {isOpen && (
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
                    onClick={onClose}
                >
                    <motion.div
                        initial={{ scale: 0.95, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ scale: 0.95, opacity: 0 }}
                        onClick={(e) => e.stopPropagation()}
                        className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden"
                    >
                        {/* Header */}
                        <div className={`px-6 py-4 border-b flex justify-between items-center ${danger ? 'bg-red-50 border-red-100' : 'bg-gray-50 border-gray-100'
                            }`}>
                            <h3 className={`font-bold text-lg flex items-center gap-2 ${danger ? 'text-red-800' : 'text-gray-800'
                                }`}>
                                {danger && <AlertTriangle size={20} className="text-red-600" />}
                                {title}
                            </h3>
                            <button
                                onClick={onClose}
                                className="text-gray-400 hover:text-gray-600 transition-colors"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        {/* Content */}
                        <div className="p-6 space-y-4">
                            <p className="text-gray-700 leading-relaxed">
                                {message}
                            </p>

                            {warning && (
                                <div className={`rounded-lg p-3 ${danger
                                        ? 'bg-red-50 border border-red-200'
                                        : 'bg-yellow-50 border border-yellow-200'
                                    }`}>
                                    <p className={`text-sm ${danger ? 'text-red-800' : 'text-yellow-800'
                                        }`}>
                                        ⚠️ {warning}
                                    </p>
                                </div>
                            )}
                        </div>

                        {/* Actions */}
                        <div className="px-6 py-4 bg-gray-50 border-t border-gray-100 flex gap-3 justify-end">
                            <button
                                onClick={onClose}
                                disabled={isLoading}
                                className="px-4 py-2 bg-white border border-gray-200 rounded-lg text-sm font-medium hover:bg-gray-50 disabled:opacity-50"
                            >
                                {cancelText}
                            </button>
                            <button
                                onClick={handleConfirm}
                                disabled={isLoading}
                                className={`px-4 py-2 rounded-lg text-sm font-bold disabled:opacity-50 flex items-center gap-2 ${danger
                                        ? 'bg-red-600 text-white hover:bg-red-700'
                                        : 'bg-[#652f8e] text-white hover:bg-[#7e3cb0]'
                                    }`}
                            >
                                {isLoading ? (
                                    <>
                                        <div className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent"></div>
                                        Processing...
                                    </>
                                ) : (
                                    confirmText
                                )}
                            </button>
                        </div>
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    );
}
