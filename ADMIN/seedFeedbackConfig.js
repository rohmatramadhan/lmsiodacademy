import { initializeApp } from "firebase/app";
import { getFirestore, doc, setDoc } from "firebase/firestore";

const firebaseConfig = {
    apiKey: "AIzaSyA58pgACAIDK2sQbjb7Xo7k0bjHRnX3hx8",
    authDomain: "student-center-ioda.firebaseapp.com",
    projectId: "student-center-ioda",
    storageBucket: "student-center-ioda.firebasestorage.app",
    messagingSenderId: "294379786645",
    appId: "1:294379786645:web:693cfd102f89ebb286669c",
    measurementId: "G-JHRXZ8LVLP"
};
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

const FEEDBACK_MENTOR = {
  section_id: "feedback_mentor",
  section_title: "Feedback Mentor",
  questions: [
    {
      id: "mentor_q1",
      type: "likert4",
      text: "Alur penjelasan mentor runut sehingga materi mudah saya ikuti dari awal sampai akhir sesi.",
      options: [
        { value: 1, label: "1️⃣ Sangat Tidak Setuju" },
        { value: 2, label: "2️⃣ Tidak Setuju" },
        { value: 3, label: "3️⃣ Setuju" },
        { value: 4, label: "4️⃣ Sangat Setuju" }
      ],
      conditional: {
        trigger_values: [1, 2],
        follow_up: { id: "mentor_q1_followup", type: "text", text: "Bagian mana yang menurut kamu bisa ditingkatkan lagi?", required: true }
      }
    },
    {
      id: "mentor_q2",
      type: "likert4",
      text: "Mentor menyampaikan materi dengan energi yang stabil, percaya diri, dan tidak monoton.",
      options: [
        { value: 1, label: "1️⃣ Sangat Tidak Setuju" }, { value: 2, label: "2️⃣ Tidak Setuju" },
        { value: 3, label: "3️⃣ Setuju" }, { value: 4, label: "4️⃣ Sangat Setuju" }
      ],
      conditional: { trigger_values: [1, 2], follow_up: { id: "mentor_q2_followup", type: "text", text: "Mohon berikan saran agar penyampaian lebih hidup:", required: true } }
    },
    {
      id: "mentor_q3",
      type: "likert4",
      text: "Mentor mendemonstrasikan praktik secara bertahap, lengkap dengan alasan teknis dan memberikan contoh/sampel versi yang benar sebagai acuan.",
      options: [
        { value: 1, label: "1️⃣ Sangat Tidak Setuju" }, { value: 2, label: "2️⃣ Tidak Setuju" },
        { value: 3, label: "3️⃣ Setuju" }, { value: 4, label: "4️⃣ Sangat Setuju" }
      ],
      conditional: { trigger_values: [1, 2], follow_up: { id: "mentor_q3_followup", type: "text", text: "Mohon bagikan saran perbaikannya:", required: true } }
    },
    {
      id: "mentor_q4",
      type: "likert4",
      text: "Kualitas suara, gambar, dan koneksi mentor stabil serta berpenampilan profesional/rapi.",
      options: [
        { value: 1, label: "1️⃣ Sangat Tidak Setuju" }, { value: 2, label: "2️⃣ Tidak Setuju" },
        { value: 3, label: "3️⃣ Setuju" }, { value: 4, label: "4️⃣ Sangat Setuju" }
      ],
      conditional: { trigger_values: [1, 2], follow_up: { id: "mentor_q4_followup", type: "text", text: "Kendala apa yang paling mengganggu?", required: true } }
    },
    { id: "mentor_open1", type: "text", text: "Apa yang paling kamu suka dari cara mentor mengajar?", required: false },
    { id: "mentor_open2", type: "text", text: "Apa saran kamu supaya sesi mentor berikutnya lebih oke?", required: false }
  ]
};

