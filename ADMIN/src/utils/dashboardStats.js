import { collection, getDocs, doc, updateDoc, getDoc, runTransaction } from 'firebase/firestore';
import { db } from '../lib/firebase';

/**
 * Recalculate Dashboard Statistics (Full Scan)
 * SAFETY NET ONLY - Mahal (baca semua user)
 * Dipanggil via tombol "Refresh" di dashboard
 */
export async function recalculateDashboardStats() {
    try {
        console.log('🔄 Recalculating dashboard statistics (FULL SCAN)...');

        // 1. Fetch all users from all collections
        const allCollections = ['users_bootcamp', 'users_wpb', 'users_vl', 'users_staff'];
        const snapshots = await Promise.all(
            allCollections.map(col => getDocs(collection(db, col)).catch(() => ({ docs: [] })))
        );
        const allDocs = snapshots.flatMap(snap => snap.docs || []);

        // 2. Calculate totals
        let totalStudents = 0;
        let totalMentors = 0;

        const stats = {
            WPB: { classCounts: {}, majorCounts: {}, batchSets: {} },
            BOOTCAMP: { classCounts: {}, majorCounts: {}, batchSets: {} },
            VL: { classCounts: {}, majorCounts: {}, batchSets: {} }
        };

        allDocs.forEach(d => {
            const data = d.data();
            const role = data.Role?.toLowerCase() || 'participant';
            const program = data.Program;

            // Count by role
            if (role === 'mentor') {
                totalMentors++;
                return;
            }

            totalStudents++;

            // Track program statistics
            if (program && stats[program]) {
                const bucket = stats[program];
                const namaKelas = data.Nama_Kelas;
                const kodeBasis = data.Kode_Basis || data.Basis; // Support alias if any
                const kodeKelas = data.Kode_Kelas;

                if (namaKelas) {
                    bucket.classCounts[namaKelas] = (bucket.classCounts[namaKelas] || 0) + 1;
                }

                if (kodeBasis) {
                    bucket.majorCounts[kodeBasis] = (bucket.majorCounts[kodeBasis] || 0) + 1;
                }

                if (kodeBasis && kodeKelas) {
                    if (!bucket.batchSets[kodeBasis]) bucket.batchSets[kodeBasis] = {};
                    bucket.batchSets[kodeBasis][kodeKelas] = true;
                }
            }
        });

        // 3. Write to Firestore
        await _writeStats(totalStudents, totalMentors, stats);

        console.log('✅ Dashboard statistics recalculated!');
        return { success: true, totalStudents, totalMentors };

    } catch (error) {
        console.error('❌ Error recalculating stats:', error);
        return { success: false, error: error.message };
    }
}

// Alias for compatibility
export const updateDashboardStats = recalculateDashboardStats;

/**
 * Incremental Update (Counter Berjalan)
 * Dipanggil setelah Import Excel
 * @param {Array} changes - Array of { type: "NEW"|"UPDATED", program, namaKelas, kodeBasis, kodeKelas, old..., role }
 */
export async function incrementalUpdateStats(changes) {
    if (!changes || changes.length === 0) return { success: true };

    try {
        console.log(`📊 Incremental Update: Applying ${changes.length} changes...`);
        const statsRef = doc(db, 'statistics', 'dashboard');

        await runTransaction(db, async (transaction) => {
            const docSnap = await transaction.get(statsRef);
            if (!docSnap.exists()) {
                throw new Error("Statistics document missing. Run full recalculation first.");
            }

            const data = docSnap.data();

            // Initialize counters from existing data
            let totalStudents = data.totalStudents || 0;
            let totalMentors = data.totalMentors || 0;

            // Parse Buckets
            const stats = {
                BOOTCAMP: _parseBucket(data.BOOTCAMP, data._rawCounters?.BOOTCAMP),
                WPB: _parseBucket(data.WPB, data._rawCounters?.WPB),
                VL: _parseBucket(data.VL, data._rawCounters?.VL)
            };

            // Apply Changes
            changes.forEach(change => {
                const prog = change.program;
                if (!prog || !stats[prog]) return;

                const bucket = stats[prog];
                const isStudent = (change.role !== 'mentor');

                if (change.type === "NEW") {
                    if (isStudent) totalStudents++;
                    else totalMentors++;

                    if (isStudent) {
                        _increment(bucket.classCounts, change.namaKelas);
                        _increment(bucket.majorCounts, change.kodeBasis);
                        _addBatch(bucket.batchSets, change.kodeBasis, change.kodeKelas);
                    }

                } else if (change.type === "UPDATED") {
                    if (isStudent) {
                        if (change.oldNamaKelas !== change.namaKelas) {
                            _decrement(bucket.classCounts, change.oldNamaKelas);
                            _increment(bucket.classCounts, change.namaKelas);
                        }
                        if (change.oldKodeBasis !== change.kodeBasis) {
                            _decrement(bucket.majorCounts, change.oldKodeBasis);
                            _increment(bucket.majorCounts, change.kodeBasis);
                        }
                        if (change.oldKodeKelas !== change.kodeKelas) {
                            _addBatch(bucket.batchSets, change.kodeBasis, change.kodeKelas);
                        }
                    }
                }
            });

            // Prepare Payload
            const payload = _preparePayload(totalStudents, totalMentors, stats);
            transaction.update(statsRef, payload);
        });

        console.log('✅ Incremental stats updated!');
        return { success: true };

    } catch (e) {
        console.error('❌ Incremental update failed:', e);
        return { success: false, error: e.message };
    }
}

