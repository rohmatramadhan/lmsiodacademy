import { useState, useEffect, useRef } from 'react';
import { TrendingUp, TrendingDown, Users, Layers, Award, ChevronDown, RefreshCw } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { updateDashboardStats } from '../../utils/dashboardStats';

export default function InsightsSection({ stats, loading, onRefresh }) {
    const [activeTab, setActiveTab] = useState('BOOTCAMP'); // WPB, BOOTCAMP, VL
    const [sortMode, setSortMode] = useState('highest'); // highest, lowest
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const dropdownRef = useRef(null);

    const handleRefreshStats = async () => {
        setIsRefreshing(true);
        try {
            const result = await updateDashboardStats();
            if (result.success) {
                // Reload stats dari Firestore
                if (onRefresh) await onRefresh();
            } else {
                console.warn('Gagal refresh statistik:', result.error);
            }
        } catch (err) {
            console.error('Error refresh statistik:', err);
        } finally {
            setIsRefreshing(false);
        }
    };

    // Close dropdown on click outside
    useEffect(() => {
        function handleClickOutside(event) {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
                setIsDropdownOpen(false);
            }
        }
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    const currentData = stats[activeTab] || { popularClasses: [], popularMajors: [], batchFrequency: [] };

    // Helper for Label Display
    const getTabLabel = (tab) => tab === 'VL' ? 'Video Learning' : tab;

    const processList = (list) => {
        let sorted = [...list];
        if (sortMode === 'lowest') {
            sorted.reverse();
        }
        return sorted.slice(0, 5); // Take top 5
    };

    const RankCard = ({ title, icon: Icon, data, unit, color }) => (
        <div className="bg-white p-5 rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 border border-gray-100 flex-1 min-w-[300px]">
            <div className="flex justify-between items-start mb-4">
                <div className="flex items-center gap-3">
                    <div className={`p-2 rounded-lg ${color.bg}`}>
                        <Icon className={`w-5 h-5 ${color.text}`} />
                    </div>
                    <h3 className="font-bold text-textPrimary">{title}</h3>
                </div>
            </div>

            <div className="space-y-3">
                {data.length > 0 ? (
                    data.map((item, idx) => (
                        <div key={idx} className="flex justify-between items-center group">
                            <div className="flex items-center gap-3 overflow-hidden">
                                <span className={`text-xs font-bold w-5 h-5 flex items-center justify-center rounded-full ${idx < 3 ? 'bg-gray-800 text-white' : 'bg-gray-100 text-gray-500'}`}>
                                    {sortMode === 'highest' ? idx + 1 : currentData.popularClasses.length - idx}  {/* Simple rank display */}
                                </span>
                                <span className="text-sm font-medium text-gray-700 truncate max-w-[180px]" title={item.name}>
                                    {item.name || "Unknown"}
                                </span>
                            </div>
                            <span className="text-sm font-bold text-textPrimary whitespace-nowrap">
                                {item.count} <span className="text-[10px] text-gray-400 font-normal">{unit}</span>
                            </span>
                        </div>
                    ))
                ) : (
                    <div className="text-center py-6 text-gray-400 text-sm">
                        Belum ada data.
                    </div>
                )}
            </div>
        </div>
    );

    if (loading) return (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 animate-pulse">
            {[1, 2, 3].map(i => <div key={i} className="h-64 bg-gray-100 rounded-2xl"></div>)}
        </div>
    );

    return (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div className="flex items-center gap-3">
                    <h2 className="text-lg font-bold text-textPrimary">Statistik dan Insight</h2>
                    <button
                        onClick={handleRefreshStats}
                        disabled={isRefreshing}
                        title="Hitung ulang statistik dari data Firestore"
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${isRefreshing
                                ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                                : 'bg-[#FFC107]/10 text-[#F59E0B] hover:bg-[#FFC107]/20 hover:shadow-sm'
                            }`}
                    >
                        <RefreshCw size={14} className={isRefreshing ? 'animate-spin' : ''} />
                        {isRefreshing ? 'Memperbarui...' : 'Refresh'}
                    </button>
                </div>

                <div className="flex gap-2 z-10">
                    {/* Program Dropdown */}
                    <div className="relative" ref={dropdownRef}>
                        <button
                            onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                            className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-100 rounded-2xl text-sm font-bold text-textPrimary hover:bg-gray-50 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 min-w-[160px] justify-between transition-colors"
                        >
                            <span>{getTabLabel(activeTab)}</span>
                            <ChevronDown size={16} className={`text-gray-400 transition-transform ${isDropdownOpen ? 'rotate-180' : ''}`} />
                        </button>

                        <AnimatePresence>
                            {isDropdownOpen && (
                                <motion.div
                                    initial={{ opacity: 0, y: -10 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -10 }}
                                    className="absolute right-0 mt-2 w-48 bg-white border border-gray-100 rounded-2xl shadow-lg py-1 overflow-hidden"
                                >
                                    {['WPB', 'BOOTCAMP', 'VL'].map(tab => (
                                        <button
                                            key={tab}
                                            onClick={() => {
                                                setActiveTab(tab);
                                                setIsDropdownOpen(false);
                                            }}
                                            className={`w-full text-left px-4 py-2 text-sm transition-colors hover:bg-gray-50 ${activeTab === tab ? 'bg-[#FFC107] text-black font-bold' : 'text-gray-600 font-medium'
                                                }`}
                                        >
                                            {getTabLabel(tab)}
                                        </button>
                                    ))}
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>

                    {/* Sort Toggle */}
                    <button
                        onClick={() => setSortMode(prev => prev === 'highest' ? 'lowest' : 'highest')}
                        className="flex items-center gap-2 px-3 py-2 bg-white border border-gray-100 rounded-2xl text-sm font-bold text-gray-600 hover:bg-gray-50 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 h-full"
                    >
                        {sortMode === 'highest' ? <TrendingUp size={16} className="text-green-500" /> : <TrendingDown size={16} className="text-red-500" />}
                        <span className="hidden sm:inline">{sortMode === 'highest' ? 'Terbanyak' : 'Tersedikit'}</span>
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                <RankCard
                    title="Kelas Populer"
                    icon={Users}
                    color={{ bg: 'bg-blue-50', text: 'text-blue-600' }}
                    data={processList(currentData.popularClasses)}
                    unit="Siswa"
                />

                <RankCard
                    title="Jurusan Favorit"
                    icon={Award}
                    color={{ bg: 'bg-amber-50', text: 'text-amber-600' }}
                    data={processList(currentData.popularMajors)}
                    unit="Siswa"
                />

                <RankCard
                    title="Frekuensi Batch"
                    icon={Layers}
                    color={{ bg: 'bg-secondary/10', text: 'text-secondary' }}
                    data={processList(currentData.batchFrequency)}
                    unit="Batch"
                />
            </div>
        </div>
    );
}
