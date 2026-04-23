import React, { useState, useEffect, useMemo } from 'react';
import { Download, Search, RefreshCw, AlertTriangle, Calendar, X, Trash2, Users, User, Mail, Phone, Briefcase, Package, CreditCard, Clock, ArrowRight } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import * as XLSX from 'xlsx';
import { useSalesData } from '../../hooks/useSalesData';
import { useAuth } from '../../hooks/useAuth';
import { deleteDoc, doc, writeBatch } from 'firebase/firestore';
import { salesDb } from '../../lib/firebase';
import Swal from 'sweetalert2';

export default function SalesList() {
    const [filterDate, setFilterDate] = useState({ type: 'current', start: '', end: '' });
    const [filterProduct, setFilterProduct] = useState('all');
    const [filterClass, setFilterClass] = useState('');

    const { user } = useAuth();
    const isAdmin = user?.role === 'admin';

    const [currentPage, setCurrentPage] = useState(1);
    const ITEMS_PER_PAGE = 20;

    const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
    const [showDateModal, setShowDateModal] = useState(false);
    const [tempDateRange, setTempDateRange] = useState({ start: '', end: '' });

    const [selectedIds, setSelectedIds] = useState([]);
    const [isRepeatOnly, setIsRepeatOnly] = useState(false);
    const [viewTransaction, setViewTransaction] = useState(null);
    const [viewRepeatTransactions, setViewRepeatTransactions] = useState(null);

    const { salesData, filteredData, availableClasses, loading, error, refetch } = useSalesData(filterDate, filterProduct, filterClass);

    // Calculate Repeat Buyer Counts from ALL salesData
    const repeatCounts = useMemo(() => {
        const counts = {};
        salesData.forEach(item => {
            const email = String(item.Customer_Email || '').toLowerCase();
            if (email) counts[email] = (counts[email] || 0) + 1;
        });
        return counts;
    }, [salesData]);

    // Apply Repeat Buyer Filter
    const finalFilteredData = useMemo(() => {
        if (!isRepeatOnly) return filteredData;
        
        const grouped = {};
        filteredData.forEach(item => {
            const email = String(item.Customer_Email || '').toLowerCase();
            if ((repeatCounts[email] || 0) > 1) {
                if (!grouped[email]) {
                    grouped[email] = {
                        isGroup: true,
                        id: email,
                        Customer_Name: item.Customer_Name,
                        Customer_Email: item.Customer_Email,
                        Customer_Mobile: item.Customer_Mobile,
                        Timestamp: item.Timestamp,
                        Total_Nilai: 0,
                        Total_Qty: 0,
                        transactions: []
                    };
                }
                const g = grouped[email];
                g.transactions.push(item);
                g.Total_Nilai += Number(item.Harga_Final || item.Amount || 0);
                g.Total_Qty += Number(item.Qty || 1);
                
                if (new Date(item.Timestamp) > new Date(g.Timestamp)) {
                    g.Timestamp = item.Timestamp;
                    g.Customer_Name = item.Customer_Name;
                }
            }
        });
        
        return Object.values(grouped).sort((a, b) => new Date(b.Timestamp) - new Date(a.Timestamp));
    }, [filteredData, isRepeatOnly, repeatCounts]);

    // Get current items for selection
    const currentItems = finalFilteredData.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);

    const toggleSelectAll = () => {
        if (selectedIds.length === currentItems.length) {
            setSelectedIds([]);
        } else {
            setSelectedIds(currentItems.map(item => item.id));
        }
    };

    const toggleSelect = (id) => {
        setSelectedIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);
    };

    // Reset pagination and selection when filter changes
    useEffect(() => {
        setCurrentPage(1);
        setSelectedIds([]);
    }, [finalFilteredData]);

    const handleBulkDelete = async () => {
        if (!isAdmin || selectedIds.length === 0) return;

        const result = await Swal.fire({
            title: `Hapus ${selectedIds.length} Transaksi?`,
            text: `Data yang dicentang akan dihapus permanen dari sistem. Tindakan ini tidak dapat dibatalkan.`,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#6b7280',
            confirmButtonText: 'Ya, Hapus Semua!',
            cancelButtonText: 'Batal'
        });

        if (result.isConfirmed) {
            try {
                Swal.fire({ title: 'Menghapus...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
                
                const batch = writeBatch(salesDb);
                selectedIds.forEach(id => {
                    batch.delete(doc(salesDb, "sales_transactions", id));
                });
                
                await batch.commit();
                await refetch();
                setSelectedIds([]);
                Swal.fire('Berhasil!', `${selectedIds.length} transaksi telah dihapus.`, 'success');
            } catch (err) {
                console.error("Error bulk deleting transactions:", err);
                Swal.fire('Gagal!', 'Terjadi kesalahan saat menghapus data masal.', 'error');
            }
        }
    };

    const handleDelete = async (id, name) => {
        if (!isAdmin) return;

        const result = await Swal.fire({
            title: 'Hapus Transaksi?',
            text: `Data transaksi ${name} akan dihapus permanen dari sistem.`,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#6b7280',
            confirmButtonText: 'Ya, Hapus!',
            cancelButtonText: 'Batal'
        });

        if (result.isConfirmed) {
            try {
                Swal.fire({ title: 'Menghapus...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
                await deleteDoc(doc(salesDb, "sales_transactions", id));
                await refetch();
                Swal.fire('Berhasil!', 'Transaksi telah dihapus.', 'success');
            } catch (err) {
                console.error("Error deleting transaction:", err);
                Swal.fire('Gagal!', 'Terjadi kesalahan saat menghapus data.', 'error');
            }
        }
    };

    const formatRupiah = (val) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val || 0);

    const executeExport = (type) => {
        let dataToExport = [];
        
        switch(type) {
            case 'all':
                dataToExport = salesData; // semua data murni tanpa filter
                break;
            case 'filtered':
                dataToExport = filteredData;
                break;
            case 'addon_only':
                dataToExport = filteredData.filter(d => Number(d.Harga_Addon || d.HargaAddon) > 0);
                break;
            default:
                dataToExport = filteredData;
        }

        if (!dataToExport.length) {
            alert('Tidak ada data untuk diekspor pada pilihan ini.');
            setIsExportMenuOpen(false);
            return;
        }
        
        const exportParsedData = dataToExport.map(item => ({
            'Waktu Transaksi': item.Timestamp ? new Date(item.Timestamp).toLocaleString('id-ID') : '-',
            'Nama Peserta': item.Customer_Name,
            'Email': item.Customer_Email,
            'Telepon': item.Customer_Mobile,
            'Kode Kelas': item.Kode_Kelas,
            'Nama Kelas': item.Nama_Kelas,
            'Jenis Produk': item.Jenis_Produk,
            'Nilai Transaksi': Number(item.Harga_Final || item.Amount) || 0,
            'Harga Addon Saja': Number(item.Harga_Addon || item.HargaAddon) || 0,
            'Status': item.Status_Transaksi,
            'Pekerjaan': item.Info_Pekerjaan
        }));

        const ws = XLSX.utils.json_to_sheet(exportParsedData);
        ws['!cols'] = [{ wch: 20 }, { wch: 25 }, { wch: 25 }, { wch: 15 }, { wch: 15 }, { wch: 30 }, { wch: 15 }, { wch: 15 }, { wch: 15 }, { wch: 15 }, { wch: 20 }];
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Sales Data");
        XLSX.writeFile(wb, `Sales_Report_${type}_${new Date().getTime()}.xlsx`);
        setIsExportMenuOpen(false);
    };

    if (loading) {
        return (
            <div className="flex h-64 items-center justify-center text-gray-400">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#652f8e] mr-3"></div>
                Memuat Detail Transaksi...
            </div>
        );
    }

    if (error) {
        return (
            <div className="bg-red-50 text-red-600 p-4 rounded-xl flex items-center gap-3">
                <AlertTriangle /> {error}
            </div>
        );
    }

    return (
        <div className="space-y-6 animate-in fade-in duration-300">
            {/* Filters */}
            {/* Filters - Single Row Layout */}
            <div className="bg-white p-3 rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 overflow-x-auto">
                <div className="flex items-center gap-3 min-w-max">
                    {/* Date Selection */}
                    <div className="flex items-center gap-2">
                        <select
                            value={filterDate.type === 'custom' ? 'custom' : filterDate.type}
                            onChange={(e) => {
                                if (e.target.value === 'custom') {
                                    setTempDateRange({ start: filterDate.start || '', end: filterDate.end || '' });
                                    setShowDateModal(true);
                                } else {
                                    setFilterDate({ type: e.target.value, start: '', end: '' });
                                }
                            }}
                            className="bg-gray-50 border border-gray-200 rounded-xl px-2.5 py-2 text-xs font-bold focus:ring-2 focus:ring-[#652f8e]/20 outline-none cursor-pointer"
                        >
                            <option value="current">Bulan Berjalan</option>
                            <option value="previous">Bulan Lalu</option>
                            <option value="all">Semua Waktu</option>
                            <option value="custom">Custom...</option>
                        </select>
                        
                        {filterDate.type === 'custom' && (
                            <button 
                                onClick={() => {
                                    setTempDateRange({ start: filterDate.start || '', end: filterDate.end || '' });
                                    setShowDateModal(true);
                                }}
                                className="flex items-center gap-1.5 px-3 py-2 bg-purple-50 border border-purple-100 text-[#652f8e] text-xs font-bold rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] hover:bg-purple-100 transition-colors"
                            >
                                <Calendar size={14} />
                                {filterDate.start ? new Date(filterDate.start).toLocaleDateString('id-ID') : 'Awal'} 
                                <span className="text-gray-400 font-normal mx-0.5">-</span> 
                                {filterDate.end ? new Date(filterDate.end).toLocaleDateString('id-ID') : 'Akhir'}
                            </button>
                        )}
                    </div>

                    <div className="w-[1px] h-6 bg-gray-100 mx-1"></div>

                    {/* Product Type */}
                    <select
                        value={filterProduct}
                        onChange={(e) => setFilterProduct(e.target.value)}
                        className="bg-gray-50 border border-gray-200 rounded-xl px-2.5 py-2 text-xs font-bold focus:ring-2 focus:ring-[#652f8e]/20 outline-none cursor-pointer"
                    >
                        <option value="all">Produk</option>
                        <option value="BOOTCAMP">Bootcamp</option>
                        <option value="WPB">WPB</option>
                        <option value="VIDEO_LEARNING">Video</option>
                    </select>

                    {/* Search Class */}
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-3.5 h-3.5" />
                        <input
                            type="text"
                            placeholder="Cari Kelas..."
                            list="class-list"
                            value={filterClass}
                            onChange={(e) => setFilterClass(e.target.value)}
                            className="bg-gray-50 border border-gray-200 rounded-xl pl-9 pr-4 py-2 text-xs focus:ring-2 focus:ring-[#652f8e]/20 outline-none w-40 font-medium"
                        />
                        <datalist id="class-list">
                            {availableClasses.map(cls => (
                                <option key={cls} value={cls} />
                            ))}
                        </datalist>
                    </div>

                    <div className="w-[1px] h-6 bg-gray-100 mx-1"></div>

                    {/* Repeat Buyer Toggle */}
                    <button 
                        onClick={() => setIsRepeatOnly(!isRepeatOnly)}
                        className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all flex items-center gap-2 shrink-0
                            ${isRepeatOnly 
                                ? 'bg-[#652f8e] text-white border-[#652f8e] shadow-sm' 
                                : 'bg-white text-gray-600 border-gray-200 hover:border-[#652f8e]'}`}
                    >
                        <Users size={14} className={isRepeatOnly ? 'text-white' : 'text-[#652f8e]'} />
                        Repeat Buyer
                    </button>

                    <div className="flex-1"></div>

                    {/* Actions */}
                    <div className="flex items-center gap-2">
                        <button onClick={refetch} className="p-2 border border-gray-200 text-gray-500 rounded-xl hover:bg-gray-50 transition-colors" title="Refresh">
                            <RefreshCw size={16} />
                        </button>
                        
                        <button 
                            onClick={() => setIsExportMenuOpen(true)}
                            className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 transition shadow-sm"
                        >
                            <Download size={14} /> Eksport
                        </button>
                    </div>
                </div>
            </div>

            {/* Detailed Transaction Table */}
            <div className="bg-white p-5 rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100">
                <div className="flex justify-between items-center mb-4">
                    <h3 className="text-md font-bold text-[#2e1a47]">
                        Rincian Transaksi ({filteredData.length} Data)
                    </h3>
                    <p className="text-sm text-gray-500">Pilih filter di atas untuk mengekspor atau melihat rekap kelas spesifik.</p>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left border-collapse">
                        <thead className="bg-[#fcf8ff] text-[#652f8e] text-xs uppercase">
                            <tr>
                                {isAdmin && (
                                    <th className="px-4 py-3 border-b text-center w-10">
                                        <input 
                                            type="checkbox" 
                                            className="rounded border-gray-300 text-[#652f8e] focus:ring-[#652f8e]"
                                            checked={currentItems.length > 0 && selectedIds.length === currentItems.length}
                                            onChange={toggleSelectAll}
                                        />
                                    </th>
                                )}
                                <th className="px-4 py-3 border-b">Tanggal</th>
                                <th className="px-4 py-3 border-b">Peserta</th>
                                <th className="px-4 py-3 border-b">Kelas & Produk</th>
                                <th className="px-4 py-3 border-b">Nilai Transaksi</th>
                                <th className="px-4 py-3 border-b text-center">Qty</th>
                                {isAdmin && <th className="px-4 py-3 border-b text-center">Aksi</th>}
                            </tr>
                        </thead>
                        <tbody>
                            {currentItems.map((row, idx) => (
                                <tr 
                                    key={row.id || idx} 
                                    onClick={() => row.isGroup ? setViewRepeatTransactions(row) : setViewTransaction(row)}
                                    className={`border-b transition duration-300 ease-in-out hover:bg-purple-50/30 cursor-pointer ${selectedIds.includes(row.id) ? 'bg-purple-50/50' : ''}`}
                                >
                                    {isAdmin && (
                                        <td className="px-4 py-3 text-center" onClick={(e) => e.stopPropagation()}>
                                            {!row.isGroup && (
                                                <input 
                                                    type="checkbox" 
                                                    className="rounded border-gray-300 text-[#652f8e] focus:ring-[#652f8e]"
                                                    checked={selectedIds.includes(row.id)}
                                                    onChange={() => toggleSelect(row.id)}
                                                />
                                            )}
                                        </td>
                                    )}
                                    <td className="px-4 py-3 whitespace-nowrap text-gray-500">
                                        {row.Timestamp ? new Date(row.Timestamp).toLocaleDateString('id-ID') : '-'}
                                    </td>
                                    <td className="px-4 py-3">
                                        <div className="flex items-center gap-2">
                                            <p className="font-semibold text-gray-800">{row.Customer_Name}</p>
                                            {row.isGroup ? (
                                                <span className="px-1.5 py-0.5 bg-purple-50 text-[#652f8e] text-[9px] font-extrabold rounded border border-purple-100 whitespace-nowrap uppercase" title="Repeat Buyer">
                                                    Repeat {row.transactions.length}x
                                                </span>
                                            ) : (
                                                (repeatCounts[String(row.Customer_Email || '').toLowerCase()] || 0) > 1 && (
                                                    <span className="px-1.5 py-0.5 bg-purple-50 text-[#652f8e] text-[9px] font-extrabold rounded border border-purple-100 whitespace-nowrap uppercase" title="Repeat Buyer">
                                                        Repeat {repeatCounts[String(row.Customer_Email || '').toLowerCase()]}x
                                                    </span>
                                                )
                                            )}
                                        </div>
                                        <p className="text-xs text-gray-500">{row.Customer_Email}</p>
                                    </td>
                                    <td className="px-4 py-3">
                                        {row.isGroup ? (
                                            <>
                                                <span className="inline-block px-2 py-1 rounded text-[10px] font-bold mb-1 bg-purple-100 text-purple-700">
                                                    MULTIPLE KELAS
                                                </span>
                                                <p className="font-medium text-gray-800">{row.transactions.length} Transaksi</p>
                                                <p className="text-xs text-gray-500">Klik untuk melihat riwayat</p>
                                            </>
                                        ) : (
                                            <>
                                                <span className={`inline-block px-2 py-1 rounded text-[10px] font-bold mb-1 
                                                    ${String(row.Jenis_Produk).toUpperCase() === 'BOOTCAMP' ? 'bg-orange-100 text-orange-700' : 'bg-blue-100 text-blue-700'}`}>
                                                    {row.Jenis_Produk || '-'}
                                                </span>
                                                <p className="font-medium text-gray-800">{row.Kode_Kelas}</p>
                                                <p className="text-xs text-gray-500 truncate max-w-xs">{row.Nama_Kelas}</p>
                                            </>
                                        )}
                                    </td>
                                    <td className="px-4 py-3 text-green-600 font-medium">
                                        {formatRupiah(row.isGroup ? row.Total_Nilai : Number(row.Harga_Final || row.Amount || 0))} 
                                        {!row.isGroup && Number(row.Harga_Addon || 0) > 0 && (
                                            <span className="block text-[10px] text-purple-600">termasuk Addon</span>
                                        )}
                                    </td>
                                    <td className="px-4 py-3 text-center font-bold">
                                        {row.isGroup ? row.Total_Qty : (row.Qty || 1)}
                                    </td>
                                    {isAdmin && (
                                        <td className="px-4 py-3 text-center" onClick={(e) => e.stopPropagation()}>
                                            {!row.isGroup && (
                                                <button 
                                                    onClick={() => handleDelete(row.id, row.Customer_Name)}
                                                    className="p-1.5 text-gray-300 hover:text-red-500 hover:bg-red-50 rounded-xl transition-all"
                                                    title="Hapus Transaksi"
                                                >
                                                    <Trash2 size={16} />
                                                </button>
                                            )}
                                        </td>
                                    )}
                                </tr>
                            ))}
                            {finalFilteredData.length === 0 && (
                                <tr>
                                    <td colSpan={isAdmin ? "7" : "6"} className="text-center py-8 text-gray-400 font-medium">
                                        Tidak ada data yang cocok dengan filter atau kriteria Repeat Buyer saat ini.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Pagination Controls */}
                {finalFilteredData.length > ITEMS_PER_PAGE && (
                    <div className="flex justify-between items-center mt-4 pt-4 border-t border-gray-100">
                        <span className="text-sm text-gray-500">
                            Menampilkan {(currentPage - 1) * ITEMS_PER_PAGE + 1} - {Math.min(currentPage * ITEMS_PER_PAGE, finalFilteredData.length)} dari {finalFilteredData.length} transaksi
                        </span>
                        <div className="flex gap-2">
                            <button 
                                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                                disabled={currentPage === 1}
                                className="px-3 py-1 border border-gray-200 rounded text-sm disabled:opacity-50 hover:bg-gray-50"
                            >
                                Sebelumnya
                            </button>
                            <button 
                                onClick={() => setCurrentPage(p => p + 1)}
                                disabled={currentPage * ITEMS_PER_PAGE >= finalFilteredData.length}
                                className="px-3 py-1 border border-gray-200 rounded text-sm disabled:opacity-50 hover:bg-gray-50"
                            >
                                Berikutnya
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* Modal Export */}
            {isExportMenuOpen && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
                    <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200">
                        <div className="px-6 py-5 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
                            <h3 className="font-bold text-[#2e1a47] text-lg flex items-center gap-2">
                                <Download size={20} className="text-emerald-600" /> Opsi Eksport Excel
                            </h3>
                            <button 
                                onClick={() => setIsExportMenuOpen(false)}
                                className="text-gray-400 hover:text-gray-600 p-1 rounded-full hover:bg-gray-100 transition"
                            >
                                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                            </button>
                        </div>
                        <div className="p-6 space-y-3">
                            <button 
                                onClick={() => executeExport('all')} 
                                className="w-full text-left px-5 py-4 border border-gray-200 rounded-xl hover:border-emerald-500 hover:bg-emerald-50 hover:shadow-sm transition group"
                            >
                                <div className="font-bold text-gray-800 group-hover:text-emerald-700 mb-1">Unduh Semua Data (Tanpa Filter)</div>
                                <div className="text-xs text-gray-500">Mengekspor {salesData.length} baris master data penjualan murni tanpa batasan apapun.</div>
                            </button>

                            <button 
                                onClick={() => executeExport('filtered')} 
                                className="w-full text-left px-5 py-4 border border-gray-200 rounded-xl hover:border-emerald-500 hover:bg-emerald-50 hover:shadow-sm transition group"
                            >
                                <div className="font-bold text-gray-800 group-hover:text-emerald-700 mb-1">Unduh Sesuai Filter Saat Ini</div>
                                <div className="text-xs text-gray-500">Hanya mengekspor {filteredData.length} baris data sesuai kelas, bulan, dan produk yang tampil di layar.</div>
                            </button>

                            <button 
                                onClick={() => executeExport('addon_only')} 
                                className="w-full text-left px-5 py-4 border border-gray-200 rounded-xl hover:border-emerald-500 hover:bg-emerald-50 hover:shadow-sm transition group"
                            >
                                <div className="font-bold text-gray-800 group-hover:text-emerald-700 mb-1">Unduh Khusus Data Addon Saja</div>
                                <div className="text-xs text-gray-500">Menyortir hasil filter saat ini, dengan hanya menyisakan baris transaksi bernilai Addon lebih dari 0.</div>
                            </button>
                        </div>
                        <div className="px-6 py-4 bg-gray-50 border-t border-gray-100 flex justify-end">
                            <button 
                                onClick={() => setIsExportMenuOpen(false)}
                                className="px-4 py-2 font-medium text-gray-600 hover:text-gray-800 transition"
                            >
                                Batalkan
                            </button>
                        </div>
                    </div>
                </div>
            )}
            {/* Custom Date Filter Modal */}
            <AnimatePresence>
                {showDateModal && (
                    <motion.div
                        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
                    >
                        <motion.div
                            initial={{ scale: 0.95 }} animate={{ scale: 1 }} exit={{ scale: 0.95 }}
                            className="bg-white rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden"
                        >
                            <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-gray-50">
                                <h3 className="font-bold text-lg text-[#2e1a47]">Filter Rentang Tanggal</h3>
                                <button onClick={() => setShowDateModal(false)} className="text-gray-400 hover:text-red-500 transition-colors">
                                    <X size={20} />
                                </button>
                            </div>
                            <div className="p-6 space-y-4">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Dari Tanggal</label>
                                    <input 
                                        type="date" 
                                        value={tempDateRange.start} 
                                        onChange={e => setTempDateRange(prev => ({ ...prev, start: e.target.value }))}
                                        className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-[#652f8e] outline-none"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Sampai Tanggal</label>
                                    <input 
                                        type="date" 
                                        value={tempDateRange.end} 
                                        onChange={e => setTempDateRange(prev => ({ ...prev, end: e.target.value }))}
                                        className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-[#652f8e] outline-none"
                                    />
                                </div>
                            </div>
                            <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-3 bg-gray-50">
                                <button
                                    onClick={() => setShowDateModal(false)}
                                    className="px-4 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-100 rounded-xl"
                                >
                                    Batal
                                </button>
                                <button
                                    onClick={() => {
                                        setFilterDate({ type: 'custom', start: tempDateRange.start, end: tempDateRange.end });
                                        setShowDateModal(false);
                                    }}
                                    className="px-4 py-2 text-sm font-bold text-white bg-[#652f8e] hover:bg-[#522573] rounded-xl"
                                >
                                    Terapkan Filter
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Bulk Action Bar */}
            <AnimatePresence>
                {isAdmin && selectedIds.length > 0 && (
                    <motion.div
                        initial={{ y: 100, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: 100, opacity: 0 }}
                        className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[150] w-[90%] max-w-lg bg-gray-900/95 backdrop-blur-md text-white px-6 py-4 rounded-2xl shadow-2xl flex items-center justify-between border border-white/10"
                    >
                        <div className="flex items-center gap-4">
                            <div className="bg-[#652f8e] p-2 rounded-xl">
                                <AlertTriangle size={20} />
                            </div>
                            <div>
                                <p className="font-bold text-sm">{selectedIds.length} Transaksi Terpilih</p>
                                <p className="text-[10px] text-gray-400">Anda akan menghapus data ini secara permanen</p>
                            </div>
                        </div>
                        <div className="flex items-center gap-3">
                            <button 
                                onClick={() => setSelectedIds([])}
                                className="px-4 py-2 text-sm font-medium text-gray-300 hover:text-white transition"
                            >
                                Batal
                            </button>
                            <button 
                                onClick={handleBulkDelete}
                                className="bg-red-600 hover:bg-red-700 text-white px-5 py-2 rounded-xl text-sm font-bold flex items-center gap-2 transition-all shadow-lg shadow-red-600/20"
                            >
                                <Trash2 size={16} /> Hapus Masal
                            </button>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Transaction Detail Modal */}
            <AnimatePresence>
                {viewTransaction && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[260] flex items-center justify-center p-4 bg-gray-900/40 backdrop-blur-md"
                        onClick={() => setViewTransaction(null)}
                    >
                        <motion.div
                            initial={{ scale: 0.95, y: 20 }}
                            animate={{ scale: 1, y: 0 }}
                            exit={{ scale: 0.95, y: 20 }}
                            className="bg-white rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
                            onClick={(e) => e.stopPropagation()}
                        >
                            {/* Header */}
                            <div className="px-8 py-6 bg-gradient-to-r from-[#652f8e] to-[#8b45bc] text-white flex justify-between items-center shrink-0">
                                <div className="flex items-center gap-4">
                                    <div className="bg-white/20 p-3 rounded-2xl backdrop-blur-md shadow-inner">
                                        <Package size={24} />
                                    </div>
                                    <div>
                                        <h3 className="text-xl font-bold">Rincian Transaksi</h3>
                                        <p className="text-sm text-purple-100 flex items-center gap-1 opacity-80">
                                            {viewTransaction.id} <ArrowRight size={12} /> {viewTransaction.Status_Transaksi || 'SUCCESS'}
                                        </p>
                                    </div>
                                </div>
                                <button 
                                    onClick={() => setViewTransaction(null)}
                                    className="p-2 hover:bg-white/20 rounded-xl transition"
                                >
                                    <X size={24} />
                                </button>
                            </div>

                            <div className="flex-1 overflow-y-auto p-8 space-y-8">
                                {/* Grid Section: Customer & Product */}
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                    {/* Customer Section */}
                                    <div className="space-y-4">
                                        <div className="flex items-center gap-2 text-[#652f8e]">
                                            <div className="p-1 px-2.5 bg-purple-50 rounded-xl text-[10px] font-bold uppercase tracking-wider">Identitas Peserta</div>
                                        </div>
                                        <div className="space-y-3">
                                            <div className="flex items-center gap-3">
                                                <div className="p-2 bg-gray-50 rounded-xl text-gray-400"><User size={18} /></div>
                                                <div>
                                                    <p className="text-[10px] text-gray-400 font-bold uppercase">Nama Lengkap</p>
                                                    <p className="font-bold text-gray-800">{viewTransaction.Customer_Name || '-'}</p>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-3">
                                                <div className="p-2 bg-gray-50 rounded-xl text-gray-400"><Mail size={18} /></div>
                                                <div>
                                                    <p className="text-[10px] text-gray-400 font-bold uppercase">Email</p>
                                                    <p className="font-bold text-gray-800">{viewTransaction.Customer_Email || '-'}</p>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-3">
                                                <div className="p-2 bg-gray-50 rounded-xl text-gray-400"><Phone size={18} /></div>
                                                <div>
                                                    <p className="text-[10px] text-gray-400 font-bold uppercase">Telepon</p>
                                                    <p className="font-bold text-gray-800">{viewTransaction.Customer_Mobile || '-'}</p>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-3">
                                                <div className="p-2 bg-gray-50 rounded-xl text-gray-400"><Briefcase size={18} /></div>
                                                <div>
                                                    <p className="text-[10px] text-gray-400 font-bold uppercase">Pekerjaan</p>
                                                    <p className="font-bold text-gray-800">{viewTransaction.Info_Pekerjaan || '-'}</p>
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Product Section */}
                                    <div className="space-y-4">
                                        <div className="flex items-center gap-2 text-[#652f8e]">
                                            <div className="p-1 px-2.5 bg-purple-50 rounded-xl text-[10px] font-bold uppercase tracking-wider">Detail Program</div>
                                        </div>
                                        <div className="space-y-3 bg-gray-50/50 p-5 rounded-2xl border border-gray-100">
                                            <div>
                                                <p className="text-[10px] text-gray-400 font-bold uppercase mb-1">Nama Kelas</p>
                                                <p className="font-bold text-[#652f8e] text-lg leading-tight">{viewTransaction.Nama_Kelas || '-'}</p>
                                            </div>
                                            <div className="flex justify-between items-end gap-2 pt-2 border-t border-gray-200/50">
                                                <div>
                                                    <p className="text-[10px] text-gray-400 font-bold uppercase">Kode</p>
                                                    <p className="font-bold text-gray-700">{viewTransaction.Kode_Kelas || '-'}</p>
                                                </div>
                                                <div>
                                                    <p className="text-[10px] text-gray-400 font-bold uppercase text-right">Tipe Produk</p>
                                                    <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${viewTransaction.Jenis_Produk === 'BOOTCAMP' ? 'bg-orange-100 text-orange-700' : 'bg-blue-100 text-blue-700'}`}>
                                                        {viewTransaction.Jenis_Produk || '-'}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-3 px-1 pt-2">
                                            <div className="p-2 bg-gray-50 rounded-xl text-gray-400"><Clock size={16} /></div>
                                            <div>
                                                <p className="text-[10px] text-gray-400 font-bold uppercase">Waktu Bayar</p>
                                                <p className="text-xs font-bold text-gray-700">{viewTransaction.Timestamp ? new Date(viewTransaction.Timestamp).toLocaleString('id-ID', { dateStyle: 'full', timeStyle: 'short' }) : '-'}</p>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* Financial Summary */}
                                <div className="bg-[#fcf8ff] rounded-3xl p-8 border border-purple-100/50 space-y-6">
                                    <div className="flex items-center gap-2 text-[#652f8e] mb-4">
                                        <div className="p-2 bg-purple-100/50 rounded-xl"><CreditCard size={20} /></div>
                                        <h4 className="font-bold">Ringkasan Pembayaran</h4>
                                    </div>

                                    <div className="grid grid-cols-2 gap-y-6 gap-x-12">
                                        <div>
                                            <p className="text-[11px] text-gray-400 font-bold uppercase mb-1">Nilai Produk</p>
                                            <p className="text-lg font-bold text-gray-800">{formatRupiah((Number(viewTransaction.Harga_Final || viewTransaction.Amount) || 0) - (Number(viewTransaction.Harga_Addon || 0) || 0))}</p>
                                        </div>
                                        <div>
                                            <p className="text-[11px] text-gray-400 font-bold uppercase mb-1">Addon / Review</p>
                                            <p className="text-lg font-bold text-gray-800">{formatRupiah(Number(viewTransaction.Harga_Addon || 0))}</p>
                                        </div>
                                        <div className="opacity-50">
                                            <p className="text-[11px] text-gray-400 font-bold uppercase mb-1">Biaya Admin (Fee)</p>
                                            <p className="text-md font-bold text-gray-700">{formatRupiah(Number(viewTransaction.Admin_Fee || 0) + Number(viewTransaction.Channel_Fee || 0))}</p>
                                        </div>
                                        <div>
                                            <p className="text-[11px] text-gray-400 font-bold uppercase mb-1">Kuantitas</p>
                                            <p className="text-md font-bold text-gray-700">{viewTransaction.Qty || 1} Pcs</p>
                                        </div>
                                    </div>

                                    <div className="pt-6 border-t border-purple-200/50 mt-6 flex justify-between items-center">
                                        <span className="text-sm font-bold text-[#652f8e] uppercase">Total Dibayar</span>
                                        <span className="text-3xl font-black text-[#652f8e] tracking-tighter">
                                            {formatRupiah(Number(viewTransaction.Harga_Final || viewTransaction.Amount || 0))}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            {/* Footer */}
                            <div className="px-8 py-5 bg-gray-50 border-t border-gray-100 flex justify-between items-center shrink-0">
                                <p className="text-[11px] text-gray-400 italic">Data ini ditarik langsung dari Firestore database secara real-time.</p>
                                <button 
                                    onClick={() => setViewTransaction(null)}
                                    className="px-8 py-2.5 bg-gray-900 text-white rounded-xl text-sm font-bold hover:bg-gray-800 transition shadow-lg shadow-gray-200"
                                >
                                    Tutup Detail
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Modal Repeat Transactions */}
            <AnimatePresence>
                {viewRepeatTransactions && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[250] flex items-center justify-center p-4 bg-gray-900/40 backdrop-blur-md"
                        onClick={() => setViewRepeatTransactions(null)}
                    >
                        <motion.div
                            initial={{ scale: 0.95, y: 20 }}
                            animate={{ scale: 1, y: 0 }}
                            exit={{ scale: 0.95, y: 20 }}
                            className="bg-white rounded-3xl w-full max-w-4xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
                            onClick={(e) => e.stopPropagation()}
                        >
                            {/* Header */}
                            <div className="px-8 py-6 bg-gradient-to-r from-[#652f8e] to-[#8b45bc] text-white flex justify-between items-center shrink-0">
                                <div className="flex items-center gap-4">
                                    <div className="bg-white/20 p-3 rounded-2xl backdrop-blur-md shadow-inner">
                                        <Users size={24} />
                                    </div>
                                    <div>
                                        <h3 className="text-xl font-bold">Riwayat Transaksi: {viewRepeatTransactions.Customer_Name}</h3>
                                        <p className="text-sm text-purple-100 opacity-80">{viewRepeatTransactions.Customer_Email}</p>
                                    </div>
                                </div>
                                <button onClick={() => setViewRepeatTransactions(null)} className="p-2 hover:bg-white/20 rounded-xl transition">
                                    <X size={24} />
                                </button>
                            </div>

                            <div className="flex-1 overflow-y-auto p-8 bg-gray-50 space-y-4">
                                {viewRepeatTransactions.transactions.map((trx, i) => (
                                    <div 
                                        key={trx.id || i} 
                                        className="bg-white p-5 rounded-2xl border border-gray-200 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] flex flex-col md:flex-row justify-between gap-4 items-start md:items-center cursor-pointer hover:border-[#652f8e]/50 hover:shadow-md transition-all group" 
                                        onClick={() => setViewTransaction(trx)}
                                    >
                                        <div className="flex-1">
                                            <div className="flex items-center gap-2 mb-2">
                                                <span className={`px-2 py-1 rounded text-[10px] font-bold uppercase ${String(trx.Jenis_Produk).toUpperCase() === 'BOOTCAMP' ? 'bg-orange-100 text-orange-700' : 'bg-blue-100 text-blue-700'}`}>
                                                    {trx.Jenis_Produk || '-'}
                                                </span>
                                                <span className="text-xs font-bold text-gray-500 bg-gray-100 px-2 py-1 rounded">
                                                    {trx.Timestamp ? new Date(trx.Timestamp).toLocaleDateString('id-ID', { dateStyle: 'medium' }) : '-'}
                                                </span>
                                            </div>
                                            <h4 className="font-bold text-[#2e1a47] text-md group-hover:text-[#652f8e] transition-colors">{trx.Nama_Kelas}</h4>
                                            <div className="flex items-center gap-2 mt-2">
                                                <p className="text-xs font-medium text-gray-500 bg-gray-50 px-2 py-1 rounded border border-gray-100">Kode: {trx.Kode_Kelas}</p>
                                                <p className="text-xs font-medium text-gray-500 bg-gray-50 px-2 py-1 rounded border border-gray-100">Trx ID: {trx.id}</p>
                                            </div>
                                        </div>
                                        <div className="text-left md:text-right w-full md:w-auto bg-gray-50 md:bg-transparent p-3 md:p-0 rounded-xl">
                                            <p className="text-[10px] text-gray-400 font-bold uppercase">Nilai Transaksi</p>
                                            <p className="text-lg font-bold text-green-600">{formatRupiah(Number(trx.Harga_Final || trx.Amount || 0))}</p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
