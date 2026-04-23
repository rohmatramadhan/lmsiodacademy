import { useState, useEffect, useCallback } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';

export function useDashboardStats() {
    const [stats, setStats] = useState({
        WPB: { popularClasses: [], popularMajors: [], batchFrequency: [] },
        BOOTCAMP: { popularClasses: [], popularMajors: [], batchFrequency: [] },
        VL: { popularClasses: [], popularMajors: [], batchFrequency: [] },
        // Fallback structures
        lastUpdated: null,
        totalStudents: 0,
        totalMentors: 0
    });
    const [loading, setLoading] = useState(true);

    const fetchStats = useCallback(async () => {
        setLoading(true);
        try {
            // [OPTIMIZED] Fetch from Counter Document (1 Read)
            const docRef = doc(db, "statistics", "dashboard");
            const docSnap = await getDoc(docRef);

            if (docSnap.exists()) {
                setStats(docSnap.data());
            } else {
                console.warn("Statistics document not found. Run Sync in Sheets first.");
            }
        } catch (err) {
            console.error("Error fetching dashboard stats:", err);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchStats();
    }, [fetchStats]);

    return { stats, loading, refetch: fetchStats };
}
