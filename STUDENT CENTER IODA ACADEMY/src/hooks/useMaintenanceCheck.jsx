import { useState, useEffect } from 'react';
import { db } from '../lib/firebase';
import { doc, onSnapshot } from 'firebase/firestore';

/**
 * Hook to check maintenance mode status in realtime
 * @returns {{ isMaintenanceMode: boolean, maintenanceMessage: string, loading: boolean }}
 */
export function useMaintenanceCheck() {
    const [isMaintenanceMode, setIsMaintenanceMode] = useState(false);
    const [maintenanceMessage, setMaintenanceMessage] = useState('');
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const maintenanceDoc = doc(db, 'system_config', 'maintenance');

        const unsubscribe = onSnapshot(maintenanceDoc, (docSnap) => {
            if (docSnap.exists()) {
                const data = docSnap.data();
                setIsMaintenanceMode(data.enabled || false);
                setMaintenanceMessage(data.message || 'Sistem sedang dalam maintenance. Silakan coba beberapa saat lagi.');
            } else {
                setIsMaintenanceMode(false);
                setMaintenanceMessage('');
            }
            setLoading(false);
        }, (error) => {
            console.error('Error checking maintenance status:', error);
            setLoading(false);
        });

        return () => unsubscribe();
    }, []);

    return { isMaintenanceMode, maintenanceMessage, loading };
}
