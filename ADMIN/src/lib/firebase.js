import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getAuth } from "firebase/auth";

// Konfigurasi Firebase Anda
const firebaseConfig = {
    apiKey: "AIzaSyA58pgACAIDK2sQbjb7Xo7k0bjHRnX3hx8",
    authDomain: "student-center-ioda.firebaseapp.com",
    projectId: "student-center-ioda",
    storageBucket: "student-center-ioda.firebasestorage.app",
    messagingSenderId: "294379786645",
    appId: "1:294379786645:web:693cfd102f89ebb286669c",
    measurementId: "G-JHRXZ8LVLP"
};

// Konfigurasi Firebase Sales (Laporan Tambahan)
const salesFirebaseConfig = {
    apiKey: "AIzaSyD_LQC6HyVsxlDX1Yo5ZCsHcxYXWS7dkT8",
    authDomain: "data-sales-ioda-academy.firebaseapp.com",
    projectId: "data-sales-ioda-academy",
    storageBucket: "data-sales-ioda-academy.firebasestorage.app",
    messagingSenderId: "1017649100428",
    appId: "1:1017649100428:web:efcfac1ed5cab430d6ada9",
    measurementId: "G-F5P39HCNKJ"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const salesApp = initializeApp(salesFirebaseConfig, "salesApp");

// PENTING: Kita harus inisialisasi Firestore Database
export const db = getFirestore(app);
export const salesDb = getFirestore(salesApp);
export const auth = getAuth(app);
