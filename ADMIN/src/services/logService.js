import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '../lib/firebase';

/**
 * Log a system action to Firestore 'system_logs' collection.
 * @param {string} action - The action name (e.g., 'CREATE_USER', 'DELETE_USER', 'SYNC_START')
 * @param {string} user - The user who performed the action (e.g., 'admin', 'user@email.com')
 * @param {string} details - Additional details about the action
 * @param {string} status - 'SUCCESS' or 'FAILED'
 * @param {object} metadata - Optional extra data
 */
export const logSystemAction = async (action, user, details, status = 'SUCCESS', metadata = {}) => {
    try {
        await addDoc(collection(db, "system_logs"), {
            action,
            user,
            details,
            status,
            metadata,
            timestamp: serverTimestamp(),
            createdAt: new Date().toISOString() // Fallback string
        });
    } catch (error) {
        console.error("Failed to log system action:", error);
        // Silent fail to not disrupt main flow
    }
};
