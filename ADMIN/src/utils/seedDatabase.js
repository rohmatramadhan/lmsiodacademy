import { db } from '../lib/firebase';
import { collection, doc, setDoc, writeBatch } from 'firebase/firestore';

/**
 * SCRIPT SEEDING DATABASE
 * Gunakan script ini untuk mengisi data awal ke Firestore sesuai struktur Google Sheets user.
 * 
 * Cara Pakai:
 * 1. Import fungsi ini di mana saja (misal di Console atau tombol sementara di Dashboard)
 * 2. Jalankan `runSeed()`
 */

import { showAlert } from './swal';

// DATA 1: CURRICULUM (Gabungan Bootcamp & WPB)
const SEED_CURRICULUM = [
    // --- BOOTCAMP (Format: ID, Kode_Basis, ID_Kompetensi, Topik, Tipe, KKM, Urutan) ---
    { ID: "BC_PRE", Kode_Basis: "WEB-DEV", ID_Kompetensi: "PRE", Topik: "Pre-Assessment Web Dev", Tipe: "Pretest", KKM: 0, Urutan: 1 },
    { ID: "BC_K1_K", Kode_Basis: "WEB-DEV", ID_Kompetensi: "1", Topik: "HTML Basic - Knowledge", Tipe: "Knowledge", KKM: 70, Urutan: 2 },
    { ID: "BC_K1_S", Kode_Basis: "WEB-DEV", ID_Kompetensi: "1", Topik: "HTML Basic - Skill", Tipe: "Skill", KKM: 75, Urutan: 3 },
    { ID: "BC_POST", Kode_Basis: "WEB-DEV", ID_Kompetensi: "POST", Topik: "Final Assessment Web Dev", Tipe: "Posttest", KKM: 70, Urutan: 99 },

    // --- WPB (Format: ID, Kode_Basis, ID_Kompetensi, Topik, Tipe, KKM, Urutan) ---
    { ID: "WPB_PRE", Kode_Basis: "DIGITAL-MARKETING", ID_Kompetensi: "PRE", Topik: "Pre-Assessment WPB", Tipe: "Pretest", KKM: 0, Urutan: 1 },
    { ID: "WPB_Q1", Kode_Basis: "DIGITAL-MARKETING", ID_Kompetensi: "1", Topik: "Kuis 1: Dasaran Marketing", Tipe: "Kuis", KKM: 60, Urutan: 2 },
    { ID: "WPB_Q2", Kode_Basis: "DIGITAL-MARKETING", ID_Kompetensi: "2", Topik: "Kuis 2: Content Strategy", Tipe: "Kuis", KKM: 60, Urutan: 3 },
    { ID: "WPB_POST", Kode_Basis: "DIGITAL-MARKETING", ID_Kompetensi: "POST", Topik: "Final Assessment WPB", Tipe: "Posttest", KKM: 60, Urutan: 99 },
];

// DATA 2: QUESTIONS
const SEED_QUESTIONS = [
    // BOOTCAMP Q
    {
        ID_Soal: "Q_BC_1", Kode_Basis: "WEB-DEV", ID_Kompetensi: "PRE", Tipe_Soal: "Pretest",
        Pertanyaan: "Apa kepanjangan HTML?",
        Opsi_A: "HyperText Markup Language", Opsi_B: "HighText Machine Language", Opsi_C: "HyperLoop", Opsi_D: "None",
        Kunci: "A", Bobot: 50, Feedback_Benar: "Betul! HTML adalah HyperText Markup Language.", Feedback_Salah: "Salah, yg benar HyperText Markup Language."
    },
    {
        ID_Soal: "Q_BC_2", Kode_Basis: "WEB-DEV", ID_Kompetensi: "1", Tipe_Soal: "Knowledge",
        Pertanyaan: "Tag untuk paragraf?",
        Opsi_A: "<p>", Opsi_B: "<br>", Opsi_C: "<div>", Opsi_D: "<span>",
        Kunci: "A", Bobot: 100, Feedback_Benar: "Mantap!", Feedback_Salah: "Kurang tepat, <p> untuk paragraf."
    },

    // WPB Q
    {
        ID_Soal: "Q_WPB_1", Kode_Basis: "DIGITAL-MARKETING", ID_Kompetensi: "1", Tipe_Soal: "Kuis",
        Pertanyaan: "Tujuan utama SEO?",
        Opsi_A: "Ranking di Google", Opsi_B: "Bikin Video", Opsi_C: "Desain Grafis", Opsi_D: "Coding",
        Kunci: "A", Bobot: 100, Feedback_Benar: "Tepat, SEO untuk Search Engine.", Feedback_Salah: "Belum tepat."
    }
];