const FEEDBACK_MATERI = {
  section_id: "feedback_materi",
  section_title: "Feedback Materi",
  questions: [
    {
      id: "materi_rating", type: "star_rating", text: "Rating Kelas secara Keseluruhan",
      labels: { 1: "Sangat Buruk", 2: "Buruk", 3: "Cukup", 4: "Baik", 5: "Sangat Baik" },
      required: true
    },
    {
      id: "materi_kritik", type: "text", text: "Kritik dan Saran terhadap Materi",
      sub_text: "Apakah materi mudah dipahami? Apa yang perlu diperbaiki?", placeholder: "Tuliskan pendapat Anda disini...", required: false
    },
    {
      id: "materi_saran_judul", type: "text", text: "Saran Topik/Judul Baru (yang Anda inginkan)",
      placeholder: "Contoh: Digital Marketing Advance, AI for Business...", required: false
    }
  ]
};

const FEEDBACK_CM = {
  section_id: "feedback_cm",
  section_title: "Feedback Class Manager",
  questions: [
    {
      id: "cm_informasi", type: "multiple_choice", text: "1. Seberapa jelas informasi kelas (Link Zoom, Jadwal, Rekaman) yang disampaikan Class Manager di grup?",
      options: [
        { value: "A", score: 4, label: "Sangat Jelas dan Rapi (Info lengkap, di-pin/highlight)" },
        { value: "B", score: 3, label: "Cukup Jelas (Info tersampaikan sesuai kebutuhan)" },
        { value: "C", score: 2, label: "Kurang Terorganisir (Info sering tertumpuk/berantakan)" },
        { value: "D", score: 1, label: "Tidak Jelas / Jarang Update (Sering telat info)" }
      ],
      conditional: { trigger_values: ["C", "D"], follow_up: { id: "cm_informasi_detail", type: "text", text: "Wajib diisi: Mohon jelaskan informasi bagian mana yang salah/membingungkan?", required: true } },
      required: true
    },
    {
      id: "cm_live", type: "multiple_choice", text: "2. Bagaimana kelancaran sesi Live Class yang dipandu oleh Class Manager?",
      options: [
        { value: "A", score: 4, label: "Sangat Lancar dan Menyenangkan" },
        { value: "B", score: 3, label: "Lancar dan Standar" },
        { value: "C", score: 2, label: "Kurang Persiapan / Gugup" },
        { value: "D", score: 1, label: "Mengganggu (Lupa record/Suara bocor)" }
      ],
      conditional: { trigger_values: ["C", "D"], follow_up: { id: "cm_live_detail", type: "text", text: "Wajib diisi: Mohon jelaskan kendala apa yang terjadi?", required: true } },
      required: true
    },
    {
      id: "cm_responsivitas", type: "multiple_choice", text: "3. Jika Anda bertanya atau mengalami kendala teknis, seberapa sigap Class Manager membantu?",
      options: [
        { value: "A", score: 4, label: "Sangat Cekatan / Tidak Ada Kendala" },
        { value: "B", score: 3, label: "Cukup Membantu (Respons wajar)" },
        { value: "C", score: 2, label: "Lambat / Kurang Menenangkan" },
        { value: "D", score: 1, label: "Tidak Membantu / Acuh" }
      ],
      conditional: { trigger_values: ["C", "D"], follow_up: { id: "cm_responsivitas_detail", type: "text", text: "Wajib diisi: Mohon jelaskan kendala bantuan yang dialami?", required: true } },
      required: true
    }
  ]
};

async function seedData() {
  console.log("Memulai penanaman data Feedback ke Firestore...");
  try {
    await setDoc(doc(db, "system_config", "feedback_mentor"), FEEDBACK_MENTOR);
    console.log("✅ feedback_mentor berhasil disimpan.");
    
    await setDoc(doc(db, "system_config", "feedback_materi"), FEEDBACK_MATERI);
    console.log("✅ feedback_materi berhasil disimpan.");
    
    await setDoc(doc(db, "system_config", "feedback_cm"), FEEDBACK_CM);
    console.log("✅ feedback_cm berhasil disimpan.");
    
    console.log("🎉 Seeding selesai!");
    process.exit(0);
  } catch (error) {
    console.error("❌ Gagal menyimpan:", error);
    process.exit(1);
  }
}

seedData();
