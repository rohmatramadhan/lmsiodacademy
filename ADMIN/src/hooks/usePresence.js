import { useEffect } from 'react';
import { salesDb } from '../lib/firebase';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { useAuth } from './useAuth';

/**
 * Hook untuk mengelola kehadiran online (Presence) Admin.
 * Menggunakan salesDb agar tidak membebani kuota project utama.
 * Detak jantung (Heartbeat) dikirim setiap 3 menit.
 */
export const usePresence = () => {
    const { user } = useAuth();

    useEffect(() => {
        if (!user || !user.id) return;

        const presenceRef = doc(salesDb, 'system_presence', user.id);

        const updatePresence = async () => {
            // Hanya update jika tab sedang aktif untuk menghemat kuota Write
            if (document.visibilityState !== 'visible') return;

            try {
                await setDoc(presenceRef, {
                    uid: user.id,
                    name: user.name || 'Admin',
                    role: user.role || 'staff',
                    last_seen: serverTimestamp(),
                }, { merge: true });
            } catch (err) {
                console.error("Presence update failed:", err);
            }
        };

        // Update pertama kali saat mount
        updatePresence();

        // Set detak jantung (3 menit sekali)
        const interval = setInterval(updatePresence, 3 * 60 * 1000);

        // Bersihkan saat unmount
        return () => clearInterval(interval);
    }, [user]);

    // Tambahan: Update saat tab kembali fokus
    useEffect(() => {
        const handleVisibility = () => {
            if (document.visibilityState === 'visible') {
                // Beri jeda sedikit agar tidak bentrok dengan interval
                setTimeout(() => {
                    const presenceRef = doc(salesDb, 'system_presence', user?.id);
                    if (user?.id) {
                         setDoc(presenceRef, { last_seen: serverTimestamp() }, { merge: true });
                    }
                }, 1000);
            }
        };
        window.addEventListener('visibilitychange', handleVisibility);
        return () => window.removeEventListener('visibilitychange', handleVisibility);
    }, [user]);
};
