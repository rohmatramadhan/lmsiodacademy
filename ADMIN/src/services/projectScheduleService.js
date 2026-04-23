import { db } from '../lib/firebase';
import { doc, getDoc, setDoc, onSnapshot, serverTimestamp } from 'firebase/firestore';

const PROJECT_SCHEDULE_DOC = doc(db, 'system_config', 'project_schedule');

/**
 * Format tanggal ke format Indonesia dengan WIB
 */
const formatDateWIB = (date) => {
    if (!date) return '-';
    return new Intl.DateTimeFormat('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Jakarta'
    }).format(date) + ' WIB';
};

/**
 * Get current project schedule override status
 * @returns {Promise<{overrideEnabled: boolean, message: string, updatedBy: string, updatedAt: Date}>}
 */
export const getProjectScheduleStatus = async () => {
    try {
        const docSnap = await getDoc(PROJECT_SCHEDULE_DOC);
        if (docSnap.exists()) {
            const data = docSnap.data();
            return {
                overrideEnabled: data.overrideEnabled || false,
                message: data.message || '',
                updatedBy: data.updatedBy || '',
                updatedAt: data.updatedAt?.toDate() || null
            };
        }
        return {
            overrideEnabled: false,
            message: '',
            updatedBy: '',
            updatedAt: null
        };
    } catch (error) {
        console.error('Error getting project schedule status:', error);
        throw error;
    }
};

/**
 * Set project schedule override status
 * @param {boolean} overrideEnabled - Whether override is enabled
 * @param {string} message - Optional message/reason
 * @param {string} adminName - Name of admin making the change
 */
export const setProjectScheduleOverride = async (overrideEnabled, message, adminName) => {
    try {
        await setDoc(PROJECT_SCHEDULE_DOC, {
            overrideEnabled,
            message: message || '',
            updatedBy: adminName,
            updatedAt: serverTimestamp()
        });
        return true;
    } catch (error) {
        console.error('Error setting project schedule override:', error);
        throw error;
    }
};

/**
 * Subscribe to realtime project schedule updates
 * @param {Function} callback - Callback function receiving status updates
 * @returns {Function} Unsubscribe function
 */
export const subscribeToProjectSchedule = (callback) => {
    return onSnapshot(PROJECT_SCHEDULE_DOC, (docSnap) => {
        if (docSnap.exists()) {
            const data = docSnap.data();
            callback({
                overrideEnabled: data.overrideEnabled || false,
                message: data.message || '',
                updatedBy: data.updatedBy || '',
                updatedAt: data.updatedAt?.toDate() || null
            });
        } else {
            callback({
                overrideEnabled: false,
                message: '',
                updatedBy: '',
                updatedAt: null
            });
        }
    }, (error) => {
        console.error('Error subscribing to project schedule:', error);
    });
};

export { formatDateWIB };