// DATA 3: REKAP (Initial Dummy Data untuk Tes)
const SEED_REKAP = [
    // Format Long Firestore yang dinormalisasi (rekomendasi NoSQL untuk App performance)
    // Bootcamp User (USER123)
    { Kode_Redeem: "USER123", ID_Kompetensi: "PRE", Tipe_Soal: "Pretest", Score: 80 },

    // WPB User (WPB001)
    { Kode_Redeem: "WPB001", ID_Kompetensi: "PRE", Tipe_Soal: "Pretest", Score: 60 },
];

// DATA 4: PROJECTS (Testing Grouping vs Flat)
const SEED_PROJECTS = [
    // SCENARIO 1: GROUPED (Web Dev Basis)
    {
        id: "PROJ_WEB_1",
        basis: "WEB-DEV",
        kompetensi: "Frontend Basic",
        judul: "Membuat Landing Page Sederhana",
        deskripsi: "Buatlah landing page profil diri menggunakan HTML5 dan CSS3. Pastikan responsif.",
        level: "Mudah",
        tools: "HTML, CSS, VSCode",
        urutan: 1,
        link_project: "https://example.com/instruct-1"
    },
    {
        id: "PROJ_WEB_2",
        basis: "WEB-DEV",
        kompetensi: "Frontend Basic",
        judul: "Kloning Tampilan Login Instagram",
        deskripsi: "Tiru tampilan login Instagram semirip mungkin. Perhatikan detail padding dan color.",
        level: "Sedang",
        tools: "HTML, CSS, Flexbox",
        urutan: 2,
        link_project: "https://example.com/instruct-2"
    },
    {
        id: "PROJ_WEB_3",
        basis: "WEB-DEV",
        kompetensi: "JavaScript Logic",
        judul: "Aplikasi To-Do List",
        deskripsi: "Buat aplikasi pencatat tugas dengan fitur Add, Delete, dan Mark as Done.",
        level: "Sulit",
        tools: "JavaScript, DOM Manipulation",
        urutan: 1,
        link_project: "https://example.com/instruct-3"
    },

    // SCENARIO 2: FLAT LIST (Digital Marketing Basis - No Competency)
    {
        id: "PROJ_DM_1",
        basis: "DIGITAL-MARKETING",
        kompetensi: "", // Empty -> Flat List
        judul: "Analisa Kompetitor di Instagram",
        deskripsi: "Cari 3 akun kompetitor dan bedah strategi konten mereka.",
        level: "Mudah",
        tools: "Instagram, Spreadsheet",
        urutan: 1,
        link_project: "https://example.com/instruct-dm-1"
    },
    {
        id: "PROJ_DM_2",
        basis: "DIGITAL-MARKETING",
        kompetensi: null, // Null -> Flat List
        judul: "Membuat Content Calendar 1 Bulan",
        deskripsi: "Rancang jadwal postingan untuk bulan depan beserta captionnya.",
        level: "Sedang",
        tools: "Google Sheets, Calendar",
        urutan: 2,
        link_project: "https://example.com/instruct-dm-2"
    }
];


export const runSeed = async () => {
    console.log("Starting Seed...");
    const batch = writeBatch(db);

    // 1. Seed Curriculum
    SEED_CURRICULUM.forEach(item => {
        // Gunakan ID manual jika ada, atau auto-ID
        const ref = doc(db, 'curriculum', item.ID);
        batch.set(ref, item);
    });

    // 2. Seed Questions
    SEED_QUESTIONS.forEach(item => {
        // ID Soal sebagai Doc ID agar mudah
        const ref = doc(db, 'questions', item.ID_Soal);
        batch.set(ref, item);
    });

    // 3. Seed Rekap
    SEED_REKAP.forEach(item => {
        const id = `${item.Kode_Redeem}_${item.ID_Kompetensi}_${item.Tipe_Soal}`;
        const ref = doc(db, 'assessment_rekap', id);
        batch.set(ref, item);
    });

    // 4. Seed Projects
    SEED_PROJECTS.forEach(item => {
        const ref = doc(db, 'projects', item.id);
        batch.set(ref, item);
    });

    try {
        await batch.commit();
        console.log("Seeding Success! Database has been populated.");
        showAlert.success("Berhasil", "Seeding Berhasil! Database sudah terisi.");
    } catch (e) {
        console.error("Seeding Failed:", e);
        showAlert.error("Gagal", "Seeding Gagal: " + e.message);
    }
};
