/**
 * seedRecordings.js
 * 
 * Script migrasi rekaman Zoom dari materials_v2 ke koleksi recordings yang baru.
 * AMAN: Script ini TIDAK menghapus data dari materials_v2.
 * 
 * Cara pakai: panggil fungsi seedRecordingsFromMaterials() dari komponen admin
 * atau tambahkan tombol sementara di UI.
 */

import { collection, getDocs, doc, getDoc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../lib/firebase';

const generateId = () => `${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

/**
 * Jalankan migrasi rekaman dari materials_v2 ke recordings
 * @param {Function} onLog - Callback untuk logging progress: onLog(message, type)
 * @returns {Promise<{success: boolean, stats: object, error?: string}>}
 */
export async function seedRecordingsFromMaterials(onLog = () => {}) {
    const stats = {
        basesProcessed: 0,
        sessionsCreated: 0,
        recordingsMigrated: 0,
        basesSkipped: 0,
        errors: 0
    };

    try {
        onLog('🚀 Mulai migrasi rekaman dari materials_v2 ke recordings...', 'info');

        // 1. Fetch semua dokumen materials_v2
        const materialsSnap = await getDocs(collection(db, 'materials_v2'));
        onLog(`📂 Ditemukan ${materialsSnap.docs.length} basis di materials_v2`, 'info');

        for (const matDoc of materialsSnap.docs) {
            const kodeBasis = matDoc.id;
            const matData = matDoc.data();
            const modules = matData.modules || [];

            // 2. Scan semua modules dan items untuk Kategori "Rekaman"
            const recordingsByModule = {};

            modules.forEach(mod => {
                const modName = mod.name || 'Sesi Umum';
                (mod.items || []).forEach(item => {
                    const kategori = (item.Kategori || '').toLowerCase();
                    const tipe = (item.Tipe || '').toLowerCase();
                    
                    const isRekaman = kategori === 'rekaman' || tipe === 'rekaman';
                    if (isRekaman) {
                        if (!recordingsByModule[modName]) {
                            recordingsByModule[modName] = [];
                        }
                        recordingsByModule[modName].push(item);
                    }
                });
            });

            const totalRekaman = Object.values(recordingsByModule).flat().length;

            if (totalRekaman === 0) {
                onLog(`  ⏭️  [${kodeBasis}] Tidak ada item Rekaman — dilewati`, 'skip');
                stats.basesSkipped++;
                continue;
            }

            onLog(`  📝 [${kodeBasis}] Ditemukan ${totalRekaman} rekaman di ${Object.keys(recordingsByModule).length} modul`, 'info');

            try {
                // 3. Cek apakah dokumen recordings sudah ada
                const recDocRef = doc(db, 'recordings', kodeBasis);
                const recDocSnap = await getDoc(recDocRef);

                let existingSessions = [];
                if (recDocSnap.exists()) {
                    existingSessions = recDocSnap.data().sessions || [];
                    onLog(`  ℹ️  [${kodeBasis}] Dokumen recordings sudah ada — merge mode`, 'info');
                }

                // 4. Buat atau merge sesi
                const existingSessionNames = existingSessions.map(s => s.namaSession.toLowerCase());
                let urutanCounter = existingSessions.length > 0 
                    ? Math.max(...existingSessions.map(s => s.urutan || 0)) + 1 
                    : 1;
                
                const newSessions = [...existingSessions];

                for (const [modName, items] of Object.entries(recordingsByModule)) {
                    // Cek apakah sesi dengan nama ini sudah ada
                    const existingIdx = newSessions.findIndex(s => s.namaSession.toLowerCase() === modName.toLowerCase());

                    if (existingIdx !== -1) {
                        // Merge rekaman ke sesi yang sudah ada
                        const existingRecIds = new Set(newSessions[existingIdx].recordings.map(r => r.judul));
                        
                        const newRecs = items
                            .filter(item => !existingRecIds.has(item.Judul))
                            .map(item => ({
                                id: `rec_${generateId()}`,
                                judul: item.Judul || 'Rekaman',
                                url: item.URL || '',
                                kode_kelas: item.Kode_Kelas || '',
                                tanggal: '', // akan diisi manual
                                durasi: '',  // akan diisi manual
                                createdAt: new Date().toISOString(),
                                migratedFrom: 'materials_v2'
                            }));

                        newSessions[existingIdx].recordings = [
                            ...newSessions[existingIdx].recordings,
                            ...newRecs
                        ];
                        stats.recordingsMigrated += newRecs.length;
                        onLog(`    ✅ Merge ${newRecs.length} rekaman ke sesi "${modName}"`, 'success');
                    } else {
                        // Buat sesi baru
                        const recordings = items.map(item => ({
                            id: `rec_${generateId()}`,
                            judul: item.Judul || 'Rekaman',
                            url: item.URL || '',
                            kode_kelas: item.Kode_Kelas || '',
                            tanggal: '', // akan diisi manual
                            durasi: '',  // akan diisi manual
                            createdAt: new Date().toISOString(),
                            migratedFrom: 'materials_v2'
                        }));

                        newSessions.push({
                            sessionId: `sess_${generateId()}`,
                            namaSession: modName,
                            urutan: urutanCounter++,
                            recordings
                        });

                        stats.sessionsCreated++;
                        stats.recordingsMigrated += recordings.length;
                        onLog(`    ✅ Buat sesi baru "${modName}" dengan ${recordings.length} rekaman`, 'success');
                    }
                }

                // 5. Simpan ke Firestore
                if (recDocSnap.exists()) {
                    await updateDoc(recDocRef, {
                        sessions: newSessions,
                        updatedAt: serverTimestamp()
                    });
                } else {
                    await setDoc(recDocRef, {
                        kodeBasis,
                        sessions: newSessions,
                        createdAt: serverTimestamp(),
                        updatedAt: serverTimestamp()
                    });
                }

                stats.basesProcessed++;
                onLog(`  ✅ [${kodeBasis}] Selesai!`, 'success');

            } catch (basisErr) {
                stats.errors++;
                onLog(`  ❌ [${kodeBasis}] ERROR: ${basisErr.message}`, 'error');
            }
        }

        onLog('', 'info');
        onLog('===== RINGKASAN MIGRASI =====', 'info');
        onLog(`📊 Basis diproses    : ${stats.basesProcessed}`, 'info');
        onLog(`📊 Basis dilewati    : ${stats.basesSkipped} (tidak ada rekaman)`, 'info');
        onLog(`📊 Sesi dibuat       : ${stats.sessionsCreated}`, 'info');
        onLog(`📊 Rekaman dipindah  : ${stats.recordingsMigrated}`, 'info');
        onLog(`❌ Errors            : ${stats.errors}`, stats.errors > 0 ? 'error' : 'info');
        onLog('', 'info');
        onLog('⚠️  Data lama di materials_v2 TIDAK dihapus.', 'warn');
        onLog('    Admin dapat bersihkan manual setelah konfirmasi semua data sudah migrasi.', 'warn');

        return { success: true, stats };

    } catch (err) {
        onLog(`❌ Error fatal: ${err.message}`, 'error');
        return { success: false, stats, error: err.message };
    }
}
