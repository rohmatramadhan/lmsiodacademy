import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Clock, FileText, AlertCircle, CheckCircle, Filter } from 'lucide-react';
import PreviewDataTable from './PreviewDataTable';
import { collection, query, where, limit, getDocs } from 'firebase/firestore';
import { db } from '../lib/firebase';

/**
 * Komponen detail card yang muncul saat row di-expand
 * Menampilkan metadata dan preview data dengan lazy loading
 */
export default function LogDetailCard({ log, previewCache, setPreviewCache, onRollback }) {
    const [previewData, setPreviewData] = useState(null);
    const [loadingPreview, setLoadingPreview] = useState(false);

    useEffect(() => {
        // Cek cache dulu
        if (previewCache[log.id]) {
            setPreviewData(previewCache[log.id]);
            return;
        }

        // Fetch preview data hanya jika belum ada di cache
        fetchPreviewData();
    }, [log.id]);

    const fetchPreviewData = async () => {
        setLoadingPreview(true);
        try {
            const target = log.collectionTarget || 'users';

            // Priority: Query berdasarkan Batch ID (paling akurat)
            const batchId = log.metadata?.batchId;

            let q;

            if (log.actionType === 'import' && batchId) {
                // Untuk IMPORT: Filter by Import_Batch_ID (paling akurat!)
                q = query(
                    collection(db, target),
                    where('Import_Batch_ID', '==', batchId),
                    limit(5)
                );
            } else if (log.actionType === 'export') {
                // Untuk EXPORT: Gunakan filter yang tersimpan
                const filters = log.metadata?.filters || {};
                const conditions = [];

                if (filters.Program) {
                    conditions.push(where('Program', '==', filters.Program));
                }
                if (filters.Kode_Basis) {
                    conditions.push(where('Kode_Basis', '==', filters.Kode_Basis));
                }
                if (filters.Kode_Kelas) {
                    conditions.push(where('Kode_Kelas', '==', filters.Kode_Kelas));
                }

                if (conditions.length > 0) {
                    q = query(collection(db, target), ...conditions, limit(5));
                } else {
                    q = query(collection(db, target), limit(5));
                }
            } else {
                // Fallback: Ambil 5 data pertama (untuk log lama tanpa batch ID)
                q = query(collection(db, target), limit(5));
            }

            const snapshot = await getDocs(q);
            const data = snapshot.docs.map(doc => doc.data());

            // Cache hasil
            setPreviewCache(prev => ({ ...prev, [log.id]: data }));
            setPreviewData(data);
        } catch (err) {
            console.error('Error fetching preview:', err);
            setPreviewData([]);
        } finally {
            setLoadingPreview(false);
        }
    };

    const formatDuration = (ms) => {
        if (!ms) return '-';
        if (ms < 1000) return `${ms}ms`;
        return `${(ms / 1000).toFixed(1)}s`;
    };

    const formatFileSize = (bytes) => {
        if (!bytes) return '-';
        if (bytes < 1024) return `${bytes} B`;
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    };

    return (
        <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="bg-gray-50 border-t border-gray-100"
        >
            <div className="p-4 space-y-4">
                {/* Metadata Section */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {/* File Info */}
                    <div className="bg-white rounded-lg p-3 border border-gray-200">
                        <div className="flex items-center gap-2 mb-2">
                            <FileText size={14} className="text-gray-400" />
                            <span className="text-xs font-semibold text-gray-600">File Info</span>
                        </div>
                        <div className="space-y-1">
                            <p className="text-xs text-gray-500">
                                <span className="font-medium">Nama:</span>{' '}
                                <span className="font-mono">{log.metadata?.fileName || '-'}</span>
                            </p>
                            <p className="text-xs text-gray-500">
                                <span className="font-medium">Ukuran:</span>{' '}
                                {formatFileSize(log.metadata?.fileSize)}
                            </p>
                        </div>
                    </div>

                    {/* Performance Info */}
                    <div className="bg-white rounded-lg p-3 border border-gray-200">
                        <div className="flex items-center gap-2 mb-2">
                            <Clock size={14} className="text-gray-400" />
                            <span className="text-xs font-semibold text-gray-600">Performance</span>
                        </div>
                        <div className="space-y-1">
                            <p className="text-xs text-gray-500">
                                <span className="font-medium">Durasi:</span>{' '}
                                {formatDuration(log.metadata?.duration)}
                            </p>
                            <p className="text-xs text-gray-500">
                                <span className="font-medium">Data/detik:</span>{' '}
                                {log.metadata?.duration ? Math.round((log.totalRecords / log.metadata.duration) * 1000) : '-'}
                            </p>
                        </div>
                    </div>

                    {/* Filter Info (untuk export) */}
                    {log.actionType === 'export' && log.metadata?.filters && Object.keys(log.metadata.filters).length > 0 && (
                        <div className="bg-white rounded-lg p-3 border border-gray-200">
                            <div className="flex items-center gap-2 mb-2">
                                <Filter size={14} className="text-gray-400" />
                                <span className="text-xs font-semibold text-gray-600">Filter yang Digunakan</span>
                            </div>
                            <div className="space-y-1">
                                {Object.entries(log.metadata.filters).map(([key, value]) => (
                                    <p key={key} className="text-xs text-gray-500">
                                        <span className="font-medium">{key}:</span>{' '}
                                        <span className="font-mono">{value}</span>
                                    </p>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {/* Error Message (jika failed) */}
                {log.status === 'failed' && log.errorMessage && (
                    <div className="bg-red-50 border border-red-200 rounded-lg p-3">
                        <div className="flex items-start gap-2">
                            <AlertCircle size={16} className="text-red-600 flex-shrink-0 mt-0.5" />
                            <div className="flex-1">
                                <p className="text-xs font-semibold text-red-800 mb-1">Error Detail</p>
                                <p className="text-xs text-red-700 font-mono whitespace-pre-wrap break-words">
                                    {log.errorMessage}
                                </p>
                            </div>
                        </div>
                    </div>
                )}

                {/* Preview Data Section (hanya untuk success) */}
                {log.status === 'success' && (
                    <div>
                        <div className="flex items-center gap-2 mb-2">
                            <CheckCircle size={14} className="text-green-600" />
                            <span className="text-sm font-semibold text-gray-700">Preview Data</span>
                            <span className="text-xs text-gray-400">
                                (5 baris pertama dari {log.totalRecords} total)
                            </span>
                        </div>
                        <PreviewDataTable data={previewData} isLoading={loadingPreview} />
                    </div>
                )}

                {/* Rollback Button (hanya untuk import yang success dan belum di-rollback) */}
                {log.actionType === 'import' && log.status === 'success' && log.status !== 'rolled_back' && (
                    <div className="pt-4 border-t border-gray-200">
                        <button
                            onClick={() => onRollback && onRollback(log)}
                            className="w-full px-4 py-2 bg-red-50 text-red-700 rounded-lg hover:bg-red-100 transition-colors flex items-center justify-center gap-2 text-sm font-medium border border-red-200"
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M3 6h18"></path>
                                <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path>
                                <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path>
                            </svg>
                            Rollback Import (Hapus Data)
                        </button>
                    </div>
                )}
            </div>
        </motion.div>
    );
}
