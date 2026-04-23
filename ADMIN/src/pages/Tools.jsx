import React, { useState, useEffect, useMemo } from 'react';
import { 
    Database, Server, ExternalLink, RefreshCw, Upload, Download, 
    CheckCircle, XCircle, Clock, History, ChevronDown, ChevronUp, 
    Search as SearchIcon, ToggleLeft, ToggleRight, Loader2, 
    Wrench, Calendar, Image as ImageIcon, Link as LinkIcon, 
    AlertTriangle, LayoutGrid, Filter, Trash2
} from 'lucide-react';
import { db } from '../lib/firebase';
import { motion, AnimatePresence } from 'framer-motion';
import MaintenanceToggle from '../components/MaintenanceToggle';
import ProjectScheduleToggle from '../components/ProjectScheduleToggle';
import WebhooksConfig from '../components/WebhooksConfig';
import LogDetailCard from '../components/LogDetailCard';
import ConfirmationModal from '../components/ConfirmationModal';
import { collection, query, orderBy, limit, getDocs, where, writeBatch, doc, updateDoc, getDoc } from 'firebase/firestore';
import { formatDisplayDate } from '../utils/dateUtils';
import { certCurriculumService } from '../services/certCurriculumService';
import { useAuth } from '../hooks/useAuth';

const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

