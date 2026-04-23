import { useState, useEffect, useMemo } from 'react';
import { collection, getDocs, query, orderBy } from 'firebase/firestore';
import { salesDb } from '../lib/firebase';

/**
 * Hook untuk mengambil data Refund dari salesDb -> cancellation_tracking.
 * Hanya mengambil data dengan status "REFUND" (siswa yang memilih refund).
 */
export function useRefundData(filterDate) {
    const [rawData, setRawData] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const fetchData = async () => {
        setLoading(true);
        setError(null);
        try {
            const q = query(
                collection(salesDb, 'cancellation_tracking'),
                orderBy('waktu_cancel', 'desc')
            );
            const snap = await getDocs(q);
            const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            // Mengambil semua data pembatalan tanpa filter status
            setRawData(data);
        } catch (err) {
            console.error('useRefundData error:', err);
            setError('Gagal memuat data pembatalan.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, []);

    /**
     * Filter data refund berdasarkan periode yang sama dengan Sales Dashboard.
     */
    const filteredData = useMemo(() => {
        if (!rawData.length) return [];

        const now = new Date();
        const startOfCurrentMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
        const startOfPrevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
        const endOfPrevMonth = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999).getTime();

        return rawData.filter(item => {
            // Normalisasi timestamp (bisa string ISO atau Firestore Timestamp)
            let txTime;
            if (item.waktu_cancel?.toMillis) {
                txTime = item.waktu_cancel.toMillis();
            } else if (item.waktu_cancel) {
                txTime = new Date(item.waktu_cancel).getTime();
            } else {
                return false;
            }

            if (!filterDate || filterDate.type === 'all') return true;
            if (filterDate.type === 'current' && txTime < startOfCurrentMonth) return false;
            if (filterDate.type === 'previous' && (txTime < startOfPrevMonth || txTime > endOfPrevMonth)) return false;
            if (filterDate.type === 'custom') {
                if (filterDate.start && txTime < new Date(filterDate.start).getTime()) return false;
                if (filterDate.end && txTime > new Date(filterDate.end).setHours(23, 59, 59, 999)) return false;
            }
            return true;
        });
    }, [rawData, filterDate]);

    /**
     * Kalkulasi metrik refund untuk periode aktif.
     */
    const refundMetrics = useMemo(() => {
        let totalRefund = 0;
        let totalPindah = 0;
        let menungguTransfer = 0;
        let refundSelesai = 0;
        let belumMerespons = 0;
        const kelasSet = new Set();

        filteredData.forEach(d => {
            if (d.kode_kelas) kelasSet.add(d.kode_kelas);
            
            const s = String(d.status || '').toUpperCase();
            if (s.includes('PINDAH')) {
                totalPindah++;
            } else if (s.includes('REFUND') || s.includes('DIKIRIM') || s.includes('SELESAI')) {
                totalRefund++;
                if (s.includes('DIKIRIM') || s.includes('SELESAI')) {
                    refundSelesai++;
                } else {
                    menungguTransfer++;
                }
            } else {
                belumMerespons++;
            }
        });

        return { 
            totalPeserta: filteredData.length, 
            totalKelas: kelasSet.size, 
            totalRefund, 
            totalPindah, 
            menungguTransfer, 
            refundSelesai,
            belumMerespons
        };
    }, [filteredData]);

    /**
     * Data untuk grafik tren harian
     */
    const trendData = useMemo(() => {
        const aggregated = {};
        filteredData.forEach(item => {
            let dateStr;
            if (item.waktu_cancel?.toMillis) {
                dateStr = new Date(item.waktu_cancel.toMillis()).toISOString().split('T')[0];
            } else if (item.waktu_cancel) {
                dateStr = item.waktu_cancel.substring(0, 10); // Ambil YYYY-MM-DD
            } else {
                return;
            }

            if (!aggregated[dateStr]) aggregated[dateStr] = { date: dateStr, nominal: 0, count: 0 };
            aggregated[dateStr].nominal += (Number(item.harga_refund) || 0);
            aggregated[dateStr].count += 1;
        });

        return Object.values(aggregated).sort((a, b) => a.date.localeCompare(b.date));
    }, [filteredData]);

    return { rawData, filteredData, trendData, refundMetrics, loading, error, refetch: fetchData };
}
