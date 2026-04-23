import { doc, getDoc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../../lib/firebase';

const generateId = () => `${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

export const recordingService = {
    // Ambil data rekaman berdasarkan kodeBasis
    getRecordings: async (kodeBasis) => {
        try {
            const docRef = doc(db, 'recordings', kodeBasis);
            const docSnap = await getDoc(docRef);
            
            if (docSnap.exists()) {
                return docSnap.data();
            }
            // Jika belum ada, kembalikan struktur default
            return { kodeBasis, sessions: [] };
        } catch (error) {
            console.error('Error fetching recordings:', error);
            throw error;
        }
    },

    // Tambah Sesi Baru
    addSession: async (kodeBasis, namaSession) => {
        try {
            const docRef = doc(db, 'recordings', kodeBasis);
            const docSnap = await getDoc(docRef);
            
            const newSession = {
                sessionId: `sess_${generateId()}`,
                namaSession: namaSession,
                urutan: 0, // akan diset sesuai panjang array saat ini
                recordings: []
            };

            if (!docSnap.exists()) {
                newSession.urutan = 1;
                await setDoc(docRef, {
                    kodeBasis,
                    sessions: [newSession],
                    updatedAt: serverTimestamp(),
                    createdAt: serverTimestamp()
                });
            } else {
                const data = docSnap.data();
                const sessions = data.sessions || [];
                newSession.urutan = sessions.length > 0 ? Math.max(...sessions.map(s => s.urutan || 0)) + 1 : 1;
                
                await updateDoc(docRef, {
                    sessions: [...sessions, newSession],
                    updatedAt: serverTimestamp()
                });
            }
            return newSession;
        } catch (error) {
            console.error('Error adding session:', error);
            throw error;
        }
    },

    // Ubah urutan seluruh sesi
    reorderSessions: async (kodeBasis, reorderedSessions) => {
        try {
            const docRef = doc(db, 'recordings', kodeBasis);
            // Re-assign urutan based on index
            const updated = reorderedSessions.map((s, index) => ({ ...s, urutan: index + 1 }));
            await updateDoc(docRef, {
                sessions: updated,
                updatedAt: serverTimestamp()
            });
            return updated;
        } catch (error) {
            console.error('Error reordering sessions:', error);
            throw error;
        }
    },

    // Edit Sesi (Ganti nama)
    updateSession: async (kodeBasis, sessionId, newName) => {
        try {
            const docRef = doc(db, 'recordings', kodeBasis);
            const docSnap = await getDoc(docRef);
            if (!docSnap.exists()) throw new Error("Document not found");

            const data = docSnap.data();
            const sessions = data.sessions || [];
            const updatedSessions = sessions.map(s => s.sessionId === sessionId ? { ...s, namaSession: newName } : s);

            await updateDoc(docRef, {
                sessions: updatedSessions,
                updatedAt: serverTimestamp()
            });
            return updatedSessions;
        } catch (error) {
            console.error('Error updating session:', error);
            throw error;
        }
    },

    // Hapus Sesi
    deleteSession: async (kodeBasis, sessionId) => {
        try {
            const docRef = doc(db, 'recordings', kodeBasis);
            const docSnap = await getDoc(docRef);
            if (!docSnap.exists()) throw new Error("Document not found");

            const data = docSnap.data();
            const sessions = data.sessions || [];
            const updatedSessions = sessions.filter(s => s.sessionId !== sessionId);

            await updateDoc(docRef, {
                sessions: updatedSessions,
                updatedAt: serverTimestamp()
            });
            return updatedSessions;
        } catch (error) {
            console.error('Error deleting session:', error);
            throw error;
        }
    },

    // Tambah Rekaman ke dalam Sesi
    addRecording: async (kodeBasis, sessionId, recordingData) => {
        try {
            const docRef = doc(db, 'recordings', kodeBasis);
            const docSnap = await getDoc(docRef);
            if (!docSnap.exists()) throw new Error("Document not found");

            const data = docSnap.data();
            const sessions = data.sessions || [];
            
            const newRecording = {
                id: `rec_${generateId()}`,
                ...recordingData,
                createdAt: new Date().toISOString()
            };

            const updatedSessions = sessions.map(s => {
                if (s.sessionId === sessionId) {
                    return { ...s, recordings: [...(s.recordings || []), newRecording] };
                }
                return s;
            });

            await updateDoc(docRef, {
                sessions: updatedSessions,
                updatedAt: serverTimestamp()
            });
            return newRecording;
        } catch (error) {
            console.error('Error adding recording:', error);
            throw error;
        }
    },

    // Update Rekaman
    updateRecording: async (kodeBasis, sessionId, recordingId, updatedData) => {
        try {
            const docRef = doc(db, 'recordings', kodeBasis);
            const docSnap = await getDoc(docRef);
            if (!docSnap.exists()) throw new Error("Document not found");

            const data = docSnap.data();
            const sessions = data.sessions || [];
            
            const updatedSessions = sessions.map(s => {
                if (s.sessionId === sessionId) {
                    return {
                        ...s,
                        recordings: (s.recordings || []).map(r => r.id === recordingId ? { ...r, ...updatedData } : r)
                    };
                }
                return s;
            });

            await updateDoc(docRef, {
                sessions: updatedSessions,
                updatedAt: serverTimestamp()
            });
            return updatedSessions;
        } catch (error) {
            console.error('Error updating recording:', error);
            throw error;
        }
    },

    // Hapus Rekaman
    deleteRecording: async (kodeBasis, sessionId, recordingId) => {
        try {
            const docRef = doc(db, 'recordings', kodeBasis);
            const docSnap = await getDoc(docRef);
            if (!docSnap.exists()) throw new Error("Document not found");

            const data = docSnap.data();
            const sessions = data.sessions || [];
            
            const updatedSessions = sessions.map(s => {
                if (s.sessionId === sessionId) {
                    return {
                        ...s,
                        recordings: (s.recordings || []).filter(r => r.id !== recordingId)
                    };
                }
                return s;
            });

            await updateDoc(docRef, {
                sessions: updatedSessions,
                updatedAt: serverTimestamp()
            });
            return updatedSessions;
        } catch (error) {
            console.error('Error deleting recording:', error);
            throw error;
        }
    }
};
