import React from 'react';
import { X, AlertCircle, CheckCircle, HelpCircle } from 'lucide-react';

export default function Modal({ isOpen, type = 'alert', title, message, onConfirm, onCancel, confirmText = 'OK', cancelText = 'Batal' }) {
    if (!isOpen) return null;

    const isConfirm = type === 'confirm';

    return (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in">
            <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden transform transition-all scale-100 animate-slide-up">
                {/* Header */}
                <div className={`p-4 flex items-center gap-3 ${isConfirm ? 'bg-purple-50' : 'bg-red-50'}`}>
                    {isConfirm ? (
                        <HelpCircle className="w-6 h-6 text-[#652f8e]" />
                    ) : (
                        <AlertCircle className="w-6 h-6 text-red-600" />
                    )}
                    <h3 className={`font-bold text-lg ${isConfirm ? 'text-[#2e1a47]' : 'text-red-700'}`}>
                        {title || (isConfirm ? 'Konfirmasi' : 'Peringatan')}
                    </h3>
                    <button onClick={onCancel} className="ml-auto text-gray-400 hover:text-gray-600 transition">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Body */}
                <div className="p-6">
                    <p className="text-gray-600 leading-relaxed text-sm md:text-base">
                        {message}
                    </p>
                </div>

                {/* Footer */}
                <div className="p-4 bg-gray-50 flex justify-end gap-3 border-t">
                    {isConfirm && (
                        <button
                            onClick={onCancel}
                            className="px-4 py-2 rounded-lg font-semibold text-gray-600 hover:bg-gray-200 transition"
                        >
                            {cancelText}
                        </button>
                    )}
                    <button
                        onClick={onConfirm}
                        className={`px-6 py-2 rounded-lg font-bold text-white shadow-md transition transform active:scale-95 ${isConfirm
                                ? 'bg-[#652f8e] hover:bg-[#502570]'
                                : 'bg-red-600 hover:bg-red-700'
                            }`}
                    >
                        {confirmText}
                    </button>
                </div>
            </div>
        </div>
    );
}