export default function Tools() {
    const { user } = useAuth();
    const [certSettings, setCertSettings] = useState({ users_bootcamp: false, users_wpb: false, users_vl: false });
    const [globalTemplates, setGlobalTemplates] = useState(null);
    const [settingsLoading, setSettingsLoading] = useState(true);
    const [settingsSaving, setSettingsSaving] = useState(null);

    const [logsCache, setLogsCache] = useState({ data: [], timestamp: null });
    const [loadingLogs, setLoadingLogs] = useState(true);
    const [expandedLogId, setExpandedLogId] = useState(null);
    const [previewCache, setPreviewCache] = useState({});
    const [showRollbackModal, setShowRollbackModal] = useState(false);
    const [selectedLog, setSelectedLog] = useState(null);
    const [isRollingBack, setIsRollingBack] = useState(false);
    const [toastMessage, setToastMessage] = useState('');

    const [filters, setFilters] = useState({ actionType: 'all', status: 'all', search: '' });
    const [logPage, setLogPage] = useState(1);
    const LOGS_LIMIT = 10;

    useEffect(() => {
        fetchLogs();
        certCurriculumService.getCertificateSettings().then(s => setCertSettings(s));
        certCurriculumService.getGlobalTemplates().then(t => {
            setGlobalTemplates(t);
            setSettingsLoading(false);
        });
    }, []);

    const handleCertToggle = async (programKey) => {
        const newSettings = { ...certSettings, [programKey]: !certSettings[programKey] };
        setCertSettings(newSettings);
        setSettingsSaving('saving');
        const result = await certCurriculumService.saveCertificateSettings(newSettings);
        setSettingsSaving(result.success ? 'saved' : null);
        if (result.success) setTimeout(() => setSettingsSaving(null), 2000);
    };

    const fetchLogs = async (forceRefresh = false) => {
        const now = Date.now();
        if (!forceRefresh && logsCache.data.length > 0 && logsCache.timestamp && (now - logsCache.timestamp) < CACHE_TTL) {
            setLoadingLogs(false);
            return;
        }

        setLoadingLogs(true);
        try {
            const q = query(
                collection(db, "import_export_logs"),
                orderBy("timestamp", "desc"),
                limit(20)
            );
            const snapshot = await getDocs(q);
            const logs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            setLogsCache({ data: logs, timestamp: now });
        } catch (err) {
            console.error("Error fetching logs:", err);
        } finally {
            setLoadingLogs(false);
        }
    };

    const handleRefresh = () => {
        setLogsCache({ data: [], timestamp: null });
        setPreviewCache({});
        setLogPage(1);
        fetchLogs(true);
    };

    const toggleExpand = (logId) => setExpandedLogId(prev => prev === logId ? null : logId);

    const showToast = (message) => {
        setToastMessage(message);
        setTimeout(() => setToastMessage(''), 3000);
    };

    const handleRollback = (log) => {
        setSelectedLog(log);
        setShowRollbackModal(true);
    };

    const confirmRollback = async () => {
        if (!selectedLog) return;
        setIsRollingBack(true);
        try {
            const batchId = selectedLog.metadata?.batchId;
            if (!batchId) throw new Error('Batch ID tidak ditemukan. Data ini di-import sebelum fitur tracking diimplementasi.');

            const q = query(collection(db, selectedLog.collectionTarget || 'users'), where('Import_Batch_ID', '==', batchId));
            const snapshot = await getDocs(q);
            if (snapshot.empty) throw new Error(`Tidak ada data ditemukan dengan Batch ID: ${batchId}.`);

            const batch = writeBatch(db);
            snapshot.docs.forEach(docSnapshot => batch.delete(docSnapshot.ref));
            await batch.commit();

            await updateDoc(doc(db, 'import_export_logs', selectedLog.id), {
                status: 'rolled_back',
                rolled_back_at: new Date().toISOString(),
                rolled_back_by: user?.email || 'admin'
            });

            showToast(`Berhasil rollback ${snapshot.size} data`);
            setShowRollbackModal(false);
            setSelectedLog(null);
            handleRefresh();
        } catch (err) {
            showToast(`Gagal rollback: ${err.message}`);
        } finally {
            setIsRollingBack(false);
        }
    };


    const filteredLogs = useMemo(() => {
        let result = [...logsCache.data];
        if (filters.actionType !== 'all') result = result.filter(log => log.actionType === filters.actionType);
        if (filters.status !== 'all') result = result.filter(log => log.status === filters.status);
        if (filters.search) {
            const s = filters.search.toLowerCase();
            result = result.filter(log => (log.metadata?.fileName?.toLowerCase().includes(s)) || (log.adminEmail?.toLowerCase().includes(s)));
        }
        return result;
    }, [logsCache.data, filters]);

    const ToolCard = ({ title, desc, icon: Icon, url, color }) => (
        <a href={url} target="_blank" rel="noopener noreferrer" className="flex items-center p-4 bg-white rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 hover:shadow-lg hover:-translate-y-0.5 transition-all cursor-pointer group gap-4">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${color} bg-opacity-10 shadow-inner`}>
                <Icon className={`w-5 h-5 ${color.replace('bg-', 'text-')}`} />
            </div>
            <div className="flex-1 min-w-0">
                <h3 className="font-black text-gray-900 mb-0.5 group-hover:text-violet-600 transition-colors flex items-center gap-1.5 text-xs uppercase tracking-tighter">
                    {title} <ExternalLink size={12} className="opacity-30" />
                </h3>
                <p className="text-gray-400 text-[10px] font-medium truncate">{desc}</p>
            </div>
        </a>
    );

    return (
        <div className="max-w-7xl mx-auto space-y-8 pb-12 px-4 md:px-6">
            {/* Header Section */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mt-4 px-2">
                <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-2xl bg-white text-violet-600 flex items-center justify-center shrink-0 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100">
                        <Wrench size={24} />
                    </div>
                    <div>
                        <h1 className="text-2xl font-black text-gray-900 tracking-tighter uppercase leading-none">Admin Tools</h1>
                        <p className="text-gray-400 text-[11px] font-medium mt-1.5 uppercase tracking-wider">Manajemen sistem & kontrol database</p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 bg-white/50 p-1.5 rounded-[2rem] border border-gray-100/50 backdrop-blur-sm shadow-sm">
                    <button onClick={handleRefresh} className="flex items-center gap-2 px-5 py-2.5 bg-white border border-gray-100 text-gray-600 font-black text-[10px] uppercase tracking-wider rounded-[1.25rem] hover:bg-gray-50 transition-all shadow-sm">
                        <RefreshCw size={14} className={loadingLogs ? "animate-spin text-violet-600" : ""} />
                        Refresh Data
                    </button>
                </div>
            </div>

            <div className="flex flex-col gap-8">
                {/* Status Toggles Section */}
                <div className="space-y-4">
                    <div className="flex items-center gap-2 px-1">
                        <div className="w-1.5 h-1.5 rounded-full bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.5)]"></div>
                        <h3 className="text-[10px] font-black text-gray-800 uppercase tracking-widest">Kontrol Status Sistem</h3>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="bg-white rounded-3xl p-6 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 h-full">
                            {user?.role === 'admin' && <MaintenanceToggle />}
                        </div>
                        <div className="bg-white rounded-3xl p-6 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 h-full">
                            <ProjectScheduleToggle />
                        </div>
                    </div>
                </div>

                {/* Certificate Settings Section */}
                {user?.role === 'admin' && (
                    <div className="space-y-4">
                        <div className="flex items-center gap-2 px-1">
                            <div className="w-1.5 h-1.5 rounded-full bg-violet-500 shadow-[0_0_8px_rgba(139,92,246,0.5)]"></div>
                            <h3 className="text-[10px] font-black text-gray-800 uppercase tracking-widest">Konfigurasi Sertifikat</h3>
                        </div>
                        <div className="bg-white rounded-3xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 p-8 space-y-8">
                            {/* Templates */}
                            <div className="space-y-6">
                                <div className="flex items-center justify-between">
                                    <h4 className="text-xs font-black text-gray-900 uppercase tracking-tighter flex items-center gap-2">
                                        <ImageIcon size={14} className="text-violet-600" /> Default Templates
                                    </h4>
                                    <button onClick={async () => {
                                        setSettingsSaving('saving');
                                        const res = await certCurriculumService.saveGlobalTemplates(globalTemplates);
                                        setSettingsSaving(res.success ? 'saved' : null);
                                        if (res.success) setTimeout(() => setSettingsSaving(null), 2000);
                                    }} className="px-5 py-2 bg-violet-600 text-white rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-violet-700 transition-all shadow-lg shadow-violet-200">
                                        {settingsSaving === 'saving' ? <Loader2 size={14} className="animate-spin" /> : "Simpan Perubahan"}
                                    </button>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                    {['users_bootcamp', 'users_wpb', 'users_vl'].map((p) => (
                                        <div key={p} className="p-5 bg-gray-50/50 rounded-2xl border border-gray-100 space-y-3">
                                            <div className="flex items-center justify-between">
                                                <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{p.split('_')[1]}</span>
                                                <ImageIcon size={12} className="text-gray-300" />
                                            </div>
                                            <input type="text" value={globalTemplates?.[p]?.completion || ''} onChange={(e) => setGlobalTemplates({ ...globalTemplates, [p]: { ...globalTemplates[p], completion: e.target.value } })} className="w-full px-4 py-2.5 bg-white border border-gray-100 rounded-xl text-[11px] font-mono focus:ring-2 focus:ring-violet-500/20 outline-none transition-all" placeholder="ID Google Slides" />
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Access Toggles */}
                            <div className="space-y-4 pt-8 border-t border-gray-50">
                                <h4 className="text-xs font-black text-gray-900 uppercase tracking-tighter flex items-center gap-2">
                                    <CheckCircle size={14} className="text-emerald-500" /> Akses Sertifikat per Program
                                </h4>
                                <div className="flex flex-wrap gap-4">
                                    {Object.entries(certCurriculumService.PROGRAM_MAP).map(([key, label]) => (
                                        <button key={key} onClick={() => !settingsLoading && handleCertToggle(key)} className={`flex items-center gap-4 px-6 py-3 rounded-2xl border-2 transition-all ${certSettings[key] ? 'border-emerald-100 bg-emerald-50 text-emerald-700' : 'border-gray-100 bg-white text-gray-400 hover:border-gray-200'}`}>
                                            {certSettings[key] ? <ToggleRight size={24} className="text-emerald-500" /> : <ToggleLeft size={24} className="text-gray-300" />}
                                            <div className="text-left">
                                                <span className="text-[10px] font-black uppercase tracking-wider block">{label}</span>
                                                <span className="text-[9px] font-bold opacity-60">{certSettings[key] ? 'AKTIF' : 'NONAKTIF'}</span>
                                            </div>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* Automasi Section */}
                <div className="grid grid-cols-1 xl:grid-cols-3 gap-8">
                    {/* Webhooks (2/3) */}
                    <div className="xl:col-span-2 space-y-4">
                        <div className="flex items-center gap-2 px-1">
                            <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]"></div>
                            <h3 className="text-[10px] font-black text-gray-800 uppercase tracking-widest">Automasi Webhooks</h3>
                        </div>
                        {user?.role === 'admin' && <WebhooksConfig showToast={showToast} />}
                    </div>

                    {/* External Tools (1/3) */}
                    {user?.role === 'admin' && (
                        <div className="xl:col-span-1 space-y-4">
                            <div className="flex items-center gap-2 px-1">
                                <div className="w-1.5 h-1.5 rounded-full bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.5)]"></div>
                                <h3 className="text-[10px] font-black text-gray-800 uppercase tracking-widest">External Tools</h3>
                            </div>
                            <div className="flex flex-col gap-4">
                                <ToolCard title="GAS Sync" desc="Script Editor Sync" icon={RefreshCw} url="https://script.google.com/u/0/home/projects/140OQL296sLAX3JoMQeraPhzDB7J3dqHC4myfuRcOHY-BWAbJzAMD9iq0/edit" color="bg-blue-600" />
                                <ToolCard title="Firestore" desc="Firebase Console" icon={Database} url="https://console.firebase.google.com/project/student-center-ioda/firestore" color="bg-amber-600" />
                            </div>
                        </div>
                    )}
                </div>


            </div>

            {/* Logs Section - Full Width */}
            <div className="space-y-4">
                <div className="flex items-center justify-between px-1">
                    <div className="flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.5)]"></div>
                        <h3 className="text-[10px] font-black text-gray-800 uppercase tracking-widest">Riwayat Operasi Database</h3>
                    </div>
                    <div className="flex items-center gap-2 bg-white/50 p-1 rounded-2xl border border-gray-100 backdrop-blur-sm shadow-sm">
                        <div className="relative">
                            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-3 h-3" />
                            <input type="text" placeholder="Cari log..." value={filters.search} onChange={(e) => setFilters({ ...filters, search: e.target.value })} className="pl-8 pr-3 py-1.5 bg-transparent text-[10px] font-medium focus:outline-none w-40" />
                        </div>
                        <select value={filters.actionType} onChange={(e) => setFilters({ ...filters, actionType: e.target.value })} className="bg-transparent text-[10px] font-black uppercase px-2 py-1.5 border-l border-gray-100 outline-none">
                            <option value="all">Semua</option>
                            <option value="import">Import</option>
                            <option value="export">Export</option>
                        </select>
                    </div>
                </div>

                <div className="bg-white rounded-[2rem] shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 overflow-hidden">
                    {loadingLogs ? (
                        <div className="p-20 text-center space-y-4">
                            <Loader2 className="w-8 h-8 animate-spin text-violet-600 mx-auto" />
                            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Sinkronisasi Log...</p>
                        </div>
                    ) : filteredLogs.length === 0 ? (
                        <div className="p-20 text-center space-y-4">
                            <History className="w-8 h-8 text-gray-200 mx-auto" />
                            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Tidak ada data log</p>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-separate border-spacing-0">
                                <thead>
                                    <tr className="bg-gray-50/50 border-b border-gray-100 text-[9px] text-gray-400 uppercase font-black tracking-widest whitespace-nowrap">
                                        <th className="px-4 py-4 w-10"></th>
                                        <th className="px-4 py-4">Waktu</th>
                                        <th className="px-4 py-4">Admin</th>
                                        <th className="px-4 py-4 text-center">Aksi</th>
                                        <th className="px-4 py-4">Target</th>
                                        <th className="px-4 py-4 text-center">Data</th>
                                        <th className="px-4 py-4 text-center">Status</th>
                                        <th className="px-4 py-4">File / Info</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-50">
                                    {filteredLogs.slice((logPage - 1) * LOGS_LIMIT, logPage * LOGS_LIMIT).map((log) => (
                                        <React.Fragment key={log.id}>
                                            <tr onClick={() => toggleExpand(log.id)} className="hover:bg-violet-50/30 transition-all cursor-pointer group">
                                                <td className="px-4 py-3 text-center">
                                                    {expandedLogId === log.id ? <ChevronUp size={14} className="text-violet-600" /> : <ChevronDown size={14} className="text-gray-300 group-hover:text-violet-400" />}
                                                </td>
                                                <td className="px-4 py-3 whitespace-nowrap">
                                                    <span className="text-[10px] font-bold text-gray-500 flex items-center gap-1.5">
                                                        <Clock size={12} className="text-gray-300" /> {formatDisplayDate(log.timestamp)}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-3">
                                                    <span className="text-[10px] font-bold text-gray-400 truncate block max-w-[100px]">{log.adminEmail || '—'}</span>
                                                </td>
                                                <td className="px-4 py-3 text-center">
                                                    <span className={`text-[8px] font-black px-2 py-0.5 rounded-lg uppercase tracking-wider ${log.actionType === 'import' ? 'bg-blue-50 text-blue-600 border border-blue-100' : 'bg-emerald-50 text-emerald-600 border border-emerald-100'}`}>
                                                        {log.actionType}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-3">
                                                    <span className="text-[10px] font-black text-gray-800 uppercase tracking-tighter">{log.collectionTarget}</span>
                                                </td>
                                                <td className="px-4 py-3 text-center">
                                                    <span className="text-[10px] font-black text-gray-900">{log.totalRecords}</span>
                                                </td>
                                                <td className="px-4 py-3 text-center">
                                                    {log.status === 'success' ? (
                                                        <span className="text-[8px] font-black bg-emerald-50 text-emerald-600 border border-emerald-100 px-2 py-0.5 rounded-lg uppercase tracking-widest flex items-center justify-center gap-1">
                                                            <div className="w-1 h-1 rounded-full bg-emerald-500"></div> Sukses
                                                        </span>
                                                    ) : (
                                                        <span className="text-[8px] font-black bg-red-50 text-red-600 border border-red-100 px-2 py-0.5 rounded-lg uppercase tracking-widest flex items-center justify-center gap-1">
                                                            <div className="w-1 h-1 rounded-full bg-red-500"></div> Gagal
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="px-4 py-3">
                                                    <div className="flex flex-col">
                                                        <span className="text-[10px] font-bold text-gray-400 truncate max-w-[150px]">{log.metadata?.fileName || '—'}</span>
                                                        {log.errorMessage && <span className="text-[9px] text-red-500 font-bold flex items-center gap-1">
                                                            <AlertTriangle size={10} /> Terjadi Error
                                                        </span>}
                                                    </div>
                                                </td>
                                            </tr>
                                            <AnimatePresence>
                                                {expandedLogId === log.id && (
                                                    <tr>
                                                        <td colSpan="8" className="p-0 bg-gray-50/30">
                                                            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                                                                <LogDetailCard log={log} previewCache={previewCache} setPreviewCache={setPreviewCache} onRollback={handleRollback} />
                                                            </motion.div>
                                                        </td>
                                                    </tr>
                                                )}
                                            </AnimatePresence>
                                        </React.Fragment>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                    <div className="px-6 py-4 bg-gray-50/50 border-t border-gray-100 flex items-center justify-between">
                        <span className="text-[10px] font-bold text-gray-400">Total {filteredLogs.length} Operasi</span>
                        <div className="flex items-center gap-2">
                            <button onClick={() => setLogPage(p => Math.max(1, p - 1))} disabled={logPage === 1} className="px-3 py-1 bg-white border border-gray-200 rounded-xl text-[10px] font-black uppercase disabled:opacity-30 hover:bg-gray-50 transition-all">Prev</button>
                            <span className="text-[10px] font-black text-violet-600">{logPage}</span>
                            <button onClick={() => setLogPage(p => p + 1)} disabled={logPage * LOGS_LIMIT >= filteredLogs.length} className="px-3 py-1 bg-white border border-gray-200 rounded-xl text-[10px] font-black uppercase disabled:opacity-30 hover:bg-gray-50 transition-all">Next</button>
                        </div>
                    </div>
                </div>
            </div>

            {/* Modals */}
            <ConfirmationModal 
                isOpen={showRollbackModal} 
                onClose={() => setShowRollbackModal(false)} 
                onConfirm={confirmRollback} 
                title="Konfirmasi Rollback Data" 
                message={`Anda akan menghapus permanen ${selectedLog?.totalRecords || 0} data dari "${selectedLog?.metadata?.fileName}".`} 
                warning="Tindakan ini tidak bisa dibatalkan!" 
                confirmText="Ya, Rollback" 
                cancelText="Batal" 
                danger={true} 
                isLoading={isRollingBack} 
            />

            <AnimatePresence>
                {toastMessage && (
                    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }} className="fixed bottom-8 right-8 z-[100] bg-gray-900 text-white px-6 py-3 rounded-2xl shadow-2xl flex items-center gap-3">
                        <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></div>
                        <span className="text-xs font-black uppercase tracking-wider">{toastMessage}</span>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
