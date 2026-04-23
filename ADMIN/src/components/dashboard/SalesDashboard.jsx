import React, { useState, useMemo } from 'react';
import { 
    LineChart, Line, BarChart, Bar, PieChart, Pie, Cell, 
    XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer 
} from 'recharts';
import { Wallet, Users, Target, TrendingUp, Search, RefreshCw, AlertTriangle, Calendar, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useSalesData } from '../../hooks/useSalesData';
import { useRefundData } from '../../hooks/useRefundData';

const COLORS = ['#652f8e', '#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#FF6384', '#36A2EB', '#FFCE56'];

export default function SalesDashboard() {
    // Filters
    const [filterDate, setFilterDate] = useState({ type: 'current', start: '', end: '' });
    const [filterProduct, setFilterProduct] = useState('all');
    const [filterClass, setFilterClass] = useState('');

    const [showDateModal, setShowDateModal] = useState(false);
    const [tempDateRange, setTempDateRange] = useState({ start: '', end: '' });
    const [trendGroup, setTrendGroup] = useState('daily'); // daily, weekly, monthly
    const [topClassesProduct, setTopClassesProduct] = useState('all');
    const [activeLines, setActiveLines] = useState(['Total']);

    const LINE_COLORS = {
        Total: '#652f8e',
        BOOTCAMP: '#0088FE',
        WPB: '#00C49F',
        VIDEO_LEARNING: '#FF8042',
        ADDON: '#FFBB28',
        Refund: '#ef4444' // Warna merah untuk refund
    };

    const { filteredData, availableClasses, loading, error, refetch } = useSalesData(filterDate, filterProduct, filterClass);
    const { trendData, refundMetrics } = useRefundData(filterDate);

    const metrics = useMemo(() => {
        let grossRevenue = 0;
        let netRevenue = 0;
        let totalPeserta = 0;
        let addonRevenue = 0;
        let uniqueEmails = new Set();
        let emailCounts = {};
        
        // Structures for charts
        const dailyTrends = {};
        const productDist = {};
        const classDist = {}; // Revenue by class
        const jobDist = {};

        filteredData.forEach(item => {
            const hrgFinal = Number(item.Harga_Final || item.Amount) || 0;
            const hrgAddon = Number(item.Harga_Addon || item.HargaAddon) || 0;
            const admFee = Number(item.Admin_Fee) || 0;
            const chFee = Number(item.Channel_Fee) || 0;
            const qty = Number(item.Qty) || 1;

            grossRevenue += hrgFinal;
            netRevenue += (hrgFinal - Math.abs(admFee) - Math.abs(chFee));
            totalPeserta += qty;
            addonRevenue += hrgAddon;

            const email = String(item.Customer_Email || '').toLowerCase();
            if (email) {
                uniqueEmails.add(email);
                emailCounts[email] = (emailCounts[email] || 0) + 1;
            }

            // Trends Grouping
            let dateStr = 'Unknown';
            if (item.Timestamp) {
                const dateObj = new Date(item.Timestamp);
                if (trendGroup === 'monthly') {
                    dateStr = item.Timestamp.substring(0, 7); // YYYY-MM
                } else if (trendGroup === 'weekly') {
                    const day = dateObj.getDay();
                    const diff = dateObj.getDate() - day + (day === 0 ? -6 : 1); // Adjust to Monday
                    const monday = new Date(dateObj.setDate(diff));
                    dateStr = `W. ${monday.toISOString().substring(0, 10)}`;
                } else {
                    dateStr = item.Timestamp.substring(0, 10); // YYYY-MM-DD
                }
            }

            if (!dailyTrends[dateStr]) dailyTrends[dateStr] = { date: dateStr, Total: 0, BOOTCAMP: 0, WPB: 0, VIDEO_LEARNING: 0, ADDON: 0 };
            
            const prodType = String(item.Jenis_Produk || '').toUpperCase();
            const isKnownProd = ['BOOTCAMP', 'WPB', 'VIDEO_LEARNING'].includes(prodType);
            
            dailyTrends[dateStr].Total += hrgFinal;
            if (isKnownProd) {
                dailyTrends[dateStr][prodType] += (hrgFinal - hrgAddon);
            }
            dailyTrends[dateStr].ADDON += hrgAddon;

            // Product Dist
            const prod = item.Jenis_Produk || 'Unknown';
            if (!productDist[prod]) productDist[prod] = 0;
            productDist[prod] += hrgFinal;

            // Class Dist
            const cls = item.Kode_Kelas || item.Nama_Kelas || 'Unknown';
            if (!classDist[cls]) classDist[cls] = { name: cls, revenue: 0, participants: 0, product: item.Jenis_Produk };
            classDist[cls].revenue += hrgFinal;
            classDist[cls].participants += qty;

            // Job Dist
            let job = item.Info_Pekerjaan || item.Bidang_Pekerjaan || 'Lainnya';
            job = job.trim() || 'Lainnya';
            if (!jobDist[job]) jobDist[job] = 0;
            jobDist[job] += 1;
        });

        const repeatBuyers = Object.values(emailCounts).filter(c => c > 1).length;
        const totalUnique = uniqueEmails.size || 1;
        const repeatRate = ((repeatBuyers / totalUnique) * 100).toFixed(1);

        // Sort data for charts
        const trendData = Object.keys(dailyTrends).sort().map(date => dailyTrends[date]);
        const pieData = Object.keys(productDist).map(name => ({ name, value: productDist[name] }));
        
        const topClasses = Object.values(classDist)
            .filter(c => topClassesProduct === 'all' || String(c.product || '').toUpperCase() === topClassesProduct.toUpperCase())
            .sort((a, b) => b.revenue - a.revenue)
            .slice(0, 5);

        const topJobs = Object.keys(jobDist)
            .map(name => ({ name, count: jobDist[name] }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 7);

        return {
            grossRevenue, netRevenue, totalPeserta, addonRevenue, 
            repeatRate, trendData, pieData, topClasses, topJobs
        };
    }, [filteredData, trendGroup, topClassesProduct]);

    // Gabungkan data refund ke dalam tren utama untuk grafik perbandingan
    const combinedTrendData = useMemo(() => {
        const baseTrend = metrics.trendData || [];
        const refundMap = {};
        (trendData || []).forEach(r => { refundMap[r.date] = r.nominal; });

        return baseTrend.map(s => ({
            ...s,
            Refund: refundMap[s.date] || 0
        }));
    }, [metrics.trendData, trendData]);

    const formatRupiah = (val) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val || 0);

    const StatCard = ({ title, value, subValue, icon: Icon, color, bg }) => (
        <div className="bg-white p-4 rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 flex items-start gap-3 md:gap-4">
            <div className={`p-2 md:p-2.5 rounded-xl shrink-0 ${bg}`}>
                <Icon className={`w-4 h-4 md:w-5 md:h-5 ${color}`} />
            </div>
            <div className="flex-1 min-w-0">
                <p className="text-gray-500 text-[9px] md:text-[10px] font-semibold truncate" title={title}>{title}</p>
                <h3 className="text-sm md:text-base font-bold text-[#2e1a47] mt-0.5 break-words leading-tight">{value}</h3>
                {subValue && <p className="text-[9px] md:text-[10px] text-gray-400 mt-0.5 break-words line-clamp-2 leading-tight" title={subValue}>{subValue}</p>}
            </div>
        </div>
    );

    if (loading) {
        return (
            <div className="flex h-64 items-center justify-center text-gray-400">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#652f8e] mr-3"></div>
                Memuat Laporan Penjualan...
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
        <div className="space-y-6">
            {/* Filters */}
            <div className="bg-white p-4 rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 flex flex-wrap gap-4 items-center justify-between">
                <div className="flex flex-wrap gap-3 items-center">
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
                            className="bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-sm font-medium focus:ring-2 focus:ring-[#652f8e]/20 outline-none"
                        >
                            <option value="current">Bulan Berjalan</option>
                            <option value="previous">Bulan Lalu</option>
                            <option value="all">Semua Waktu</option>
                            <option value="custom">Rentang Tanggal Custom...</option>
                        </select>
                        
                        {filterDate.type === 'custom' && (
                            <button 
                                onClick={() => {
                                    setTempDateRange({ start: filterDate.start || '', end: filterDate.end || '' });
                                    setShowDateModal(true);
                                }}
                                className="flex items-center gap-1.5 px-3 py-2 bg-purple-50 border border-purple-100 text-[#652f8e] text-sm font-bold rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] hover:bg-purple-100 transition-colors"
                                title="Ubah Rentang Tanggal"
                            >
                                <Calendar size={14} />
                                {filterDate.start ? new Date(filterDate.start).toLocaleDateString('id-ID') : 'Awal'} 
                                <span className="text-gray-400 font-normal mx-1">s.d</span> 
                                {filterDate.end ? new Date(filterDate.end).toLocaleDateString('id-ID') : 'Akhir'}
                            </button>
                        )}
                    </div>

                    <select
                        value={filterProduct}
                        onChange={(e) => setFilterProduct(e.target.value)}
                        className="bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-[#652f8e]/20 outline-none"
                    >
                        <option value="all">Semua Produk</option>
                        <option value="BOOTCAMP">Bootcamp</option>
                        <option value="WPB">WPB</option>
                        <option value="VIDEO_LEARNING">Video Learning</option>
                    </select>

                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
                        <input
                            type="text"
                            placeholder="Cari Kode Kelas..."
                            list="class-list-dashboard"
                            value={filterClass}
                            onChange={(e) => setFilterClass(e.target.value)}
                            className="bg-gray-50 border border-gray-200 rounded-xl pl-9 pr-4 py-2 text-sm focus:ring-2 focus:ring-[#652f8e]/20 outline-none w-48 lg:w-64"
                        />
                        <datalist id="class-list-dashboard">
                            {availableClasses.map(cls => (
                                <option key={cls} value={cls} />
                            ))}
                        </datalist>
                    </div>
                </div>

                <div className="flex gap-2">
                    <button onClick={refetch} className="p-2 border border-gray-200 text-gray-600 rounded-xl hover:bg-gray-50" title="Refresh Data">
                        <RefreshCw size={18} />
                    </button>
                </div>
            </div>

            {/* Scorecards Row 1 — Sales Metrics */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard 
                    title="Gross Revenue" 
                    value={formatRupiah(metrics.grossRevenue)} 
                    subValue={`Net (Setelah Potongan): ${formatRupiah(metrics.netRevenue)}`}
                    icon={Wallet} color="text-green-600" bg="bg-green-50" 
                />
                <StatCard 
                    title="Penjualan Tiket" 
                    value={`${metrics.totalPeserta} Peserta`} 
                    subValue={`AOV: ${formatRupiah(metrics.grossRevenue / (metrics.totalPeserta || 1))}`}
                    icon={Users} color="text-blue-600" bg="bg-blue-50" 
                />
                <StatCard 
                    title="Pendapatan Addon / Review" 
                    value={formatRupiah(metrics.addonRevenue)} 
                    subValue="Ekstra Pendapatan dari Layanan Project"
                    icon={TrendingUp} color="text-purple-600" bg="bg-purple-50" 
                />
                <StatCard 
                    title="Customer Retention" 
                    value={`${metrics.repeatRate}%`} 
                    subValue="Repeat Buyer (Peserta yg beli > 1 kali)"
                    icon={Target} color="text-orange-600" bg="bg-orange-50" 
                />
            </div>

            {/* Scorecards Row 2 — Refund Metrics */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <StatCard
                    title="Total Refund (Periode Ini)"
                    value={formatRupiah(refundMetrics.totalNominal)}
                    subValue={`${refundMetrics.kasusMenunggu} menunggu transfer · ${refundMetrics.kasusSelesai} selesai`}
                    icon={TrendingUp} color="text-red-500" bg="bg-red-50"
                />
                <StatCard
                    title="Net Revenue Riil (Setelah Refund)"
                    value={formatRupiah(Math.max(0, metrics.netRevenue - refundMetrics.totalNominal))}
                    subValue={`Net Potongan ${formatRupiah(metrics.netRevenue)} - Refund ${formatRupiah(refundMetrics.totalNominal)}`}
                    icon={Wallet} color="text-emerald-600" bg="bg-emerald-50"
                />
            </div>

            {/* Charts Row 1 */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="bg-white p-5 rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 lg:col-span-2">
                    <div className="flex flex-col sm:flex-row justify-between items-start gap-4 mb-6">
                        <div>
                            <h3 className="text-md font-bold text-[#2e1a47]">Tren Pendapatan</h3>
                            <div className="flex items-center gap-1 mt-3 overflow-x-auto no-scrollbar pb-1" style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
                                {Object.keys(LINE_COLORS).map(key => (
                                    <button
                                        key={key}
                                        onClick={() => setActiveLines(prev => 
                                            prev.includes(key) ? prev.filter(l => l !== key) : [...prev, key]
                                        )}
                                        className={`px-2 py-1.5 rounded-xl text-[10px] font-bold border transition-all flex items-center gap-1 shrink-0
                                            ${activeLines.includes(key) 
                                                ? `bg-gray-900 border-gray-900 text-white shadow-md` 
                                                : `bg-white border-gray-200 text-gray-500 hover:border-gray-300`}`}
                                    >
                                        <div className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: LINE_COLORS[key] }}></div>
                                        {key === 'VIDEO_LEARNING' ? 'Video' : key === 'ADDON' ? 'Review' : key}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <select 
                            value={trendGroup} 
                            onChange={(e) => setTrendGroup(e.target.value)}
                            className="bg-gray-50 border border-gray-200 text-xs font-medium text-gray-600 rounded-xl px-2 py-1.5 focus:ring-2 focus:ring-[#652f8e]/20 outline-none cursor-pointer self-end sm:self-start"
                        >
                            <option value="daily">Harian</option>
                            <option value="weekly">Mingguan</option>
                            <option value="monthly">Bulanan</option>
                        </select>
                    </div>
                    <div className="h-64">
                        <ResponsiveContainer width="100%" height="100%">
                            <LineChart data={combinedTrendData} margin={{ left: -20, right: 10 }}>
                                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                                <XAxis 
                                    dataKey="date" 
                                    tick={{fontSize: 10, fill: '#6b7280'}} 
                                    tickFormatter={(val) => {
                                        try {
                                            if (trendGroup === 'monthly') {
                                                const [y, m] = val.split('-');
                                                return new Date(y, m-1).toLocaleDateString('id-ID', { month: 'short', year: 'numeric' });
                                            }
                                            const cleanVal = val.replace('W. ', '');
                                            const d = new Date(cleanVal);
                                            return d.toLocaleDateString('id-ID', { 
                                                weekday: 'short', 
                                                day: 'numeric', 
                                                month: 'short' 
                                            });
                                        } catch(e) { return val; }
                                    }}
                                />
                                <YAxis 
                                    width={80}
                                    tickFormatter={(val) => `Rp ${val/1000}k`} 
                                    tick={{fontSize: 10, fill: '#6b7280'}} 
                                />
                                <Tooltip 
                                    labelFormatter={(val) => {
                                        try {
                                            const cleanVal = val.replace('W. ', '');
                                            return new Date(cleanVal).toLocaleDateString('id-ID', { 
                                                weekday: 'long', 
                                                day: 'numeric', 
                                                month: 'long', 
                                                year: 'numeric' 
                                            });
                                        } catch(e) { return val; }
                                    }}
                                    formatter={(value, name) => [formatRupiah(value), name === 'VIDEO_LEARNING' ? 'Video Learning' : name === 'ADDON' ? 'Review Project' : name]} 
                                    contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                                />
                                {activeLines.map(lineKey => (
                                    <Line 
                                        key={lineKey}
                                        type="monotone" 
                                        dataKey={lineKey} 
                                        name={lineKey}
                                        stroke={LINE_COLORS[lineKey]} 
                                        strokeWidth={lineKey === 'Total' || lineKey === 'Refund' ? 3 : 2} 
                                        dot={lineKey === 'Total' || lineKey === 'Refund' ? {r: 4, fill: LINE_COLORS[lineKey]} : false} 
                                        activeDot={{r: 6, fill: LINE_COLORS[lineKey], stroke: '#fff', strokeWidth: 2}} 
                                        connectNulls
                                    />
                                ))}
                            </LineChart>
                        </ResponsiveContainer>
                    </div>
                </div>
                
                <div className="bg-white p-5 rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100">
                    <h3 className="text-md font-bold mb-4 text-[#2e1a47]">Pendapatan per Tipe Produk</h3>
                    <div className="h-64">
                        <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                                <Pie 
                                    data={metrics.pieData} 
                                    cx="50%" cy="50%" 
                                    innerRadius={60} outerRadius={80} 
                                    paddingAngle={5} dataKey="value"
                                >
                                    {metrics.pieData.map((entry, index) => (
                                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                                    ))}
                                </Pie>
                                <Tooltip formatter={(value) => formatRupiah(value)} />
                                <Legend />
                            </PieChart>
                        </ResponsiveContainer>
                    </div>
                </div>
            </div>

            {/* Charts Row 2 */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white p-5 rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100">
                    <div className="flex justify-between items-start mb-4">
                        <h3 className="text-md font-bold text-[#2e1a47]">Top 5 Kelas Terlaris (Revenue)</h3>
                        <select 
                            value={topClassesProduct} 
                            onChange={(e) => setTopClassesProduct(e.target.value)}
                            className="bg-gray-50 border border-gray-200 text-[10px] font-medium text-gray-600 rounded-xl px-2 py-1 focus:ring-2 focus:ring-[#652f8e]/20 outline-none cursor-pointer"
                        >
                            <option value="all">Semua</option>
                            <option value="BOOTCAMP">Bootcamp</option>
                            <option value="WPB">WPB</option>
                            <option value="VIDEO_LEARNING">Video</option>
                        </select>
                    </div>
                    <div className="h-64">
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={metrics.topClasses} layout="vertical" margin={{ left: -20, right: 20 }}>
                                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                                <XAxis type="number" tickFormatter={(val) => `Rp ${val/1000}k`} tick={{fontSize: 10}} />
                                <YAxis dataKey="name" type="category" width={60} tick={{fontSize: 10, fontWeight: 'bold'}} />
                                <Tooltip formatter={(value) => formatRupiah(value)} />
                                <Bar dataKey="revenue" fill="#36A2EB" radius={[0, 4, 4, 0]} />
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                </div>

                <div className="bg-white p-5 rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100">
                    <h3 className="text-md font-bold mb-4 text-[#2e1a47]">Demografi Pekerjaan Peserta</h3>
                    <div className="h-64">
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={metrics.topJobs} margin={{ top: 20 }}>
                                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                                <XAxis dataKey="name" tick={{fontSize: 10}} interval={0} angle={-25} textAnchor="end" height={60} />
                                <YAxis />
                                <Tooltip />
                                <Bar dataKey="count" fill="#FF8042" radius={[4, 4, 0, 0]}>
                                    {metrics.topJobs.map((entry, index) => (
                                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                                    ))}
                                </Bar>
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                </div>
            </div>
            {/* Custom Date Filter Modal */}
            <AnimatePresence>
                {showDateModal && (
                    <motion.div
                        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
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
        </div>
    );
}
