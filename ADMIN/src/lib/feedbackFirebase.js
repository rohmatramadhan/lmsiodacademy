import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getFunctions } from "firebase/functions";

// ============================================================
// FIREBASE PROJECT BARU: data-feedback-kelas
// Khusus untuk menyimpan semua data feedback siswa:
//   - feedback_materi  → jawaban feedback materi
//   - feedback_cm      → jawaban feedback class manager
//   - feedback_mentor  → jawaban feedback master trainer
//   - feedback_status  → status sudah/belum isi feedback (per siswa)
//   - staff_directory  → daftar nama CM & MT per kelas
//   - system_config    → pertanyaan feedback (dipindah dari student-center-ioda)
// ============================================================
const feedbackFirebaseConfig = {
    apiKey: "AIzaSyDR88QyLcWGADSZHDcCNsX95PR2lgYx41o",
    authDomain: "data-feedback-kelas.firebaseapp.com",
    projectId: "data-feedback-kelas",
    storageBucket: "data-feedback-kelas.firebasestorage.app",
    messagingSenderId: "310563250029",
    appId: "1:310563250029:web:ad2cdb634f54bc55a3c464",
    measurementId: "G-EVYVGG77GM"
};

// Initialize Firebase project feedback (nama unik "feedbackApp" agar tidak bentrok)
const feedbackApp = initializeApp(feedbackFirebaseConfig, "feedbackApp");

// Export Firestore instance khusus feedback
export const feedbackDb = getFirestore(feedbackApp);
export const feedbackFunctions = getFunctions(feedbackApp, "asia-southeast2");
