import React from 'react';
import { motion } from 'framer-motion';

/**
 * Komponen tabel untuk menampilkan preview data import/export
 * Support horizontal scroll dan dynamic columns
 */
export default function PreviewDataTable({ data, isLoading }) {
    if (isLoading) {
        return (
            <div className="bg-gray-50 rounded-lg p-6 border border-gray-200">
                <div className="flex items-center justify-center gap-2 text-gray-400">
                    <div className="animate-spin rounded-full h-4 w-4 border-2 border-gray-400 border-t-transparent"></div>
                    <span className="text-sm">Memuat preview...</span>
                </div>
            </div>
        );
    }

    if (!data || data.length === 0) {
        return (
            <div className="bg-gray-50 rounded-lg p-6 border border-gray-200 text-center text-gray-400 text-sm">
                Tidak ada data preview
            </div>
        );
    }

    // Get all unique keys from data
    const allKeys = Array.from(new Set(data.flatMap(Object.keys)));

    // Prioritize important columns
    const priorityColumns = ['Kode_Redeem', 'Nama_Peserta', 'Program', 'Kode_Kelas', 'Nama_Kelas', 'Role'];
    const sortedKeys = [
        ...priorityColumns.filter(key => allKeys.includes(key)),
        ...allKeys.filter(key => !priorityColumns.includes(key))
    ];

    return (
        <div className="bg-white rounded-lg border border-gray-200 overflow-hidden max-w-[85vw] md:max-w-2xl lg:max-w-4xl xl:max-w-6xl">
            <div className="overflow-x-auto">
                <table className="w-full text-xs">
                    <thead className="bg-gray-50 border-b border-gray-200">
                        <tr>
                            <th className="py-2 px-3 text-left font-semibold text-gray-600 sticky left-0 bg-gray-50 z-10 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.1)]">
                                #
                            </th>
                            {sortedKeys.map((key) => (
                                <th key={key} className="py-2 px-3 text-left font-semibold text-gray-600 whitespace-nowrap">
                                    {key}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                        {data.map((row, idx) => (
                            <motion.tr
                                key={idx}
                                initial={{ opacity: 0, y: -10 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ delay: idx * 0.05 }}
                                className="hover:bg-gray-50 transition-colors"
                            >
                                <td className="py-2 px-3 font-mono text-gray-400 sticky left-0 bg-white group-hover:bg-gray-50 z-10 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.1)]">
                                    {idx + 1}
                                </td>
                                {sortedKeys.map((key) => (
                                    <td key={key} className="py-2 px-3 text-gray-700 whitespace-nowrap max-w-[150px] md:max-w-[200px] truncate" title={row[key]}>
                                        {row[key] !== undefined && row[key] !== null ? String(row[key]) : '-'}
                                    </td>
                                ))}
                            </motion.tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <div className="px-3 py-2 bg-gray-50 border-t border-gray-200 text-xs text-gray-500 text-center">
                Menampilkan {data.length} baris preview
            </div>
        </div>
    );
}
