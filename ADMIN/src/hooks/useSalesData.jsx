import { useState, useEffect, useMemo } from 'react';
import { collection, getDocs, query, orderBy, limit } from 'firebase/firestore';
import { salesDb } from '../lib/firebase';

export function useSalesData(filterDate, filterProduct, filterClass) {
    const [salesData, setSalesData] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const fetchSalesData = async () => {
        setLoading(true);
        setError(null);
        try {
            const q = query(collection(salesDb, "sales_transactions"), orderBy("Timestamp", "desc"), limit(5000));
            const snap = await getDocs(q);
            const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            setSalesData(data);
        } catch (err) {
            console.error("Error fetching sales data:", err);
            setError("Gagal mengambil data penjualan.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchSalesData();
    }, []);

    const filteredData = useMemo(() => {
        if (!salesData.length) return [];

        const now = new Date();
        const startOfCurrentMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
        const startOfPrevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
        const endOfPrevMonth = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999).getTime();

        return salesData.filter(item => {
             // Remove non-success
             if (String(item.Status_Transaksi || '').toUpperCase() !== 'SUCCESS') return false;

             // Date Filter
             const txTime = new Date(item.Timestamp).getTime();
             if (filterDate.type === 'current' && txTime < startOfCurrentMonth) return false;
             if (filterDate.type === 'previous' && (txTime < startOfPrevMonth || txTime > endOfPrevMonth)) return false;
             if (filterDate.type === 'custom') {
                 if (filterDate.start && txTime < new Date(filterDate.start).getTime()) return false;
                 if (filterDate.end && txTime > new Date(filterDate.end).setHours(23, 59, 59, 999)) return false;
             }
 
             // Product Type Filter
             if (filterProduct !== 'all' && String(item.Jenis_Produk || '').toUpperCase() !== filterProduct.toUpperCase()) return false;
 
             // Class Code Filter
             if (filterClass) {
                 const kode = String(item.Kode_Kelas || '').toLowerCase();
                 const search = filterClass.toLowerCase();
                 if (!kode.includes(search)) return false;
             }
 
             return true;
        });
    }, [salesData, filterDate, filterProduct, filterClass]);

    const availableClasses = useMemo(() => {
        const classes = new Set();
        salesData.forEach(item => {
            if (item.Kode_Kelas && String(item.Status_Transaksi || '').toUpperCase() === 'SUCCESS') {
                classes.add(item.Kode_Kelas);
            }
        });
        return Array.from(classes).sort();
    }, [salesData]);

    return { salesData, filteredData, availableClasses, loading, error, refetch: fetchSalesData };
}
