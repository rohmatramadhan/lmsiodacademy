import { useState, useEffect } from 'react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { feedbackDb } from '../lib/feedbackFirebase';

export function useFeedback(user) {
    const [status, setStatus] = useState({
        loading: true,
        feedback1Done: false,
        feedback2Done: false,
    });

    // Helper untuk generate ID Status
    // Format: KODEKELAS_NAMAPESERTA (dibersihkan spasi & lowercase agar unik & aman)
    const getStatusId = () => {
        if (!user) return null;
        const kode = user.classCode || user.Kode_Kelas;
        const namaRaw = user.name || user.Nama_Peserta || user.nama || user.email;
        if (!kode || !namaRaw) return null;
        
        const nama = namaRaw.replace(/\s+/g, '_').toUpperCase();
        return `${kode}_${nama}`;
    };

    useEffect(() => {
        const fetchStatus = async () => {
            const docId = getStatusId();
            if (!docId) {
                setStatus(s => ({ ...s, loading: false }));
                return;
            }

            try {
                const docRef = doc(feedbackDb, 'feedback_status', docId);
                const snap = await getDoc(docRef);
                
                if (snap.exists()) {
                    const data = snap.data();
                    setStatus({
                        loading: false,
                        feedback1Done: !!data.hasCompletedFeedback1,
                        feedback2Done: !!data.hasCompletedFeedback2,
                    });
                } else {
                    setStatus({
                        loading: false,
                        feedback1Done: false,
                        feedback2Done: false,
                    });
                }
            } catch (error) {
                console.error("Gagal mengambil status feedback:", error);
                setStatus(s => ({ ...s, loading: false }));
            }
        };

        fetchStatus();
    }, [user]);

    const markAsDone = async (type) => {
        const docId = getStatusId();
        if (!docId) return;

        try {
            const docRef = doc(feedbackDb, 'feedback_status', docId);
            const key = type === 'feedback_1' ? 'hasCompletedFeedback1' : 'hasCompletedFeedback2';
            
            await setDoc(docRef, { [key]: true }, { merge: true });
            
            setStatus(s => ({
                ...s,
                feedback1Done: type === 'feedback_1' ? true : s.feedback1Done,
                feedback2Done: type === 'feedback_2' ? true : s.feedback2Done,
            }));
        } catch (error) {
            console.error(`Gagal mengupdate status ${type}:`, error);
        }
    };

    return {
        ...status,
        markAsDone
    };
}
