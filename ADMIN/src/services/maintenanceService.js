import { db } from '../lib/firebase';
import { doc, getDoc, setDoc, onSnapshot, serverTimestamp } from 'firebase/firestore';

const MAINTENANCE_DOC = doc(db, 'system_config', 'maintenance');

/**
 * Get current maintenance status
 * @returns {Promise<{enabled: boolean, message: string, updatedBy: string, updatedAt: Date}>}
 */
export const getMaintenanceStatus = async () => {
    try {
        const docSnap = await getDoc(MAINTENANCE_DOC);
        if (docSnap.exists()) {
            const data = docSnap.data();
            return {
                enabled: data.enabled || false,
                message: data.message || 'Sistem sedang dalam maintenance. Silakan coba beberapa saat lagi.',
                updatedBy: data.updatedBy || '',
                updatedAt: data.updatedAt?.toDate() || null
            };
        }
        return {
            enabled: false,
            message: 'Sistem sedang dalam maintenance. Silakan coba beberapa saat lagi.',
            updatedBy: '',
            updatedAt: null
        };
    } catch (error) {
        console.error('Error getting maintenance status:', error);
        throw error;
    }
};

/**
 * Set maintenance status
 * @param {boolean} enabled - Whether maintenance mode is enabled
 * @param {string} message - Custom maintenance message
 * @param {string} adminEmail - Email of admin making the change
 */
export const setMaintenanceStatus = async (enabled, message, adminEmail) => {
    try {
        await setDoc(MAINTENANCE_DOC, {
            enabled,
            message: message || 'Sistem sedang dalam maintenance. Silakan coba beberapa saat lagi.',
            updatedBy: adminEmail,
            updatedAt: serverTimestamp()
        });
        return true;
    } catch (error) {
        console.error('Error setting maintenance status:', error);
        throw error;
    }
};

/**
 * Subscribe to realtime maintenance status updates
 * @param {Function} callback - Callback function receiving status updates
 * @returns {Function} Unsubscribe function
 */
export const subscribeToMaintenance = (callback) => {
    return onSnapshot(MAINTENANCE_DOC, (docSnap) => {
        if (docSnap.exists()) {
            const data = docSnap.data();
            callback({
                enabled: data.enabled || false,
                message: data.message || 'Sistem sedang dalam maintenance. Silakan coba beberapa saat lagi.',
                updatedBy: data.updatedBy || '',
                updatedAt: data.updatedAt?.toDate() || null
            });
        } else {
            callback({
                enabled: false,
                message: 'Sistem sedang dalam maintenance. Silakan coba beberapa saat lagi.',
                updatedBy: '',
                updatedAt: null
            });
        }
    }, (error) => {
        console.error('Error subscribing to maintenance:', error);
    });
};
