import { useState, useEffect, createContext, useContext } from 'react';
import { db, auth } from '../lib/firebase';
import { signInAnonymously } from 'firebase/auth';
import { doc, getDoc, collection, query, where, getDocs } from 'firebase/firestore';

export const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const initAuth = async () => {
            // Pastikan browser punya "kartu tamu anonim" sebelum akses Firestore
            if (!auth.currentUser) {
                await signInAnonymously(auth);
            }

            // Cek apakah ada data user tersimpan di localStorage
            const storedUser = localStorage.getItem('student_center_admin_user');
            if (storedUser) {
                const parsedUser = JSON.parse(storedUser);
                setUser(parsedUser); // Set awal biar cepat muncul

                // RE-FETCH / SYNC dengan Database terbaru
                try {
                    const targetCollection = parsedUser._collection || 'users';
                    const docRef = doc(db, targetCollection, parsedUser.id);
                    const docSnap = await getDoc(docRef);
                    if (docSnap.exists()) {
                        const freshData = normalizeUser(docSnap);

                        // Security Check: Pastikan masih Admin atau Class Manager
                        if (freshData.role !== 'admin' && freshData.role !== 'class_manager') {
                            logout();
                            return;
                        }

                        if (JSON.stringify(freshData) !== JSON.stringify(parsedUser)) {
                            console.log("User data updated from DB");
                            setUser(freshData);
                            localStorage.setItem('student_center_admin_user', JSON.stringify(freshData));
                        }
                    } else {
                        // User dihapus atau pindah collection?
                        console.warn("Admin user not found in " + targetCollection);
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
            // ADMIN LOGIN STRATEGY:
            // 1. Check 'users_staff' (New Home for Admins)
            // 2. Check 'users' (Legacy Home)
            // 3. Check others just in case an admin was wrongly synced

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
                throw new Error("Kode Akses tidak valid!");
            }

            const normalizedUser = normalizeUser(userDoc);

            // ADMIN / STAFF CHECK
            if (normalizedUser.role !== 'admin' && normalizedUser.role !== 'class_manager') {
                throw new Error("Akses Ditolak. Akun ini tidak memiliki izin akses Admin Panel.");
            }

            // Simpan ke state dan localStorage
            setUser(normalizedUser);
            localStorage.setItem('student_center_admin_user', JSON.stringify(normalizedUser));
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
        localStorage.removeItem('student_center_admin_user');
        window.location.href = './'; // Redirect to root (login)
    };

    return (
        <AuthContext.Provider value={{ user, login, logout, loading }}>
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => useContext(AuthContext);

/**
 * Normalisasi Data User
 */
const normalizeUser = (docSnapshot) => {
    const data = docSnapshot.data();
    return {
        id: docSnapshot.id,
        _collection: docSnapshot.ref.parent.id, // Store origin collection
        redeemCode: data.Kode_Redeem || data.redeemCode || '',
        name: data.Nama_Peserta || data.Nama_Mentor || data.name || 'User',
        role: (data.Role || data.role || 'participant').toLowerCase().replace(' ', '_'),
        // Keep original raw data
        ...data
    };
};
