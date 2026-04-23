import { db } from '../lib/firebase';
import { 
    collection, 
    getDocs, 
    doc, 
    getDoc, 
    setDoc, 
    deleteDoc, 
    serverTimestamp 
} from 'firebase/firestore';

const COLLECTIONS = {
    ASSESSMENT: 'assessment'
};

export const assessmentCollectionService = {
    /**
     * Fetch dokumen induk assessment (metadata & roadmap)
     * Path: assessment/{kodeBasis}
     */
    getAssessment: async (kodeBasis) => {
        try {
            const docRef = doc(db, COLLECTIONS.ASSESSMENT, kodeBasis);
            const snap = await getDoc(docRef);
            return snap.exists() ? snap.data() : null;
        } catch (error) {
            console.error('assessmentCollectionService.getAssessment error:', error);
            return null;
        }
    },

    /**
     * Update atau buat dokumen induk dengan roadmap baru
     * Path: assessment/{kodeBasis}
     */
    saveRoadmap: async (kodeBasis, roadmapArray, programType = 'OTHERS') => {
        try {
            // Calculate maxKompetensi
            let maxKom = 0;
            (roadmapArray || []).forEach(item => {
                const idKom = item.id_kompetensi || '';
                if (idKom.toLowerCase().includes('kompetensi')) {
                    const match = idKom.match(/\d+/);
                    if (match) {
                        const num = parseInt(match[0]);
                        if (num > maxKom) maxKom = num;
                    }
                }
            });

            const docRef = doc(db, COLLECTIONS.ASSESSMENT, kodeBasis);
            await setDoc(docRef, {
                kodeBasis,
                programType,
                roadmap: roadmapArray,
                jumlah_kompetensi: maxKom,
                updatedAt: serverTimestamp()
            }, { merge: true });
            return { success: true };
        } catch (error) {
            console.error('assessmentCollectionService.saveRoadmap error:', error);
            return { success: false, error: error.message };
        }
    },

    /**
     * Fetch satu kuis dari sub-collection
     * Path: assessment/{kodeBasis}/quizzes/{quizId}
     */
    getQuiz: async (kodeBasis, quizId) => {
        try {
            const docRef = doc(db, COLLECTIONS.ASSESSMENT, kodeBasis, 'quizzes', quizId);
            const snap = await getDoc(docRef);
            return snap.exists() ? { id: snap.id, ...snap.data() } : null;
        } catch (error) {
            console.error('assessmentCollectionService.getQuiz error:', error);
            return null;
        }
    },

    /**
     * Ambil semua kuis untuk sebuah kode basis
     * Path: assessment/{kodeBasis}/quizzes
     */
    listQuizzes: async (kodeBasis) => {
        try {
            const quizzesRef = collection(db, COLLECTIONS.ASSESSMENT, kodeBasis, 'quizzes');
            const snap = await getDocs(quizzesRef);
            return snap.docs.map(d => ({ id: d.id, ...d.data() }));
        } catch (error) {
            console.error('assessmentCollectionService.listQuizzes error:', error);
            return [];
        }
    },

    /**
     * Simpan (Create/Update) soal kuis ke sub-collection
     * Path: assessment/{kodeBasis}/quizzes/{quizId}
     */
    saveQuiz: async (kodeBasis, quizId, quizData) => {
        try {
            const docRef = doc(db, COLLECTIONS.ASSESSMENT, kodeBasis, 'quizzes', quizId);
            await setDoc(docRef, {
                ...quizData,
                quizId,
                last_updated: serverTimestamp()
            }, { merge: true });
            return { success: true };
        } catch (error) {
            console.error('assessmentCollectionService.saveQuiz error:', error);
            return { success: false, error: error.message };
        }
    },

    /**
     * Hapus satu kuis dari sub-collection
     * Path: assessment/{kodeBasis}/quizzes/{quizId}
     */
    deleteQuiz: async (kodeBasis, quizId) => {
        try {
            const docRef = doc(db, COLLECTIONS.ASSESSMENT, kodeBasis, 'quizzes', quizId);
            await deleteDoc(docRef);
            return { success: true };
        } catch (error) {
            console.error('assessmentCollectionService.deleteQuiz error:', error);
            return { success: false, error: error.message };
        }
    }
};
