import React, { useState, useEffect, useMemo } from 'react';
import { collection, getDocs, doc, deleteDoc, updateDoc, Timestamp, query, orderBy, limit, startAfter, getCountFromServer, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
    ShieldCheck, Search, Filter, Download, Loader2, RefreshCw,
    CheckCircle, Clock, XCircle, FileText, ChevronDown, Users,
    Award, Eye, X, Trash2
} from 'lucide-react';
import { showAlert } from '../utils/swal';

// Program collection â†’ label
const PROGRAM_LABELS = {
    users_bootcamp: 'Bootcamp',
    users_wpb: 'WPB',
    users_vl: 'Video Learning',
    users: 'Legacy',
};

// GAS Web App URL — replace with your deployed URL
const GAS_CERT_URL = 'https://script.google.com/macros/s/AKfycbzAu7HV3YOL-Nah6SW3g3aujpXaQhr0tEG9HuTvNb1VUDlGCRU6R1MgdmQBoqUVWKbZ/exec';

export default function CertificateManagement() {
    const [certificates, setCertificates] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [serverStats, setServerStats] = useState({ total: 0, completion: 0, competency: 0 });

    // Pagination state
    const [lastDoc, setLastDoc] = useState(null);
    const [hasMore, setHasMore] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const ITEMS_PER_PAGE = 10;

    // Filters
    const [searchQuery, setSearchQuery] = useState('');
    const [filterProgram, setFilterProgram] = useState('all');
    const [filterBasis, setFilterBasis] = useState('all');
    const [filterKelas, setFilterKelas] = useState('all');
    const [filterType, setFilterType] = useState('all');
    const [filterStatus, setFilterStatus] = useState('all');

    // Detail modal
    const [selectedCert, setSelectedCert] = useState(null);

    // Delete
    const [deleting, setDeleting] = useState(null);
    const [generating, setGenerating] = useState(null);

    // DB Search
    const [searchResults, setSearchResults] = useState([]);
    const [isSearchMode, setIsSearchMode] = useState(false);
    const [searching, setSearching] = useState(false);

    // ============================================================
    // LOAD ALL CERTIFICATES
    // ============================================================
    useEffect(() => { loadCertificates(); }, []);

    const loadCertificates = async () => {
        try {
            const collRef = collection(db, 'certificates');

            // Initial load queries first 50
            const q = query(
                collRef,
                orderBy('claimed_at', 'desc'),
                limit(ITEMS_PER_PAGE)
            );

            // Build count queries
            const queries = [
                getDocs(q), // 0
                getCountFromServer(collRef), // 1. Total
                getCountFromServer(query(collRef, where('type', '==', 'completion'))), // 2. Completion
                getCountFromServer(query(collRef, where('type', '==', 'competency'))) // 3. Competency
            ];

            const [snap, totalSnap, completionSnap, competencySnap] = await Promise.all(queries);

            setServerStats({
                total: totalSnap.data().count,
                completion: completionSnap.data().count,
                competency: competencySnap.data().count
            });

            if (snap.docs.length > 0) {
                setLastDoc(snap.docs[snap.docs.length - 1]);
                setHasMore(snap.docs.length === ITEMS_PER_PAGE);
            } else {
                setLastDoc(null);
                setHasMore(false);
            }

            const data = snap.docs.map(d => {
                const raw = d.data();
                return {
                    id: d.id,
                    ...raw,
                    claimed_at_ms: raw.claimed_at?.toMillis?.() || raw.claimed_at?.seconds * 1000 || 0,
                };
            });

            // We don't need to manually sort because we already used orderBy('claimed_at', 'desc')
            setCertificates(data);
        } catch (error) {
            console.error('Error loading certificates:', error);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    const handleRefresh = () => {
        setRefreshing(true);
        loadCertificates();
    };

    const loadMore = async () => {
        if (!hasMore || loadingMore || !lastDoc) return;

        setLoadingMore(true);
        try {
            const q = query(
                collection(db, 'certificates'),
                orderBy('claimed_at', 'desc'),
                startAfter(lastDoc),
                limit(ITEMS_PER_PAGE)
            );

            const snap = await getDocs(q);

            if (snap.docs.length > 0) {
                setLastDoc(snap.docs[snap.docs.length - 1]);
                setHasMore(snap.docs.length === ITEMS_PER_PAGE);

                const newData = snap.docs.map(d => {
                    const raw = d.data();
                    return {
                        id: d.id,
                        ...raw,
                        claimed_at_ms: raw.claimed_at?.toMillis?.() || raw.claimed_at?.seconds * 1000 || 0,
                    };
                });

                setCertificates(prev => [...prev, ...newData]);
            } else {
                setHasMore(false);
            }
        } catch (error) {
            console.error('Error loading more certificates:', error);
        } finally {
            setLoadingMore(false);
        }
    };
    // ============================================================
    // DERIVED DATA (for filter dropdowns)
    // ============================================================
    const uniquePrograms = useMemo(() => [...new Set(certificates.map(c => c.program || 'users'))].sort(), [certificates]);
    const uniqueBasis = useMemo(() => [...new Set(certificates.map(c => c.kode_basis).filter(Boolean))].sort(), [certificates]);
    const uniqueKelas = useMemo(() => {
        const filtered = filterBasis === 'all' ? certificates : certificates.filter(c => c.kode_basis === filterBasis);
        return [...new Set(filtered.map(c => c.kode_kelas).filter(Boolean))].sort();
    }, [certificates, filterBasis]);

    // ============================================================
    // FILTERED DATA
    // ============================================================
    const filtered = useMemo(() => {
        // Jika mode search aktif, searchResults sudah spesifik dari Firestore
        let result = isSearchMode ? searchResults : certificates;

        if (filterProgram !== 'all') result = result.filter(c => (c.program || 'users') === filterProgram);
        if (filterBasis !== 'all') result = result.filter(c => c.kode_basis === filterBasis);
        if (filterKelas !== 'all') result = result.filter(c => c.kode_kelas === filterKelas);
        if (filterType !== 'all') result = result.filter(c => c.type === filterType);
        if (filterStatus !== 'all') result = result.filter(c => c.status === filterStatus);

        // Local filter hanya aktif saat BUKAN mode search DB
        if (!isSearchMode && searchQuery.length >= 2) {
            const q = searchQuery.toLowerCase();
            result = result.filter(c =>
                (c.name || '').toLowerCase().includes(q) ||
                (c.kode_redeem || '').toLowerCase().includes(q) ||
                (c.credential_code || '').toLowerCase().includes(q)
            );
        }

        return result;
    }, [certificates, searchResults, isSearchMode, filterProgram, filterBasis, filterKelas, filterType, filterStatus, searchQuery]);

    // ============================================================
    // FIRESTORE SEARCH
    // ============================================================
    const handleSearch = async () => {
        const term = searchQuery.trim();
        if (!term) {
            setIsSearchMode(false);
            setSearchResults([]);
            return;
        }
        setSearching(true);
        setIsSearchMode(true);
        try {
            const collRef = collection(db, 'certificates');
            const results = new Map();

            // 1. Exact match kode_redeem
            const snapRedeem = await getDocs(query(collRef, where('kode_redeem', '==', term.toUpperCase())));
            snapRedeem.docs.forEach(d => {
                const raw = d.data();
                results.set(d.id, { id: d.id, ...raw, claimed_at_ms: raw.claimed_at?.toMillis?.() || raw.claimed_at?.seconds * 1000 || 0 });
            });

            // 2. Prefix match nama (case-sensitive, uppercase)
            const snapNama = await getDocs(query(collRef,
                where('name', '>=', term.toUpperCase()),
                where('name', '<=', term.toUpperCase() + '\uf8ff'),
                limit(30)
            ));
            snapNama.docs.forEach(d => {
                const raw = d.data();
                results.set(d.id, { id: d.id, ...raw, claimed_at_ms: raw.claimed_at?.toMillis?.() || raw.claimed_at?.seconds * 1000 || 0 });
            });

            // 3. Exact match credential_code
            const snapCred = await getDocs(query(collRef, where('credential_code', '==', term.toUpperCase())));
            snapCred.docs.forEach(d => {
                const raw = d.data();
                results.set(d.id, { id: d.id, ...raw, claimed_at_ms: raw.claimed_at?.toMillis?.() || raw.claimed_at?.seconds * 1000 || 0 });
            });

            setSearchResults([...results.values()]);
        } catch (err) {
            console.error('Search certificates error:', err);
        } finally {
            setSearching(false);
        }
    };

    const handleResetSearch = () => {
        setSearchQuery('');
        setIsSearchMode(false);
        setSearchResults([]);
    };

    // ============================================================
    // STATISTICS
    // ============================================================
    const hasActiveFilters = filterProgram !== 'all' || filterBasis !== 'all' || filterKelas !== 'all' || filterType !== 'all' || filterStatus !== 'all' || searchQuery.length >= 2;

    const stats = useMemo(() => {
        if (hasActiveFilters) {
            // If user is searching/filtering, show stats from the CURRENTLY loaded & filtered data
            return {
                total: filtered.length,
                completion: filtered.filter(c => c.type === 'completion').length,
                competency: filtered.filter(c => c.type === 'competency').length,
            };
        }
        // Otherwise, show the global server stats computed on load
        return serverStats;
    }, [filtered, hasActiveFilters, serverStats]);

    // ============================================================
    // HELPERS
    // ============================================================
    const formatDate = (ts) => {
        if (!ts) return '-';
        const date = ts.toDate ? ts.toDate() : new Date(ts.seconds ? ts.seconds * 1000 : ts);
        return date.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    };

    const statusBadge = (status) => {
        switch (status) {
            case 'generated': return { label: 'Generated', icon: CheckCircle, color: 'text-green-700 bg-green-50 border-green-200' };
            case 'pending': return { label: 'Pending', icon: Clock, color: 'text-amber-700 bg-amber-50 border-amber-200' };
            case 'error': return { label: 'Error', icon: XCircle, color: 'text-red-700 bg-red-50 border-red-200' };
            default: return { label: status || 'Unknown', icon: Clock, color: 'text-gray-600 bg-gray-50 border-gray-200' };
        }
    };

    const typeBadge = (type) => {
        if (type === 'competency') return { label: 'Kompetensi', color: 'text-purple-700 bg-purple-50 border-purple-200' };
        return { label: 'Penyelesaian', color: 'text-blue-700 bg-blue-50 border-blue-200' };
    };

    const programLabel = (prog) => PROGRAM_LABELS[prog] || prog || '-';

    // ============================================================
    // EXPORT CSV
    // ============================================================
    const handleExportCSV = () => {
        const headers = ['Credential Code', 'Nama', 'Tipe', 'Program', 'Kode Basis', 'Kode Kelas', 'Status', 'Tanggal Klaim'];
        const rows = filtered.map(c => [
            c.credential_code, c.name, c.type, programLabel(c.program),
            c.kode_basis, c.kode_kelas, c.status, formatDate(c.claimed_at)
        ]);
        const csv = [headers, ...rows].map(r => r.map(v => `"${(v || '').replace(/"/g, '""')}"`).join(',')).join('\n');
        const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = `sertifikat_${new Date().toISOString().slice(0, 10)}.csv`;
        a.click(); URL.revokeObjectURL(url);
    };

    // ============================================================
    // DELETE CERTIFICATE
    // ============================================================
    const handleDelete = async (cert) => {
        const { isConfirmed } = await showAlert.confirmDanger(
            'Hapus Sertifikat',
            `Hapus sertifikat "<strong>${cert.name}</strong>" (${cert.credential_code})?<br/><br/>Data akan dihapus permanen dari Firestore.`
        );
        if (!isConfirmed) return;

        setDeleting(cert.credential_code);
        try {
            await deleteDoc(doc(db, 'certificates', cert.id));
            setCertificates(prev => prev.filter(c => c.id !== cert.id));
            if (selectedCert?.id === cert.id) setSelectedCert(null);
            showAlert.success("Berhasil", "Sertifikat berhasil dihapus!");
        } catch (error) {
            console.error('Delete certificate error:', error);
            showAlert.error("Gagal", 'Gagal menghapus sertifikat: ' + error.message);
        } finally {
            setDeleting(null);
        }
    };

    // ============================================================
    // GENERATE PDF (Admin Manual Trigger)
    // ============================================================
    const handleGenerate = async (cert) => {
        if (GAS_CERT_URL.startsWith('GANTI_')) {
            showAlert.error("Validasi Gagal", 'GAS Web App URL belum dikonfigurasi.');
            return;
        }

        setGenerating(cert.credential_code);
        try {
            const claimedAt = cert.claimed_at?.toDate
                ? cert.claimed_at.toDate().getTime()
                : cert.claimed_at?.seconds
                    ? cert.claimed_at.seconds * 1000
                    : cert.claimed_at_ms || Date.now();

            const payload = {
                action: 'generate_certificate',
                data: {
                    credential_code: cert.credential_code,
                    name: cert.name,
                    type: cert.type,
                    program: cert.program,
                    kode_basis: cert.kode_basis,
                    kode_kelas: cert.kode_kelas,
                    claimed_at: claimedAt,
                    scores: cert.scores || null,
                },
            };

            const response = await fetch(GAS_CERT_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain' },
                body: JSON.stringify(payload),
                redirect: 'follow',
            });

            const result = await response.json();

            if (result.status !== 'success') {
                throw new Error(result.message || 'GAS error');
            }

            // Update Firestore
            await updateDoc(doc(db, 'certificates', cert.id), {
                status: 'generated',
                file_url: result.file_url,
                file_id: result.file_id,
                generated_at: Timestamp.now(),
            });

            // Update local state
            setCertificates(prev => prev.map(c =>
                c.id === cert.id ? { ...c, status: 'generated', file_url: result.file_url, file_id: result.file_id } : c
            ));
            if (selectedCert?.id === cert.id) {
                setSelectedCert(prev => ({ ...prev, status: 'generated', file_url: result.file_url, file_id: result.file_id }));
            }

            showAlert.success("Berhasil", 'PDF berhasil di-generate!');
        } catch (error) {
            console.error('Generate certificate error:', error);
            showAlert.error("Gagal", 'Gagal generate PDF: ' + error.message);
        } finally {
            setGenerating(null);
        }
    };

    // ============================================================
    // RENDER
    // ============================================================
    if (loading) {
        return (
            <div className="flex items-center justify-center p-12">
                <Loader2 size={24} className="animate-spin text-[#652f8e] mr-3" />
                <span className="text-gray-500">Memuat data sertifikat...</span>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-bold text-[#2e1a47]">Sertifikat Peserta</h1>
                    <p className="text-sm text-gray-500 mt-1">Pantau semua sertifikat yang diklaim siswa.</p>
                </div>
                <div className="flex items-center gap-2">
                    <button onClick={handleRefresh} disabled={refreshing}
                        className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-gray-600 bg-white border border-gray-200 hover:bg-gray-50 transition-all">
                        <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} /> Refresh
                    </button>
                    <button onClick={handleExportCSV} disabled={filtered.length === 0}
                        className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-white bg-[#652f8e] hover:bg-[#502570] transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed">
                        <Download size={14} /> Export CSV
                    </button>
                </div>
            </div>

            {/* Stats Cards */}
            <div className="grid grid-cols-3 gap-3">
                {[
                    { label: 'Total', value: stats.total, icon: Award, color: 'text-[#652f8e] bg-purple-50' },
                    { label: 'Penyelesaian', value: stats.completion, icon: FileText, color: 'text-blue-600 bg-blue-50' },
                    { label: 'Kompetensi', value: stats.competency, icon: Award, color: 'text-purple-600 bg-purple-50' },
                ].map((s, i) => (
                    <div key={i} className="bg-white rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 p-4 flex items-center gap-3">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${s.color}`}>
                            <s.icon size={20} />
                        </div>
                        <div>
                            <p className="text-[10px] font-bold text-gray-400 uppercase">{s.label}</p>
                            <p className="text-xl font-bold text-[#2e1a47]">{s.value}</p>
                        </div>
                    </div>
                ))}
            </div>

            {/* Filters */}
            <div className="bg-white rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 p-4">
                <div className="flex items-center gap-2 mb-3">
                    <Filter size={14} className="text-gray-400" />
                    <span className="text-xs font-bold text-gray-400 uppercase">Filter</span>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-7 gap-3">
                    {/* Search */}
                    <div className="col-span-2 md:col-span-2 flex gap-1.5">
                        <div className="relative flex-1">
                            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                            <input type="text" value={searchQuery}
                                onChange={e => { setSearchQuery(e.target.value); if (!e.target.value.trim()) handleResetSearch(); }}
                                onKeyDown={e => e.key === 'Enter' && handleSearch()}
                                placeholder="Nama / redeem / credential..."
                                className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-xl text-xs focus:ring-2 focus:ring-[#652f8e]/20 focus:border-[#652f8e] outline-none" />
                        </div>
                        <button onClick={handleSearch} disabled={searching || !searchQuery.trim()}
                            className="px-2.5 py-2 bg-[#652f8e] text-white rounded-xl hover:bg-[#502570] transition disabled:opacity-50 flex items-center">
                            {searching ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />}
                        </button>
                        {isSearchMode && (
                            <button onClick={handleResetSearch}
                                className="px-2.5 py-2 bg-gray-100 text-gray-500 rounded-xl hover:bg-gray-200 transition flex items-center">
                                <X size={13} />
                            </button>
                        )}
                    </div>

                    {/* Program */}
                    <select value={filterProgram} onChange={e => { setFilterProgram(e.target.value); setFilterKelas('all'); }}
                        className="px-3 py-2 border border-gray-200 rounded-xl text-xs bg-white focus:ring-2 focus:ring-[#652f8e]/20 focus:border-[#652f8e] outline-none">
                        <option value="all">Semua Program</option>
                        {uniquePrograms.map(p => <option key={p} value={p}>{programLabel(p)}</option>)}
                    </select>

                    {/* Kode Basis */}
                    <select value={filterBasis} onChange={e => { setFilterBasis(e.target.value); setFilterKelas('all'); }}
                        className="px-3 py-2 border border-gray-200 rounded-xl text-xs bg-white focus:ring-2 focus:ring-[#652f8e]/20 focus:border-[#652f8e] outline-none">
                        <option value="all">Semua Basis</option>
                        {uniqueBasis.map(b => <option key={b} value={b}>{b}</option>)}
                    </select>

                    {/* Kode Kelas */}
                    <select value={filterKelas} onChange={e => setFilterKelas(e.target.value)}
                        className="px-3 py-2 border border-gray-200 rounded-xl text-xs bg-white focus:ring-2 focus:ring-[#652f8e]/20 focus:border-[#652f8e] outline-none">
                        <option value="all">Semua Kelas</option>
                        {uniqueKelas.map(k => <option key={k} value={k}>{k}</option>)}
                    </select>

                    {/* Tipe */}
                    <select value={filterType} onChange={e => setFilterType(e.target.value)}
                        className="px-3 py-2 border border-gray-200 rounded-xl text-xs bg-white focus:ring-2 focus:ring-[#652f8e]/20 focus:border-[#652f8e] outline-none">
                        <option value="all">Semua Tipe</option>
                        <option value="completion">Penyelesaian</option>
                        <option value="competency">Kompetensi</option>
                    </select>

                    {/* Status */}
                    <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
                        className="px-3 py-2 border border-gray-200 rounded-xl text-xs bg-white focus:ring-2 focus:ring-[#652f8e]/20 focus:border-[#652f8e] outline-none">
                        <option value="all">Semua Status</option>
                        <option value="pending">Pending</option>
                        <option value="generated">Generated</option>
                        <option value="error">Error</option>
                    </select>
                </div>

                <div className="mt-2 text-xs text-gray-400 flex items-center gap-2">
                    {isSearchMode
                        ? <span className="text-purple-600 font-medium"> {filtered.length} hasil pencarian untuk "{searchQuery}"</span>
                        : <span>Menampilkan <span className="font-bold text-[#2e1a47]">{filtered.length}</span> dari {certificates.length} sertifikat yang dimuat</span>
                    }
                </div>
            </div>

            {/* Table */}
            <div className="bg-white rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 overflow-hidden">
                {filtered.length === 0 ? (
                    <div className="p-12 text-center">
                        <Award size={48} className="mx-auto mb-3 text-gray-200" />
                        <h3 className="text-lg font-bold text-gray-300">Tidak Ada Data</h3>
                        <p className="text-sm text-gray-400 mt-1">{certificates.length === 0 ? 'Belum ada sertifikat yang diklaim.' : 'Tidak ada hasil yang cocok dengan filter.'}</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="bg-gray-50 border-b border-gray-100">
                                    <th className="text-left px-4 py-3 text-[10px] font-bold text-gray-400 uppercase">#</th>
                                    <th className="text-left px-4 py-3 text-[10px] font-bold text-gray-400 uppercase">Nama</th>
                                    <th className="text-left px-4 py-3 text-[10px] font-bold text-gray-400 uppercase">Tipe</th>
                                    <th className="text-left px-4 py-3 text-[10px] font-bold text-gray-400 uppercase">Program</th>
                                    <th className="text-left px-4 py-3 text-[10px] font-bold text-gray-400 uppercase">Basis</th>
                                    <th className="text-left px-4 py-3 text-[10px] font-bold text-gray-400 uppercase">Kelas</th>
                                    <th className="text-left px-4 py-3 text-[10px] font-bold text-gray-400 uppercase">Status</th>
                                    <th className="text-left px-4 py-3 text-[10px] font-bold text-gray-400 uppercase">Tanggal</th>
                                    <th className="text-left px-4 py-3 text-[10px] font-bold text-gray-400 uppercase">Aksi</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filtered.map((cert, i) => {
                                    const sb = statusBadge(cert.status);
                                    const tb = typeBadge(cert.type);
                                    return (
                                        <tr key={cert.id} className="border-b border-gray-50 hover:bg-gray-50/50 transition-colors">
                                            <td className="px-4 py-3 text-xs text-gray-400">{i + 1}</td>
                                            <td className="px-4 py-3">
                                                <div className="font-bold text-[#2e1a47] text-sm">{cert.name}</div>
                                                <div className="text-[10px] text-gray-400 font-mono">{cert.credential_code}</div>
                                            </td>
                                            <td className="px-4 py-3">
                                                <span className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold border ${tb.color}`}>
                                                    {tb.label}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3 text-xs font-medium text-gray-600">{programLabel(cert.program)}</td>
                                            <td className="px-4 py-3 text-xs font-bold text-[#2e1a47]">{cert.kode_basis || '-'}</td>
                                            <td className="px-4 py-3 text-xs text-gray-500">{cert.kode_kelas || '-'}</td>
                                            <td className="px-4 py-3">
                                                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border ${sb.color}`}>
                                                    <sb.icon size={10} /> {sb.label}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3 text-xs text-gray-500">{formatDate(cert.claimed_at)}</td>
                                            <td className="px-4 py-3">
                                                <div className="flex items-center gap-1">
                                                    <button onClick={() => setSelectedCert(cert)}
                                                        className="p-1.5 rounded-xl text-gray-400 hover:bg-purple-50 hover:text-[#652f8e] transition-colors" title="Detail">
                                                        <Eye size={14} />
                                                    </button>
                                                    {(cert.status === 'pending' || cert.status !== 'generated') && (
                                                        <button onClick={() => handleGenerate(cert)} disabled={generating === cert.credential_code}
                                                            className="p-1.5 rounded-xl text-gray-400 hover:bg-green-50 hover:text-green-600 transition-colors disabled:opacity-50" title="Generate PDF">
                                                            {generating === cert.credential_code ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                                                        </button>
                                                    )}
                                                    <button onClick={() => handleDelete(cert)} disabled={deleting === cert.credential_code}
                                                        className="p-1.5 rounded-xl text-gray-400 hover:bg-red-50 hover:text-red-600 transition-colors disabled:opacity-50" title="Hapus">
                                                        {deleting === cert.credential_code ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* Load More Button — sembunyikan saat mode search */}
            {hasMore && filtered.length > 0 && !isSearchMode && (
                <div className="flex justify-center mt-4 pt-2 pb-6">
                    <button
                        onClick={loadMore}
                        disabled={loadingMore}
                        className="flex items-center gap-2 px-8 py-3 bg-white border border-gray-100 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] rounded-2xl text-sm font-bold text-[#652f8e] hover:bg-purple-50 hover:scale-[1.02] active:scale-95 transition-all disabled:opacity-50"
                    >
                        {loadingMore ? (
                            <><Loader2 size={16} className="animate-spin" /> Memuat data...</>
                        ) : (
                            <><ChevronDown size={16} /> Muat {ITEMS_PER_PAGE} Data Berikutnya</>
                        )}
                    </button>
                </div>
            )}

            {/* Detail Modal */}
            {selectedCert && (
                <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4 transition-all" onClick={() => setSelectedCert(null)}>
                    <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full flex flex-col max-h-[90vh]" onClick={e => e.stopPropagation()}>
                        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between shrink-0">
                            <h3 className="text-lg font-bold text-[#2e1a47]">Detail Sertifikat</h3>
                            <button onClick={() => setSelectedCert(null)} className="p-1.5 rounded-xl text-gray-400 hover:bg-gray-100 transition-colors">
                                <X size={18} />
                            </button>
                        </div>
                        <div className="px-6 py-5 space-y-3 flex-1 overflow-y-auto">
                            {[
                                ['Credential Code', selectedCert.credential_code, true],
                                ['Nama', selectedCert.name],
                                ['Tipe', selectedCert.type === 'competency' ? 'Kompetensi' : 'Penyelesaian'],
                                ['Program', programLabel(selectedCert.program)],
                                ['Kode Basis', selectedCert.kode_basis],
                                ['Kode Kelas', selectedCert.kode_kelas],
                                ['Kode Redeem', selectedCert.kode_redeem],
                                ['Status', selectedCert.status],
                                ['Tanggal Klaim', formatDate(selectedCert.claimed_at)],
                            ].map(([label, value, mono], i) => (
                                <div key={i} className="flex justify-between items-center py-1">
                                    <span className="text-xs text-gray-500">{label}</span>
                                    <span className={`text-sm font-bold text-[#2e1a47] ${mono ? 'font-mono' : ''}`}>{value || '-'}</span>
                                </div>
                            ))}

                            {/* Scores for competency certs */}
                            {selectedCert.type === 'competency' && selectedCert.scores && (
                                <div className="border-t border-gray-100 pt-3 mt-3">
                                    <h4 className="text-xs font-bold text-gray-400 uppercase mb-2">Nilai</h4>
                                    <div className="grid grid-cols-2 gap-2 mb-3">
                                        <div className="bg-blue-50 rounded-xl p-2 text-center">
                                            <p className="text-[10px] text-blue-500 font-bold">Pretest</p>
                                            <p className="text-lg font-bold text-blue-700">{selectedCert.scores.pretest ?? '-'}</p>
                                        </div>
                                        <div className="bg-green-50 rounded-xl p-2 text-center">
                                            <p className="text-[10px] text-green-500 font-bold">Postest</p>
                                            <p className="text-lg font-bold text-green-700">{selectedCert.scores.postest ?? '-'}</p>
                                        </div>
                                    </div>
                                    {selectedCert.scores.competencies?.length > 0 && (
                                        <div className="space-y-1.5">
                                            {selectedCert.scores.competencies.map((comp, i) => (
                                                <div key={i} className="flex justify-between items-center bg-gray-50 rounded-xl px-3 py-2">
                                                    <span className="text-xs font-medium text-gray-600">{comp.nama_kompetensi}</span>
                                                    <div className="flex gap-2">
                                                        {comp.quizzes?.map((q, qi) => (
                                                            <span key={qi} className="text-[10px] font-bold text-[#652f8e] bg-purple-50 px-1.5 py-0.5 rounded">
                                                                {q.tipe}: {q.score ?? '-'}
                                                            </span>
                                                        ))}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}

                            {selectedCert.file_url && (
                                <a href={selectedCert.file_url} target="_blank" rel="noopener noreferrer"
                                    className="mt-3 w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-[#652f8e] hover:bg-[#502570] transition-all">
                                    <Download size={14} /> Download PDF
                                </a>
                            )}

                            {/* Generate PDF Button */}
                            <button onClick={() => handleGenerate(selectedCert)} disabled={generating === selectedCert.credential_code}
                                className="mt-2 w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold text-green-700 bg-green-50 hover:bg-green-100 border border-green-200 transition-all disabled:opacity-50">
                                {generating === selectedCert.credential_code
                                    ? <><Loader2 size={14} className="animate-spin" /> Generating...</>
                                    : <><RefreshCw size={14} /> {selectedCert.status === 'generated' ? 'Re-Generate PDF' : 'Generate PDF'}</>
                                }
                            </button>

                            {/* Delete Button */}
                            <button onClick={() => handleDelete(selectedCert)} disabled={deleting === selectedCert.credential_code}
                                className="mt-2 w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold text-red-600 bg-red-50 hover:bg-red-100 border border-red-200 transition-all disabled:opacity-50">
                                {deleting === selectedCert.credential_code
                                    ? <><Loader2 size={14} className="animate-spin" /> Menghapus...</>
                                    : <><Trash2 size={14} /> Hapus Sertifikat</>
                                }
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
