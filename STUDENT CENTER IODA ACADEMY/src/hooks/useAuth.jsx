import { useState, useEffect, createContext, useContext } from 'react';
import { db, auth } from '../lib/firebase';
import { signInAnonymously } from 'firebase/auth';
import { doc, getDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { smartParseDate } from '../utils/helpers';

const AuthContext = createContext(null);

/**
 * Cek ketersediaan data Assessment dan Project berdasarkan Kode Basis
 * @param {string} kodeBasis - Kode Basis user (misal: "BLG", "WEB-DEV")
 * @returns {Promise<{hasAssessment: boolean, hasProject: boolean}>}
 */
const checkDataAvailability = async (kodeBasis) => {
    if (!kodeBasis) {
        return { hasAssessment: false, hasProject: false, hasMaterial: false };
    }

    const cleanBasis = kodeBasis.replace(/\s+/g, '_');

    try {
        // 1. Cek Curriculum (Assessment) & Material (RM/PPT/VL) via Doc ID
        const [assessmentSnap, materialSnap, materialVLSnap] = await Promise.all([
            getDoc(doc(db, 'assessment', cleanBasis)),
            getDoc(doc(db, 'materials_v2', cleanBasis)),
            getDoc(doc(db, 'materials_vl', cleanBasis))
        ]);

        // 2. Cek Project via Doc ID (V2 Structure: One Basis One Document)
        const projectRef = doc(db, 'projects_v2', cleanBasis);
        const projectSnap = await getDoc(projectRef);

        return {
            hasAssessment: assessmentSnap.exists(),
            hasMaterial: materialSnap.exists() || materialVLSnap.exists(),
            hasProject: projectSnap.exists()
        };
    } catch (error) {
        console.error("Error checking data availability:", error);
        return { hasAssessment: true, hasProject: true, hasMaterial: true };
    }
};

/**
 * Cek apakah program user (berdasarkan collection) diaktifkan untuk fitur sertifikat.
 * Reads from system_config/certificate_settings
 */
const checkCertificateAccess = async (userCollection) => {
    if (!userCollection) return false;
    try {
        const settingsSnap = await getDoc(doc(db, 'system_config', 'certificate_settings'));
        if (!settingsSnap.exists()) return false;
        const settings = settingsSnap.data();
        // userCollection = 'users_bootcamp' | 'users_wpb' | 'users_vl' | 'users' etc.
        return settings[userCollection] === true;
    } catch (error) {
        console.error('Error checking certificate access:', error);
        return false;
    }
};

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const initAuth = async () => {
            // Pastikan browser punya "kartu tamu anonim" sebelum akses Firestore
            if (!auth.currentUser) {
                await signInAnonymously(auth);
            }

            const storedUser = localStorage.getItem('student_center_user');
            if (storedUser) {
                const parsedUser = JSON.parse(storedUser);
                setUser(parsedUser);

                try {
                    const targetCollection = parsedUser._collection || 'users_bootcamp';
                    const docRef = doc(db, targetCollection, parsedUser.id);
                    const docSnap = await getDoc(docRef);
                    if (docSnap.exists()) {
                        const freshData = normalizeUser(docSnap);

                        // Cek ketersediaan data
                        const [dataAccess, certAccess] = await Promise.all([
                            checkDataAvailability(freshData.basis),
                            checkCertificateAccess(freshData._collection),
                        ]);
                        freshData.hasAssessmentAccess = dataAccess.hasAssessment;
                        freshData.hasProjectAccess = dataAccess.hasProject;
                        freshData.hasMaterialAccess = dataAccess.hasMaterial;
                        freshData.hasCertificateAccess = certAccess;

                        if (JSON.stringify(freshData) !== JSON.stringify(parsedUser)) {
                            console.log("User data updated from DB");
                            setUser(freshData);
                            localStorage.setItem('student_center_user', JSON.stringify(freshData));
                        }
                    } else {
                        console.warn("User doc not found in " + targetCollection + ". Logging out.");
                        logout();
                    }
                } catch (err) {
                    console.error("Failed to sync user data:", err);
                }
            }
            setLoading(false);
        };

        initAuth();
    }, []);

    const checkInCollection = async (collectionName, redeemCode) => {
        try {
            const q = query(collection(db, collectionName), where("Kode_Redeem", "==", redeemCode));
            const snapshot = await getDocs(q);
            if (!snapshot.empty) return snapshot.docs[0];

            const qLower = query(collection(db, collectionName), where("redeemCode", "==", redeemCode));
            const snapLower = await getDocs(qLower);
            return !snapLower.empty ? snapLower.docs[0] : null;
        } catch (err) {
            console.warn(`Query ditolak atau gagal di koleksi ${collectionName}:`, err.message);
            return null;
        }
    };

    const login = async (redeemCode) => {
        setLoading(true);
        try {
            const collectionsToCheck = [
                'users_staff',
                'users_bootcamp',
                'users_wpb',
                'users_vl'
            ];

            const results = await Promise.all(
                collectionsToCheck.map(col => checkInCollection(col, redeemCode))
            );

            let userDoc = results.find(doc => doc !== null);

            if (!userDoc) {
                throw new Error("Kode Redeem tidak valid!");
            }

            const normalizedUser = normalizeUser(userDoc);

            // Cek Data Access + Certificate Access
            const [dataAccess, certAccess] = await Promise.all([
                checkDataAvailability(normalizedUser.basis),
                checkCertificateAccess(normalizedUser._collection),
            ]);
            normalizedUser.hasAssessmentAccess = dataAccess.hasAssessment;
            normalizedUser.hasProjectAccess = dataAccess.hasProject;
            normalizedUser.hasMaterialAccess = dataAccess.hasMaterial;
            normalizedUser.hasCertificateAccess = certAccess;

            console.log("Login - Data Access:", {
                basis: normalizedUser.basis,
                ...dataAccess
            });

            setUser(normalizedUser);
            localStorage.setItem('student_center_user', JSON.stringify(normalizedUser));
            return normalizedUser;
        } catch (error) {
            console.error("Login error:", error);
            throw error;
        } finally {
            setLoading(false);
        }
    };

    const logout = () => {
        setUser(null);
        localStorage.removeItem('student_center_user');
        // Logic Dinamis: Gabungkan BASE_URL dengan '/login'
        // import.meta.env.BASE_URL biasanya '/' atau '/subfolder/'
        const baseUrl = import.meta.env.BASE_URL;
        // Hapus trailing slash jika ada biar gak dobel (misal /sub/ + /login jadi /sub//login)
        const cleanBase = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
        window.location.href = `${cleanBase}/login`;
    };

    return (
        <AuthContext.Provider value={{ user, login, logout, loading }}>
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (!context) {
        // Return dummy object to prevent crash if used outside provider
        // This is safe because 'user' will be null, which is handled by most components
        return { user: null, loading: true, login: () => { }, logout: () => { } };
    }
    return context;
};

