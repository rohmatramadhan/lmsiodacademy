import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";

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
    messagingSenderId: "367202758117",
    appId: "1:367202758117:web:75d04dd17e14f8d55d2822"
};

const feedbackApp = initializeApp(feedbackFirebaseConfig, "feedbackApp");
export const feedbackDb = getFirestore(feedbackApp);
