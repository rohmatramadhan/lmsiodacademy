import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
    RefreshCw, Search, Calendar, AlertTriangle, 
    TrendingDown, FileText, Clock, CheckCircle2, 
    ChevronDown, X, Users, Wallet, ArrowLeft,
    TrendingUp, Trash2, HelpCircle, Send, Bell
} from 'lucide-react';
import { 
    AreaChart, Area, XAxis, YAxis, CartesianGrid, 
    Tooltip as RechartsTooltip, ResponsiveContainer 
} from 'recharts';
import { useRefundData } from '../hooks/useRefundData';
import { useNavigate, useParams } from 'react-router-dom';
import { deleteDoc, doc, writeBatch, getDoc } from 'firebase/firestore';
import { db, salesDb } from '../lib/firebase';
import Swal from 'sweetalert2';
import { useAuth } from '../hooks/useAuth';

const formatRupiah = (val) => new Intl.NumberFormat('id-ID', { 
    style: 'currency', currency: 'IDR', maximumFractionDigits: 0 
}).format(val || 0);

const formatDate = (val) => {
    if (!val) return '-';
    let d;
    if (val?.toMillis) d = new Date(val.toMillis());
    else d = new Date(val);
    return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

const StatusBadge = ({ status }) => {
    const s = String(status || '').toUpperCase();
    if (!s) return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-gray-100 text-gray-500">Belum Merespons</span>;
    if (s.includes('PINDAH')) return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-blue-100 text-blue-700"><RefreshCw size={10}/> Pindah Kelas</span>;
    const isSelesai = s.includes('DIKIRIM') || s.includes('SELESAI');
    if (isSelesai) {
        return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-green-100 text-green-700"><CheckCircle2 size={10}/> Telah Dikirim</span>;
    }
    if (s.includes('REFUND')) {
        return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-100 text-amber-700"><Clock size={10}/> Menunggu Transfer</span>;
    }
    return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-gray-100 text-gray-700">{s}</span>;
};

const ResponsBadge = ({ status }) => {
    const s = String(status || '').toUpperCase();
    if (!s) return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-gray-100 text-gray-500">Belum Merespons</span>;
    if (s.includes('PINDAH')) return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-blue-100 text-blue-700"><RefreshCw size={10}/> Pindah Kelas</span>;
    if (s.includes('REFUND') || s.includes('DIKIRIM') || s.includes('SELESAI')) return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-100 text-amber-700"><Wallet size={10}/> Refund</span>;
    return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-gray-100 text-gray-700">{s}</span>;
};

const ProgramBadge = ({ program }) => {
    const p = String(program || '').toUpperCase();
    if (p === 'BOOTCAMP') return <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-purple-100 text-purple-700">BOOTCAMP</span>;
    if (p === 'WPB') return <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-amber-100 text-amber-700">WPB</span>;
    return <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-gray-100 text-gray-600">{program || '-'}</span>;
};

export default function RefundManagement() {
    const navigate = useNavigate();
    const { tab } = useParams();
    const activeTab = tab || 'semua';
    const { user } = useAuth();
    const isAdmin = user?.role === 'admin';

    const [filterDate, setFilterDate] = useState({ type: 'current', start: '', end: '' });
    const [search, setSearch] = useState('');
    const [showDateModal, setShowDateModal] = useState(false);
    const [tempDateRange, setTempDateRange] = useState({ start: '', end: '' });
    const [sortField, setSortField] = useState('waktu_cancel');
    const [sortDir, setSortDir] = useState('desc');
    const [selectedItem, setSelectedItem] = useState(null);
    const [selectedIds, setSelectedIds] = useState([]);

    const { rawData, filteredData, trendData, refundMetrics, loading, error, refetch } = useRefundData(filterDate);

    const toggleSelect = (id) => {
        setSelectedIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);
    };

    const toggleSelectAll = () => {
        if (selectedIds.length === displayData.length) {
            setSelectedIds([]);
        } else {
            setSelectedIds(displayData.map(item => item.id));
        }
    };

    const handleDelete = async (id, nama) => {
        if (!isAdmin) return;
        const result = await Swal.fire({
            title: 'Hapus Data Refund?',
            text: `Data refund milik ${nama} akan dihapus permanen dari sistem.`,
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
                await deleteDoc(doc(salesDb, 'cancellation_tracking', id));
                await refetch();
                setSelectedItem(null);
                Swal.fire('Berhasil!', 'Data refund telah dihapus.', 'success');
            } catch (err) {
                console.error('Error deleting refund:', err);
                Swal.fire('Gagal!', 'Terjadi kesalahan saat menghapus data.', 'error');
            }
        }
    };

    const handleBulkDelete = async () => {
        if (!isAdmin || selectedIds.length === 0) return;
        const result = await Swal.fire({
            title: `Hapus ${selectedIds.length} Data Refund?`,
            text: 'Data yang dicentang akan dihapus permanen dari sistem. Tindakan ini tidak dapat dibatalkan.',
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
                    batch.delete(doc(salesDb, 'cancellation_tracking', id));
                });
                await batch.commit();
                await refetch();
                setSelectedIds([]);
                Swal.fire('Berhasil!', `${selectedIds.length} data refund telah dihapus.`, 'success');
            } catch (err) {
                console.error('Error bulk deleting refunds:', err);
                Swal.fire('Gagal!', 'Terjadi kesalahan saat menghapus data masal.', 'error');
            }
        }
    };

    // Custom Tooltip for Chart
    const handleSendReminder = async (item) => {
        try {
            const confirmed = await Swal.fire({
                title: 'Kirim Pengingat?',
                html: `Kirim reminder WA dan Email ke <b>${item.nama_siswa}</b> untuk memilih solusi kelas?`,
                icon: 'question',
                showCancelButton: true,
                confirmButtonColor: '#652f8e',
                cancelButtonColor: '#e5e7eb',
                confirmButtonText: 'Ya, Kirim',
                cancelButtonText: '<span style="color: black">Batal</span>',
                reverseButtons: true
            });

            if (!confirmed.isConfirmed) return;

            Swal.fire({
                title: 'Mengirim...',
                text: 'Sedang mengirim pengingat via WA dan Email',
                allowOutsideClick: false,
                didOpen: () => Swal.showLoading()
            });

            // Ambil URL Webhook dari Firestore (sama seperti fitur Batalkan Kelas)
            const configRef = doc(db, 'system_config', 'n8n_webhooks');
            const configSnap = await getDoc(configRef);
            let webhookUrl = '';
            
            if (configSnap.exists() && configSnap.data().batal_kelas) {
                webhookUrl = configSnap.data().batal_kelas;
            } else {
                throw new Error("URL Webhook tidak ditemukan di sistem config.");
            }
            
            const payload = {
                action: "send-manual-reminder",
                kodeRedeem: item.kode_redeem || item._docId, // Gunakan yang mana saja yang ada
                nama: item.nama_siswa,
                noWa: item.no_wa,
                email: item.email,
                kodeKelas: item.kode_kelas
            };

            const response = await fetch(webhookUrl, {
                method: "POST",
                headers: { "Content-Type": "text/plain;charset=utf-8" },
                body: JSON.stringify(payload)
            });

            const result = await response.json();

            if (result.success) {
                Swal.fire({ icon: 'success', title: 'Berhasil', text: 'Pengingat berhasil dikirim!', timer: 2000, showConfirmButton: false });
                refetch();
            } else {
                throw new Error(result.message || 'Respons server gagal');
            }
        } catch (err) {
            console.error('Reminder error:', err);
            Swal.fire({ icon: 'error', title: 'Gagal', text: err.message || 'Terjadi kesalahan saat mengirim pengingat.' });
        }
    };

    const CustomTooltip = ({ active, payload, label }) => {
        if (active && payload && payload.length) {
            return (
                <div className="bg-gray-900 text-white p-3 rounded-2xl shadow-2xl border border-gray-700 text-[11px]">
                    <p className="font-bold border-b border-gray-700 pb-1 mb-1">
                        {new Date(label).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}
                    </p>
                    <p className="text-red-300">Nominal: <span className="font-bold">{formatRupiah(payload[0].value)}</span></p>
                    <p className="text-gray-400 mt-0.5">Kasus: <span className="font-bold text-white">{payload[0].payload.count} Peserta</span></p>
                </div>
            );
        }
        return null;
    };

    // Search filter
    const displayData = useMemo(() => {
        let data = [...filteredData];
        
        if (activeTab === 'refund') {
            data = data.filter(d => {
                const s = String(d.status || '').toUpperCase();
                return s.includes('REFUND') || s.includes('DIKIRIM') || s.includes('SELESAI');
            });
        } else if (activeTab === 'pindah') {
            data = data.filter(d => String(d.status || '').toUpperCase().includes('PINDAH'));
        }

        if (search.trim()) {
            const q = search.toLowerCase();
            data = data.filter(d =>
                String(d.nama_siswa || '').toLowerCase().includes(q) ||
                String(d.email || '').toLowerCase().includes(q) ||
                String(d.kode_kelas || '').toLowerCase().includes(q) ||
                String(d.judul_kelas || '').toLowerCase().includes(q)
            );
        }
        // Sort
        data.sort((a, b) => {
            let aVal = a[sortField];
            let bVal = b[sortField];
            if (sortField === 'waktu_cancel') {
                aVal = aVal?.toMillis ? aVal.toMillis() : new Date(aVal || 0).getTime();
                bVal = bVal?.toMillis ? bVal.toMillis() : new Date(bVal || 0).getTime();
            } else if (sortField === 'harga_refund') {
                aVal = Number(aVal || 0);
                bVal = Number(bVal || 0);
            } else {
                aVal = String(aVal || '').toLowerCase();
                bVal = String(bVal || '').toLowerCase();
            }
            if (aVal < bVal) return sortDir === 'asc' ? -1 : 1;
            if (aVal > bVal) return sortDir === 'asc' ? 1 : -1;
            return 0;
        });
        return data;
    }, [filteredData, search, sortField, sortDir, activeTab]);

    const toggleSort = (field) => {
        if (sortField === field) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
        else { setSortField(field); setSortDir('desc'); }
    };

    const SortIcon = ({ field }) => {
        if (sortField !== field) return <ChevronDown size={12} className="text-gray-300" />;
        return <ChevronDown size={12} className={`text-[#652f8e] transition-transform ${sortDir === 'asc' ? 'rotate-180' : ''}`} />;
    };

    const filterLabel = () => {
        if (filterDate.type === 'current') return 'Bulan Ini';
        if (filterDate.type === 'previous') return 'Bulan Lalu';
        if (filterDate.type === 'all') return 'Semua Waktu';
        if (filterDate.type === 'custom' && filterDate.start) {
            return `${new Date(filterDate.start).toLocaleDateString('id-ID')} s.d ${filterDate.end ? new Date(filterDate.end).toLocaleDateString('id-ID') : '...'}`;
        }
        return 'Custom';
    };

    const tableColumns = useMemo(() => {
        if (activeTab === 'pindah') return [
            { label: 'Nama Siswa', field: 'nama_siswa' },
            { label: 'Kelas Batal', field: 'judul_kelas' },
            { label: 'Pindah Ke', field: 'pindah_ke_judul_kelas' },
            { label: 'Waktu Pengajuan', field: 'waktu_cancel' },
            { label: 'Status', field: 'status' }
        ];
        if (activeTab === 'refund') return [
            { label: 'Nama Siswa', field: 'nama_siswa' },
            { label: 'Program', field: 'program' },
            { label: 'Kelas', field: 'judul_kelas' },
            { label: 'Nominal Refund', field: 'harga_refund' },
            { label: 'Waktu Pengajuan', field: 'waktu_cancel' },
            { label: 'Status', field: 'status' }
        ];
        return [
            { label: 'Nama Siswa', field: 'nama_siswa' },
            { label: 'Kelas', field: 'judul_kelas' },
            { label: 'Waktu Pengajuan', field: 'waktu_cancel' },
            { label: 'Status', field: 'status' }
        ];
    }, [activeTab]);

    if (loading) return (
        <div className="flex h-64 items-center justify-center text-gray-400">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#652f8e] mr-3"></div>
            Memuat Data Refund...
        </div>
    );

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex items-start justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-[#2e1a47] flex items-center gap-2">
                        <TrendingDown className="text-red-500" size={24} />
                        Manajemen Pembatalan Kelas
                    </h1>
                    <p className="text-gray-500 text-sm mt-1">Pantau semua peserta yang terdampak pembatalan kelas, refund, dan pindah kelas.</p>
                </div>
                <button onClick={refetch} className="shrink-0 p-2 border border-gray-200 text-gray-600 rounded-2xl hover:bg-gray-50" title="Refresh">
                    <RefreshCw size={18} />
                </button>
            </div>

            {error && (
                <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-2xl flex items-center gap-2 text-sm">
                    <AlertTriangle size={16} /> {error}
                    <p className="text-xs opacity-75 ml-2">Pastikan koleksi <code>cancellation_tracking</code> sudah ada di Firestore Rules project Sales.</p>
                </div>
            )}

            {/* Tabs Navigation */}
            <div className="flex border-b border-gray-200 overflow-x-auto hide-scrollbar">
                {[
                    { id: 'semua', label: 'Semua Pembatalan', icon: FileText },
                    { id: 'refund', label: 'Refund', icon: Wallet },
                    { id: 'pindah', label: 'Pindah Kelas', icon: RefreshCw }
                ].map(t => (
                    <button
                        key={t.id}
                        onClick={() => navigate(`/refund-management/${t.id}`)}
                        className={`flex items-center gap-2 px-6 py-3 border-b-2 font-bold text-sm transition-colors whitespace-nowrap ${
                            activeTab === t.id 
                                ? 'border-[#652f8e] text-[#652f8e]' 
                                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                        }`}
                    >
                        <t.icon size={16} />
                        {t.label}
                    </button>
                ))}
            </div>

            {/* Summary Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                    { title: 'Peserta Terdampak', value: `${refundMetrics.totalPeserta} Orang`, sub: 'Total yang cancel', icon: Users, color: 'text-gray-600', bg: 'bg-gray-50' },
                    { title: 'Pilih Refund', value: `${refundMetrics.totalRefund} Orang`, sub: 'Meminta refund', icon: Wallet, color: 'text-amber-600', bg: 'bg-amber-50' },
                    { title: 'Pilih Pindah', value: `${refundMetrics.totalPindah} Orang`, sub: 'Pindah kelas', icon: RefreshCw, color: 'text-blue-600', bg: 'bg-blue-50' },
                    { title: 'Belum Merespons', value: `${refundMetrics.belumMerespons} Orang`, sub: 'Belum ada keputusan', icon: HelpCircle, color: 'text-purple-600', bg: 'bg-purple-50' }
                ].map((card, i) => (
                    <div key={i} className="bg-white p-4 rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 flex items-start gap-3">
                        <div className={`p-2.5 rounded-2xl shrink-0 ${card.bg}`}>
                            <card.icon className={`w-5 h-5 ${card.color}`} />
                        </div>
                        <div className="min-w-0">
                            <p className="text-gray-500 text-[10px] font-semibold leading-tight">{card.title}</p>
                            <h3 className="text-sm font-bold text-[#2e1a47] mt-0.5 break-words leading-tight">{card.value}</h3>
                            <p className="text-[10px] text-gray-400 mt-0.5">{card.sub}</p>
                        </div>
                    </div>
                ))}
            </div>

            {/* Filters */}
            <div className="bg-white p-4 rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 flex flex-wrap gap-3 items-center justify-between">
                <div className="flex flex-wrap gap-3 items-center">
                    {/* Date Filter Pills */}
                    <div className="flex gap-1.5 bg-gray-100 p-1 rounded-2xl">
                        {[
                            { key: 'current', label: 'Bulan Ini' },
                            { key: 'all', label: 'Semua' },
                        ].map(opt => (
                            <button
                                key={opt.key}
                                onClick={() => setFilterDate({ type: opt.key, start: '', end: '' })}
                                className={`px-3 py-1.5 rounded-2xl text-xs font-bold transition-all ${
                                    filterDate.type === opt.key && filterDate.type !== 'custom'
                                        ? 'bg-white text-[#652f8e] shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100'
                                        : 'text-gray-500 hover:text-gray-700'
                                }`}
                            >{opt.label}</button>
                        ))}
                        <button
                            onClick={() => { setTempDateRange({ start: '', end: '' }); setShowDateModal(true); }}
                            className={`px-3 py-1.5 rounded-2xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                                filterDate.type === 'custom'
                                    ? 'bg-[#652f8e] text-white shadow-sm'
                                    : 'text-gray-500 hover:text-gray-700'
                            }`}
                        >
                            <Calendar size={12} />
                            {filterDate.type === 'custom' ? filterLabel() : 'Rentang Custom'}
                        </button>
                    </div>

                    {/* Search */}
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
                        <input
                            type="text"
                            placeholder="Cari nama, email, kelas..."
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                            className="bg-gray-50 border border-gray-200 rounded-2xl pl-9 pr-4 py-2 text-sm focus:ring-2 focus:ring-[#652f8e]/20 outline-none w-60"
                        />
                    </div>

                    {/* Metrik Tambahan Khusus Tab Semua */}
                    {activeTab === 'semua' && (
                        <div className="flex gap-4 ml-2 border-l-2 border-gray-100 pl-5">
                            <div className="flex items-center gap-2.5">
                                <div className="p-1.5 bg-red-50 rounded-lg text-red-600"><Calendar size={16}/></div>
                                <div>
                                    <p className="text-[10px] text-gray-500 font-bold leading-none uppercase tracking-wide">Kelas Terdampak</p>
                                    <p className="text-sm font-bold text-gray-800 leading-tight mt-0.5">{refundMetrics.totalKelas} Kelas</p>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Metrik Tambahan Khusus Tab Refund */}
                    {activeTab === 'refund' && (
                        <div className="flex gap-4 ml-2 border-l-2 border-gray-100 pl-5">
                            <div className="flex items-center gap-2.5">
                                <div className="p-1.5 bg-orange-50 rounded-lg text-orange-600"><Clock size={16}/></div>
                                <div>
                                    <p className="text-[10px] text-gray-500 font-bold leading-none uppercase tracking-wide">Menunggu Transfer</p>
                                    <p className="text-sm font-bold text-gray-800 leading-tight mt-0.5">{refundMetrics.menungguTransfer} Kasus</p>
                                </div>
                            </div>
                            <div className="flex items-center gap-2.5">
                                <div className="p-1.5 bg-green-50 rounded-lg text-green-600"><CheckCircle2 size={16}/></div>
                                <div>
                                    <p className="text-[10px] text-gray-500 font-bold leading-none uppercase tracking-wide">Refund Selesai</p>
                                    <p className="text-sm font-bold text-gray-800 leading-tight mt-0.5">{refundMetrics.refundSelesai} Kasus</p>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
                <span className="text-xs text-gray-400">{displayData.length} data ditampilkan</span>
            </div>

            {/* Table */}
            <div className="bg-white rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 overflow-hidden">
                {displayData.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-20 text-gray-400">
                        <FileText size={40} className="mb-3 opacity-30" />
                        <p className="font-medium">Tidak ada data refund</p>
                        <p className="text-sm">untuk periode yang dipilih</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="bg-gray-50 border-b border-gray-100">
                                    {isAdmin && (
                                        <th className="px-4 py-3 text-center w-10">
                                            <input
                                                type="checkbox"
                                                className="rounded border-gray-300 text-[#652f8e] focus:ring-[#652f8e]"
                                                checked={displayData.length > 0 && selectedIds.length === displayData.length}
                                                onChange={toggleSelectAll}
                                            />
                                        </th>
                                    )}
                                    {tableColumns.map(col => (
                                        <th
                                            key={col.field}
                                            onClick={() => toggleSort(col.field)}
                                            className="px-4 py-3 text-left text-[11px] font-bold text-gray-500 uppercase tracking-wide cursor-pointer hover:text-[#652f8e] select-none whitespace-nowrap"
                                        >
                                            <div className="flex items-center gap-1.5">
                                                {col.label} <SortIcon field={col.field} />
                                            </div>
                                        </th>
                                    ))}
                                    {isAdmin && (
                                        <th className="px-4 py-3 text-center text-[11px] font-bold text-gray-500 uppercase">Aksi</th>
                                    )}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50">
                                {displayData.map((item, i) => (
                                    <motion.tr
                                        key={item.id}
                                        initial={{ opacity: 0, y: 4 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        transition={{ delay: i * 0.02 }}
                                        onClick={() => setSelectedItem(item)}
                                        className={`hover:bg-purple-50/40 cursor-pointer transition-colors group ${selectedIds.includes(item.id) ? 'bg-purple-50/50' : ''}`}
                                    >
                                        {isAdmin && (
                                            <td className="px-4 py-3 text-center" onClick={e => e.stopPropagation()}>
                                                <input
                                                    type="checkbox"
                                                    className="rounded border-gray-300 text-[#652f8e] focus:ring-[#652f8e]"
                                                    checked={selectedIds.includes(item.id)}
                                                    onChange={() => toggleSelect(item.id)}
                                                />
                                            </td>
                                        )}
                                        <td className="px-4 py-3">
                                            <div className="font-semibold text-[#2e1a47] text-sm group-hover:text-[#652f8e] transition-colors">{item.nama_siswa || '-'}</div>
                                            <div className="text-[11px] text-gray-400 mt-0.5">{item.email || item.kode_redeem || '-'}</div>
                                        </td>
                                        
                                        {activeTab === 'pindah' ? (
                                            <>
                                                <td className="px-4 py-3">
                                                    <div className="text-sm text-gray-700 font-medium">{item.judul_kelas || '-'}</div>
                                                    <div className="text-[11px] text-gray-400 font-mono">{item.kode_kelas || '-'}</div>
                                                </td>
                                                <td className="px-4 py-3">
                                                    <div className="text-sm text-blue-700 font-bold">{item.pindah_ke_judul_kelas || '-'}</div>
                                                    <div className="text-[11px] text-gray-400 font-mono">{item.pindah_ke_kode_kelas || '-'}</div>
                                                </td>
                                            </>
                                        ) : activeTab === 'refund' ? (
                                            <>
                                                <td className="px-4 py-3">
                                                    <ProgramBadge program={item.program} />
                                                </td>
                                                <td className="px-4 py-3">
                                                    <div className="text-sm text-gray-700 font-medium">{item.judul_kelas || '-'}</div>
                                                    <div className="text-[11px] text-gray-400 font-mono">{item.kode_kelas || '-'}</div>
                                                </td>
                                                <td className="px-4 py-3">
                                                    <span className="font-bold text-red-600">{formatRupiah(item.harga_refund)}</span>
                                                </td>
                                            </>
                                        ) : (
                                            <>
                                                <td className="px-4 py-3">
                                                    <div className="text-sm text-gray-700 font-medium">{item.judul_kelas || '-'}</div>
                                                    <div className="text-[11px] text-gray-400 font-mono">{item.kode_kelas || '-'}</div>
                                                </td>
                                            </>
                                        )}

                                        <td className="px-4 py-3 text-[12px] text-gray-500 whitespace-nowrap">
                                            {formatDate(item.waktu_cancel)}
                                        </td>

                                        <td className="px-4 py-3">
                                            {activeTab === 'semua' ? (
                                                <ResponsBadge status={item.status} />
                                            ) : (
                                                <StatusBadge status={item.status} />
                                            )}
                                        </td>
                                        {isAdmin && (
                                            <td className="px-4 py-3 text-center" onClick={e => e.stopPropagation()}>
                                                <button
                                                    onClick={() => handleDelete(item.id, item.nama_siswa)}
                                                    className="p-1.5 text-gray-300 hover:text-red-500 hover:bg-red-50 rounded-2xl transition-all"
                                                    title="Hapus Data Refund"
                                                >
                                                    <Trash2 size={15} />
                                                </button>
                                            </td>
                                        )}
                                    </motion.tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* Custom Date Modal */}
            <AnimatePresence>
                {showDateModal && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
                        onClick={() => setShowDateModal(false)}
                    >
                        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }}
                            className="bg-white rounded-2xl shadow-2xl p-6 w-full max-w-sm"
                            onClick={e => e.stopPropagation()}
                        >
                            <div className="flex justify-between items-center mb-5">
                                <h3 className="text-base font-bold text-[#2e1a47]">Pilih Rentang Tanggal</h3>
                                <button onClick={() => setShowDateModal(false)} className="text-gray-400 hover:text-gray-600"><X size={20} /></button>
                            </div>
                            <div className="space-y-4">
                                <div>
                                    <label className="text-xs font-bold text-gray-600 block mb-1.5">Tanggal Mulai</label>
                                    <input type="date" value={tempDateRange.start} onChange={e => setTempDateRange(p => ({...p, start: e.target.value}))}
                                        className="w-full border border-gray-200 rounded-2xl px-3 py-2 text-sm focus:ring-2 focus:ring-[#652f8e]/30 outline-none" />
                                </div>
                                <div>
                                    <label className="text-xs font-bold text-gray-600 block mb-1.5">Tanggal Akhir</label>
                                    <input type="date" value={tempDateRange.end} onChange={e => setTempDateRange(p => ({...p, end: e.target.value}))}
                                        className="w-full border border-gray-200 rounded-2xl px-3 py-2 text-sm focus:ring-2 focus:ring-[#652f8e]/30 outline-none" />
                                </div>
                            </div>
                            <div className="flex gap-3 mt-6">
                                <button onClick={() => setShowDateModal(false)} className="flex-1 py-2.5 border border-gray-200 rounded-2xl text-sm text-gray-600 font-medium hover:bg-gray-50">Batal</button>
                                <button onClick={() => { setFilterDate({ type: 'custom', ...tempDateRange }); setShowDateModal(false); }}
                                    className="flex-1 py-2.5 bg-[#652f8e] text-white rounded-2xl text-sm font-bold hover:bg-[#7b3aa8] transition-colors">
                                    Terapkan
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Detail Modal */}
            <AnimatePresence>
                {selectedItem && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
                        onClick={() => setSelectedItem(null)}
                    >
                        <motion.div initial={{ scale: 0.9, y: 20, opacity: 0 }} animate={{ scale: 1, y: 0, opacity: 1 }} exit={{ scale: 0.9, y: 20, opacity: 0 }}
                            className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
                            onClick={e => e.stopPropagation()}
                        >
                            {/* Modal Header */}
                            <div className="bg-gradient-to-r from-red-500 to-orange-500 p-5 text-white">
                                <div className="flex justify-between items-start">
                                    <div>
                                        <p className="text-red-100 text-xs font-semibold uppercase tracking-wide mb-1">Detail Refund</p>
                                        <h2 className="text-lg font-bold leading-tight">{selectedItem.nama_siswa || '-'}</h2>
                                        <p className="text-red-100 text-sm mt-0.5">{selectedItem.email || '-'}</p>
                                    </div>
                                    <button onClick={() => setSelectedItem(null)} className="text-white/70 hover:text-white"><X size={20}/></button>
                                </div>
                            </div>
                            {/* Modal Body */}
                            <div className="p-5 space-y-3">
                                {[
                                    { label: 'Kelas Batal', value: `${selectedItem.judul_kelas || '-'} (${selectedItem.kode_kelas || '-'})` },
                                    { label: 'Program', value: <ProgramBadge program={selectedItem.program} /> },
                                    { label: 'Kode Redeem', value: <span className="font-mono text-sm bg-gray-100 px-2 py-0.5 rounded">{selectedItem.kode_redeem || '-'}</span> },
                                    { label: 'No. WhatsApp', value: selectedItem.no_wa || '-' },
                                    selectedItem.status === 'PINDAH' 
                                        ? { label: 'Pindah Ke Kelas', value: <span className="font-bold text-blue-600 text-sm">{selectedItem.pindah_ke_judul_kelas || '-'} ({selectedItem.pindah_ke_kode_kelas || '-'})</span> }
                                        : { label: 'Nominal Refund', value: <span className="font-bold text-red-600 text-base">{formatRupiah(selectedItem.harga_refund)}</span> },
                                    { label: 'Waktu Pembatalan', value: formatDate(selectedItem.waktu_cancel) },
                                    { label: 'Status', value: <StatusBadge status={selectedItem.status} /> },
                                    ...((!selectedItem.status || selectedItem.status.trim() === '') ? [
                                        { label: 'Total Pengingat Terkirim', value: <span className="font-bold text-purple-700 bg-purple-100 px-2.5 py-0.5 rounded text-xs">{selectedItem.reminder_count || 0} Kali</span> }
                                    ] : []),
                                ].map((row, i) => (
                                    <div key={i} className="flex justify-between items-center py-2 border-b border-gray-50 last:border-0">
                                        <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wide">{row.label}</span>
                                        <span className="text-sm text-gray-700 text-right max-w-[55%]">{row.value}</span>
                                    </div>
                                ))}
                            </div>
                            <div className="px-5 pb-5 flex flex-col gap-3">
                                {(!selectedItem.status || selectedItem.status.trim() === '') && (
                                    <button
                                        onClick={() => handleSendReminder(selectedItem)}
                                        className="w-full py-2.5 bg-purple-50 hover:bg-purple-100 text-[#652f8e] font-bold rounded-2xl text-sm transition-colors flex items-center justify-center gap-2"
                                    >
                                        <Bell size={16} /> Kirim Reminder (WA & Email)
                                    </button>
                                )}
                                <div className="flex gap-3">
                                    {isAdmin && (
                                        <button
                                            onClick={() => handleDelete(selectedItem.id, selectedItem.nama_siswa)}
                                            className="flex-1 py-2.5 bg-red-50 hover:bg-red-100 text-red-600 font-bold rounded-2xl text-sm transition-colors flex items-center justify-center gap-2"
                                        >
                                            <Trash2 size={15} /> Hapus Data
                                        </button>
                                    )}
                                    <button onClick={() => setSelectedItem(null)} className="flex-1 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold rounded-2xl text-sm transition-colors">Tutup</button>
                                </div>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Bulk Delete Action Bar */}
            <AnimatePresence>
                {isAdmin && selectedIds.length > 0 && (
                    <motion.div
                        initial={{ y: 100, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: 100, opacity: 0 }}
                        className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[150] w-[90%] max-w-lg bg-gray-900/95 backdrop-blur-md text-white px-6 py-4 rounded-2xl shadow-2xl flex items-center justify-between border border-white/10"
                    >
                        <div className="flex items-center gap-4">
                            <div className="bg-red-600 p-2 rounded-2xl">
                                <AlertTriangle size={20} />
                            </div>
                            <div>
                                <p className="font-bold text-sm">{selectedIds.length} Data Refund Terpilih</p>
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
                                className="bg-red-600 hover:bg-red-700 text-white px-5 py-2 rounded-2xl text-sm font-bold flex items-center gap-2 transition-all shadow-lg shadow-red-600/20"
                            >
                                <Trash2 size={16} /> Hapus Masal
                            </button>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