/**
 * Normalisasi Data User dari Firestore (Indonesian Keys) ke App Format (CamelCase)
 * Agar frontend tidak perlu refactor besar-besaran.
 */
const normalizeUser = (docSnapshot) => {
    const data = docSnapshot.data();
    return {
        id: docSnapshot.id,
        // INTERNAL META: Simpan nama collection asal agar initAuth tau harus refresh ke mana
        _collection: docSnapshot.ref.parent.id,

        // Standard Props used by App
        redeemCode: data.Kode_Redeem || data.redeemCode || '',
        name: data.Nama_Peserta || data.Nama_Mentor || data.name || 'User',
        role: (data.Role || data.role || 'participant').toLowerCase(),

        // Class Info
        classCode: data.Kode_Kelas || data.classCode || '',
        className: data.Nama_Kelas || data.className || '',
        Nama_Kelas_Sertif: data.Nama_Kelas_Sertif || data.Nama_Kelas || '', // Add this!
        basis: data.Kode_Basis || data.basis || '',

        // Mentors
        classList: data.Daftar_Kelas || data.classList || [], // Array

        // Dates
        registrationDate: data.Tanggal_Daftar || data.registrationDate || null,
        lastSessionDate: data.Tanggal_Sesi_Terakhir || data.lastSessionDate || null,
        registeredAfterApril2026: (() => {
            // Cek semua field yang mungkin menyimpan tanggal pendaftaran.
            // data.CreatedAt dipakai saat user ditambah manual via Admin Panel (Tambah User).
            // data.Imported_At dipakai saat user diimport via Excel.
            // data.Tanggal_Daftar dipakai saat user daftar via GAS/otomatis.
            const dateStr = data.Tanggal_Daftar || data.registrationDate || data.Imported_At || data.CreatedAt;
            if (dateStr) {
                const parsed = smartParseDate(dateStr);
                if (parsed) {
                    // Target: 1 April 2026 00:00:00 WIB = 2026-03-31T17:00:00.000Z
                    return parsed.getTime() >= new Date('2026-03-31T17:00:00.000Z').getTime();
                }
            }
            // Fallback: Pipeline otomatisasi pembayaran (GAS) diluncurkan pada 1 April 2026.
            // Maka semua murid beridentitas Created_By_Admin = "System GAS" otomatis lolos sebagai murid April.
            if (data.Created_By_Admin === 'System GAS') {
                return true;
            }
            return false;
        })(),

        // Quota / Progess
        Project: data.Project || data.project || 0, // Keep case for existing logic if any

        // Phase 3: Feedback Fallbacks
        feedback1_shown: data.feedback1_shown || false,
        feedback1_submitted: data.feedback1_submitted || false,
        feedback2_submitted: data.feedback2_submitted || false,

        // Keep original raw data just in case
        ...data
    };
};
