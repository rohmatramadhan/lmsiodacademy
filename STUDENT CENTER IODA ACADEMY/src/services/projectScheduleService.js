import { db } from '../lib/firebase';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';

const PROJECT_SCHEDULE_DOC = doc(db, 'system_config', 'project_schedule');

/**
 * Get current project schedule override status
 * @returns {Promise<{overrideEnabled: boolean}>}
 */
export const getProjectScheduleStatus = async () => {
    try {
        const docSnap = await getDoc(PROJECT_SCHEDULE_DOC);
        if (docSnap.exists()) {
            const data = docSnap.data();
            return {
                overrideEnabled: data.overrideEnabled || false
            };
        }
        return {
            overrideEnabled: false
        };
    } catch (error) {
        console.error('Error getting project schedule status:', error);
        return { overrideEnabled: false };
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
                overrideEnabled: data.overrideEnabled || false
            });
        } else {
            callback({
                overrideEnabled: false
            });
        }
    }, (error) => {
        console.error('Error subscribing to project schedule:', error);
        callback({ overrideEnabled: false });
    });
};