// ================= HELPERS =================

function _writeStats(totalStudents, totalMentors, stats) {
    const statsDoc = doc(db, 'statistics', 'dashboard');
    const payload = _preparePayload(totalStudents, totalMentors, stats);
    return updateDoc(statsDoc, payload);
}

function _preparePayload(totalStudents, totalMentors, stats) {
    // Format for display
    return {
        totalStudents,
        totalMentors,
        lastUpdated: new Date().toISOString(),

        // Raw Counters (Simpan semua data untuk next incremental)
        _rawCounters: {
            BOOTCAMP: _serializeRawBucket(stats.BOOTCAMP),
            WPB: _serializeRawBucket(stats.WPB),
            VL: _serializeRawBucket(stats.VL)
        },

        // Display Data (Top 10 Sorted)
        BOOTCAMP: _formatBucketForDisplay(stats.BOOTCAMP),
        WPB: _formatBucketForDisplay(stats.WPB),
        VL: _formatBucketForDisplay(stats.VL)
    };
}

function _parseBucket(displayData, rawData) {
    const bucket = { classCounts: {}, majorCounts: {}, batchSets: {} };

    // Priority: Raw Data (lengkap)
    if (rawData) {
        bucket.classCounts = { ...rawData.classCounts };
        bucket.majorCounts = { ...rawData.majorCounts };
        // BatchSets in raw is { "BLG": { "BLG1": true } }
        for (const k in rawData.batchSets) {
            bucket.batchSets[k] = { ...rawData.batchSets[k] };
        }
        return bucket;
    }

    // Fallback: Display Data (Top 10 only - lossy but better than nothing)
    if (displayData) {
        displayData.popularClasses?.forEach(i => bucket.classCounts[i.name] = i.count);
        displayData.popularMajors?.forEach(i => bucket.majorCounts[i.name] = i.count);

        // Cannot reconstruct batchSets reliably from display data frequency count
        // So we start empty for batchSets if no raw data
    }
    return bucket;
}

function _serializeRawBucket(bucket) {
    return {
        classCounts: bucket.classCounts,
        majorCounts: bucket.majorCounts,
        batchSets: bucket.batchSets
    };
}

function _formatBucketForDisplay(bucket) {
    // 1. Popular Classes
    const popularClasses = Object.entries(bucket.classCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([name, count]) => ({ name, count }));

    // 2. Popular Majors
    const popularMajors = Object.entries(bucket.majorCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([name, count]) => ({ name, count }));

    // 3. Batch Frequency
    const batchFrequency = Object.entries(bucket.batchSets)
        .map(([basis, set]) => ({ name: basis, count: Object.keys(set).length }))
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);

    return { popularClasses, popularMajors, batchFrequency };
}

function _increment(map, key) {
    if (!key) return;
    map[key] = (map[key] || 0) + 1;
}

function _decrement(map, key) {
    if (!key || !map[key]) return;
    map[key] = Math.max(0, map[key] - 1);
    if (map[key] === 0) delete map[key];
}

function _addBatch(batchSets, basis, batch) {
    if (!basis || !batch) return;
    if (!batchSets[basis]) batchSets[basis] = {};
    batchSets[basis][batch] = true;
}
