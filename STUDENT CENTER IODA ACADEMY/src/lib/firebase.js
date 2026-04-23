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

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// PENTING: Kita harus inisialisasi Firestore Database
export const db = getFirestore(app);
export const auth = getAuth(app);