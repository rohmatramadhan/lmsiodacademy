import { db } from '../lib/firebase';
import {
    collection, getDocs, doc, getDoc, setDoc, updateDoc, deleteDoc, Timestamp, writeBatch
} from 'firebase/firestore';

const COLLECTIONS = {
    CERT_CURRICULUM: 'cert_curriculum',
    CURRICULUM_V2: 'curriculum_v2',
    MATERIALS_V2: 'materials_v2',
    DATA_KELAS: 'data_kelas',
    SYSTEM_CONFIG: 'system_config',
};

const PROGRAM_MAP = {
    users_bootcamp: 'Bootcamp',
    users_wpb: 'WPB',
    users_vl: 'Video Learning',
};

// Regex untuk membersihkan prefix sesi dari judul (contoh: Sesi 1 - Judul, Recording 2 - Judul)
const TITLE_CLEANUP_REGEX = /^(Sesi|Pertemuan|Bagian|Part|Modul|Session|Kelas|Recording|Rekaman|Sesi ke|Pertemuan ke)\s*[-–:]?\s*\d+[a-zA-Z]*\s*[-–:]?\s*/i;

const cleanTitle = (title = '') => title.replace(TITLE_CLEANUP_REGEX, '').trim();

export const certCurriculumService = {

    // ============================================================
    // MASTER DATA
    // ============================================================

    /**
     * Ambil daftar semua Kode_Basis dari curriculum_v2.
     */
    getAllBasis: async () => {
        try {
            const snap = await getDocs(collection(db, COLLECTIONS.CURRICULUM_V2));
            return snap.docs.map(d => ({
                kode_basis: d.id,
                item_count: (d.data().items || []).length,
            }));
        } catch (error) {
            console.error('certCurriculumService.getAllBasis error:', error);
            return [];
        }
    },

    /**
     * Ambil semua basis dari materials_v2 beserta status kurikulum sertifikat.
     * Return: [{ kode_basis, nama_kelas, program, hasCurriculum, itemCount }]
     */
    getAllBasesWithStatus: async () => {
        try {
            const [materialsSnap, certSnap, dataKelasSnap] = await Promise.all([
                getDocs(collection(db, COLLECTIONS.MATERIALS_V2)),
                getDocs(collection(db, COLLECTIONS.CERT_CURRICULUM)),
                getDocs(collection(db, COLLECTIONS.DATA_KELAS)),
            ]);

            // 1. Build List of Classes from data_kelas
            const classesList = [];
            const processedMaterials = new Set();

            dataKelasSnap.docs.forEach(d => {
                const data = d.data();
                const rawProgram = data.Jenis_Program || '';
                let programType = 'OTHERS';
                const p = rawProgram.toUpperCase();
                if (p.includes('RECORDED') || p.includes('VIDEO') || p.includes('VL')) programType = 'VIDEO_LEARNING';
                else if (p.includes('BOOTCAMP')) programType = 'BOOTCAMP';
                else if (p.includes('WPB')) programType = 'WPB';

                (data.daftar_kelas || []).forEach(item => {
                    const kb = item.Kode_Basis ? item.Kode_Basis.trim() : null;
                    if (kb) {
                        classesList.push({
                            kode_basis: kb,
                            nama: item.Judul_Sertif || item.Nama_Kelas || kb,
                            program: programType,
                            rawProgram: rawProgram
                        });
                        processedMaterials.add(kb);
                    }
                });
            });

            // 2. Tambahkan kelas-kelas di materials_v2 yang tidak terdaftar di data_kelas
            materialsSnap.docs.forEach(d => {
                const kb = d.id;
                if (!processedMaterials.has(kb)) {
                    classesList.push({
                        kode_basis: kb,
                        nama: kb,
                        program: 'OTHERS',
                        rawProgram: ''
                    });
                }
            });

            // Build cert curriculum set
            const certSet = new Set(certSnap.docs.map(d => d.id));
            const certData = {};
            certSnap.docs.forEach(d => {
                certData[d.id] = d.data();
            });

            // Build result
            const result = classesList.map((info, index) => {
                const basis = info.kode_basis;
                const cert = certData[basis] || null;
                const finalNama = info.nama || basis;

                let needsReview = false;
                if (cert && Array.isArray(cert.items)) {
                    if (cert.items.length === 0) {
                        needsReview = true;
                    } else {
                        needsReview = cert.items.some(k => !k.topiks || k.topiks.length === 0);
                    }

                    // Khusus WPB, jika cuma ada 1 kompetensi, manual review
                    if (!needsReview && info.program === 'WPB' && cert.items.length === 1) {
                        needsReview = true;
                    }
                }

                return {
                    kode_basis: basis,
                    safeKey: `${basis}_${index}`,
                    nama_kelas: finalNama,
                    program: info.program || 'OTHERS',
                    rawProgram: info.rawProgram || '',
                    hasCurriculum: certSet.has(basis),
                    itemCount: cert?.items?.length || 0,
                    needsReview: needsReview,
                    lastUpdated: cert?.last_updated || null,
                };
            });

            result.sort((a, b) => a.nama_kelas.localeCompare(b.nama_kelas));
            return result;
        } catch (error) {
            console.error('getAllBasesWithStatus error:', error);
            return [];
        }
    },

    // ============================================================
    // DETEKSI PROGRAM
    // ============================================================

    /**
     * Deteksi program (BOOTCAMP/WPB/VL/OTHERS) dari kode_basis via data_kelas.
     */
    detectProgram: async (kodeBasis) => {
        try {
            const snap = await getDocs(collection(db, COLLECTIONS.DATA_KELAS));
            for (const d of snap.docs) {
                const data = d.data();
                const rawProgram = (data.Jenis_Program || '').toUpperCase();
                const daftar = data.daftar_kelas || [];
                if (daftar.some(item => item.Kode_Basis?.trim() === kodeBasis)) {
                    if (rawProgram.includes('RECORDED') || rawProgram.includes('VIDEO') || rawProgram.includes('VL')) return 'VIDEO_LEARNING';
                    if (rawProgram.includes('BOOTCAMP')) return 'BOOTCAMP';
                    if (rawProgram.includes('WPB')) return 'WPB';
                    return 'OTHERS';
                }
            }
            return 'UNKNOWN';
        } catch (error) {
            console.error('detectProgram error:', error);
            return 'UNKNOWN';
        }
    },

    // ============================================================
    // FETCH DATA KELAS UNTUK AUTO-GENERATE
    // ============================================================

    /**
     * Fetch paralel: curriculum_v2 + materials_v2 untuk basis tertentu.
     * Return: { curriculumItems, modules }
     *   modules: [{name, items (non-video only, title cleaned)}]
     */
    getClassStructureData: async (kodeBasis) => {
        try {
            const [curSnap, matSnap] = await Promise.all([
                getDoc(doc(db, COLLECTIONS.CURRICULUM_V2, kodeBasis)),
                getDoc(doc(db, COLLECTIONS.MATERIALS_V2, kodeBasis)),
            ]);

            const curriculumItems = curSnap.exists() ? (curSnap.data().items || []) : [];

            const rawModules = matSnap.exists() ? (matSnap.data().modules || []) : [];
            const modules = rawModules.map(mod => ({
                name: mod.name || '',
                items: (mod.items || []).filter(item => {
                    const tipe = (item.Tipe || item.type || '').toLowerCase();
                    return tipe !== 'video' && tipe !== 'rekaman';
                }).map(item => ({
                    judul: cleanTitle(item.Judul || item.title || ''),
                    rawJudul: item.Judul || item.title || '',
                    kategori: (item.Kategori || item.kategori || '').toLowerCase(),
                })).sort((a, b) => {
                    // PPT dulu, baru reading
                    const isPptA = a.kategori.includes('ppt') || a.kategori.includes('slide');
                    const isPptB = b.kategori.includes('ppt') || b.kategori.includes('slide');
                    if (isPptA && !isPptB) return -1;
                    if (!isPptA && isPptB) return 1;
                    return 0;
                }),
            }));

            return { curriculumItems, modules };
        } catch (error) {
            console.error('getClassStructureData error:', error);
            return { curriculumItems: [], modules: [] };
        }
    },

    // ============================================================
    // AUTO-GENERATE LOGIKA
    // ============================================================

    /**
     * Generate kompetensi dari curriculum_v2 (untuk Bootcamp/VL-Bootcamp).
     * Mengelompokkan per ID_Kompetensi unik (buang Pretest/Posttest).
     * Return: [{ id, nama_kompetensi, topiks: [], linked_quizzes }]
     */
    autoGenerateBootcamp: (curriculumItems) => {
        const grouped = {};
        const order = [];

        curriculumItems.forEach(item => {
            const tipe = (item.Tipe || item.type || '').toLowerCase();
            if (tipe.includes('pretest') || tipe.includes('posttest')) return;

            const idKomp = item.ID_Kompetensi || item.id || '';
            if (!grouped[idKomp]) {
                grouped[idKomp] = {
                    id: `comp_${Date.now()}_${order.length}`,
                    id_kompetensi: idKomp,
                    nama_kompetensi: item.Topik || item.title || idKomp,
                    topiks: [],
                    linked_quizzes: [],
                };
                order.push(idKomp);
            }

            grouped[idKomp].linked_quizzes.push({
                id_kompetensi: idKomp,
                nama: item.Topik || item.title || '',
                tipe: item.Tipe || item.type || '',
            });
        });

        return order.map(id => grouped[id]);
    },

    /**
     * Generate kompetensi dari materials_v2 PPT (untuk WPB/VL-WPB).
     * Setiap PPT = 1 kompetensi. 
     * Logika baru: Jika bahan bacaan > 3, kosongkan topik. Jika <= 3, jadikan topik.
     * Return: [{ id, nama_kompetensi, topiks, linked_quizzes: [], _isWPBQueue: true }]
     */
    autoGenerateWPB: (modules) => {
        const competencies = [];

        modules.forEach((mod, i) => {
            const pptItems = mod.items.filter(x =>
                x.kategori.includes('ppt') || x.kategori.includes('slide') ||
                (!x.kategori.includes('reading') && !x.kategori.includes('bacaan') && !x.kategori.includes('bahan'))
            );
            const readingItems = mod.items.filter(x =>
                x.kategori.includes('reading') || x.kategori.includes('bacaan') || x.kategori.includes('bahan')
            );

            pptItems.forEach((ppt, j) => {
                let topiks = [];
                // Hanya masukkan bahan bacaan jika jumlahnya <= 3
                if (readingItems.length <= 3) {
                    topiks = readingItems.map(r => ({
                        topik: r.judul,
                        sub_topik: '',
                    }));
                }

                competencies.push({
                    id: `comp_${Date.now()}_${i}_${j}`,
                    id_kompetensi: '',
                    nama_kompetensi: ppt.judul,
                    topiks: topiks.length > 0 ? topiks : [{ topik: '', sub_topik: '' }],
                    linked_quizzes: [],
                    _noReading: topiks.length === 0,
                    _isWPBQueue: true // Penanda frontend untuk popup antrian "Isi Materi PPT"
                });
            });
        });

        return competencies;
    },

    // ============================================================
    // DETEKSI & GENERATE MASSAL
    // ============================================================

    /**
     * Scan semua basis, deteksi yang 100% ready, auto-generate & simpan.
     * Return: { success: [{kode_basis, nama_kelas}], failed: [{kode_basis, nama_kelas, reason}] }
     */
    bulkDetectAndGenerate: async () => {
        const success = [];
        const failed = [];

        try {
            // Ambil semua basis dari materials_v2
            const [materialsSnap, certSnap, curSnap, dataKelasSnap] = await Promise.all([
                getDocs(collection(db, COLLECTIONS.MATERIALS_V2)),
                getDocs(collection(db, COLLECTIONS.CERT_CURRICULUM)),
                getDocs(collection(db, COLLECTIONS.CURRICULUM_V2)),
                getDocs(collection(db, COLLECTIONS.DATA_KELAS)),
            ]);

            // Build classMap
            const classMap = {};
            dataKelasSnap.docs.forEach(d => {
                const data = d.data();
                const rawProgram = (data.Jenis_Program || '').toUpperCase();
                let programType = 'OTHERS';
                if (rawProgram.includes('BOOTCAMP')) programType = 'BOOTCAMP';
                else if (rawProgram.includes('WPB')) programType = 'WPB';
                const daftar = data.daftar_kelas || [];
                daftar.forEach(item => {
                    if (item.Kode_Basis) {
                        classMap[item.Kode_Basis.trim()] = {
                            nama: item.Nama_Kelas || item.Kode_Basis,
                            program: programType,
                        };
                    }
                });
            });

            const certSet = new Set(certSnap.docs.map(d => d.id));
            const curMap = {};
            curSnap.docs.forEach(d => { curMap[d.id] = d.data(); });

            for (const matDoc of materialsSnap.docs) {
                const basis = matDoc.id;
                const info = classMap[basis] || {};
                const namaKelas = info.nama || basis;
                const program = info.program || 'UNKNOWN';

                // Skip yang sudah punya kurikulum
                if (certSet.has(basis)) {
                    failed.push({ kode_basis: basis, nama_kelas: namaKelas, reason: 'Sudah punya kurikulum, dilewati.' });
                    continue;
                }

                // Cek readiness berdasarkan program
                if (program === 'BOOTCAMP') {
                    const curItems = curMap[basis]?.items || [];
                    const validItems = curItems.filter(x => {
                        const t = (x.Tipe || x.type || '').toLowerCase();
                        return !t.includes('pretest') && !t.includes('posttest');
                    });
                    if (validItems.length === 0) {
                        failed.push({ kode_basis: basis, nama_kelas: namaKelas, reason: 'Data Assessment (curriculum_v2) kosong atau tidak lengkap.' });
                        continue;
                    }

                    const generated = certCurriculumService.autoGenerateBootcamp(curItems);
                    const cleaned = generated.map(c => ({
                        nama_kompetensi: c.nama_kompetensi,
                        topiks: c.topiks,
                        linked_quizzes: c.linked_quizzes.map(q => ({
                            id_kompetensi: q.id_kompetensi,
                            nama: q.nama,
                            tipe: q.tipe,
                        })),
                    }));
                    await certCurriculumService.saveCertCurriculum(basis, cleaned);
                    success.push({ kode_basis: basis, nama_kelas: namaKelas });

                } else if (program === 'WPB') {
                    const rawMods = matDoc.data().modules || [];
                    const modules = rawMods.map(mod => ({
                        name: mod.name || '',
                        items: (mod.items || []).filter(x => {
                            const t = (x.Tipe || '').toLowerCase();
                            return t !== 'video' && t !== 'rekaman';
                        }).map(x => ({
                            judul: cleanTitle(x.Judul || ''),
                            rawJudul: x.Judul || '',
                            kategori: (x.Kategori || '').toLowerCase(),
                        })),
                    }));

                    if (modules.every(m => m.items.length === 0)) {
                        failed.push({ kode_basis: basis, nama_kelas: namaKelas, reason: 'Tidak ada PPT/Bahan Bacaan di materials_v2.' });
                        continue;
                    }

                    const generated = certCurriculumService.autoGenerateWPB(modules);
                    const cleaned = generated.map(c => ({
                        nama_kompetensi: c.nama_kompetensi,
                        topiks: c.topiks,
                        linked_quizzes: [],
                    }));
                    await certCurriculumService.saveCertCurriculum(basis, cleaned);
                    success.push({ kode_basis: basis, nama_kelas: namaKelas });

                } else {
                    failed.push({ kode_basis: basis, nama_kelas: namaKelas, reason: `Program tidak dikenali (${program}). Gunakan tambah manual.` });
                }
            }
        } catch (error) {
            console.error('bulkDetectAndGenerate error:', error);
        }

        return { success, failed };
    },

    // ============================================================
    // QUIZ (LINKED QUIZZES)
    // ============================================================

    /**
     * Ambil daftar kuis (Knowledge & Skill) dari curriculum_v2 untuk linking.
     */
    getAvailableQuizzes: async (kodeBasis) => {
        try {
            const docSnap = await getDoc(doc(db, COLLECTIONS.CURRICULUM_V2, kodeBasis));
            if (!docSnap.exists()) return [];

            return (docSnap.data().items || [])
                .filter(item => {
                    const tipe = (item.Tipe || item.type || '').toLowerCase();
                    return !tipe.includes('pretest') && !tipe.includes('posttest');
                })
                .map(item => ({
                    id_kompetensi: item.ID_Kompetensi || item.id || '',
                    nama: item.Topik || item.title || '',
                    tipe: item.Tipe || item.type || '',
                    urutan: item.Urutan || 0,
                }))
                .sort((a, b) => a.urutan - b.urutan);
        } catch (error) {
            console.error('getAvailableQuizzes error:', error);
            return [];
        }
    },

    // ============================================================
    // CRUD & VERSIONING CERT CURRICULUM
    // ============================================================

    getCertCurriculum: async (kodeBasis) => {
        try {
            const docSnap = await getDoc(doc(db, COLLECTIONS.CERT_CURRICULUM, kodeBasis));
            if (!docSnap.exists()) return null;
            
            const data = docSnap.data();
            
            // On-the-fly migration for legacy format
            if (data.items && !data.versions) {
                return {
                    ...data,
                    activeVersionId: 'v1',
                    versions: [{
                        versionId: 'v1',
                        label: 'Legacy Data',
                        source: 'manual',
                        createdAt: data.last_updated || Timestamp.now(),
                        items: data.items
                    }]
                };
            }
            
            return data;
        } catch (error) {
            console.error('getCertCurriculum error:', error);
            return null;
        }
    },

    saveCertCurriculum: async (kodeBasis, items) => {
        // Ini dipanggil oleh MaterialManager untuk Auto-Generate
        try {
            const currentData = await certCurriculumService.getCertCurriculum(kodeBasis);
            
            const newVersion = {
                versionId: currentData ? `v${currentData.versions.length + 1}` : 'v1',
                label: `Auto-generate ${new Date().toLocaleDateString('id-ID')}`,
                source: 'auto',
                createdAt: Timestamp.now(),
                items: items
            };

            const payload = {
                kode_basis: kodeBasis,
                last_updated: Timestamp.now(),
                activeVersionId: currentData && currentData.activeVersionId ? currentData.activeVersionId : 'v1',
                versions: currentData ? [...currentData.versions, newVersion] : [newVersion]
            };

            await setDoc(doc(db, COLLECTIONS.CERT_CURRICULUM, kodeBasis), payload);
            return { success: true };
        } catch (error) {
            console.error('saveCertCurriculum error:', error);
            return { success: false, error: error.message };
        }
    },

    setActiveVersion: async (kodeBasis, versionId) => {
        try {
            await updateDoc(doc(db, COLLECTIONS.CERT_CURRICULUM, kodeBasis), {
                activeVersionId: versionId,
                last_updated: Timestamp.now()
            });
            return { success: true };
        } catch (error) {
            console.error('setActiveVersion error:', error);
            return { success: false, error: error.message };
        }
    },

    getActiveVersion: async (kodeBasis) => {
        try {
            const data = await certCurriculumService.getCertCurriculum(kodeBasis);
            if (!data || !data.versions || data.versions.length === 0) return null;
            
            let active = data.versions.find(v => v.versionId === data.activeVersionId);
            if (!active) active = data.versions[0]; // fallback ke versi pertama
            
            return active;
        } catch (error) {
            console.error('getActiveVersion error:', error);
            return null;
        }
    },

    getVersion: async (kodeBasis, versionId) => {
        try {
            const data = await certCurriculumService.getCertCurriculum(kodeBasis);
            if (!data || !data.versions) return null;
            return data.versions.find(v => v.versionId === versionId) || null;
        } catch (error) {
            console.error('getVersion error:', error);
            return null;
        }
    },

    saveManualVersion: async (kodeBasis, items, label) => {
        try {
            const currentData = await certCurriculumService.getCertCurriculum(kodeBasis);
            const isUpdate = currentData && currentData.versions.some(v => v.label === label && v.source === 'manual'); // Simplified check, better use versionId in params if editing
            
            const newVersionId = currentData ? `v${currentData.versions.length + 1}` : 'v1';
            
            const newVersion = {
                versionId: newVersionId,
                label: label || `Manual Edit ${new Date().toLocaleDateString('id-ID')}`,
                source: 'manual',
                createdAt: Timestamp.now(),
                items: items
            };

            const payload = {
                kode_basis: kodeBasis,
                last_updated: Timestamp.now(),
                activeVersionId: currentData && currentData.activeVersionId ? currentData.activeVersionId : newVersionId,
                versions: currentData ? [...currentData.versions, newVersion] : [newVersion]
            };

            await setDoc(doc(db, COLLECTIONS.CERT_CURRICULUM, kodeBasis), payload);
            return { success: true, versionId: newVersionId };
        } catch (error) {
            console.error('saveManualVersion error:', error);
            return { success: false, error: error.message };
        }
    },

    updateManualVersion: async (kodeBasis, versionId, items, label) => {
        try {
            const currentData = await certCurriculumService.getCertCurriculum(kodeBasis);
            if (!currentData) return { success: false, error: 'Data not found' };

            const updatedVersions = currentData.versions.map(v => 
                v.versionId === versionId ? { ...v, items, label, lastEdited: Timestamp.now() } : v
            );

            await updateDoc(doc(db, COLLECTIONS.CERT_CURRICULUM, kodeBasis), {
                versions: updatedVersions,
                last_updated: Timestamp.now()
            });
            return { success: true };
        } catch (error) {
            console.error('updateManualVersion error:', error);
            return { success: false, error: error.message };
        }
    },

    listVersions: async (kodeBasis) => {
        try {
            const data = await certCurriculumService.getCertCurriculum(kodeBasis);
            if (!data || !data.versions) return { activeVersionId: null, versions: [] };
            
            // Return everything except the heavy 'items' array
            const strippedVersions = data.versions.map(({ items, ...rest }) => rest);
            // Sort by createdAt desc
            strippedVersions.sort((a, b) => {
                const timeA = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
                const timeB = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
                return timeB - timeA;
            });
            
            return { activeVersionId: data.activeVersionId, versions: strippedVersions };
        } catch (error) {
            console.error('listVersions error:', error);
            return { activeVersionId: null, versions: [] };
        }
    },

    getVersionDetail: async (kodeBasis, versionId) => {
        try {
            const data = await certCurriculumService.getCertCurriculum(kodeBasis);
            if (!data || !data.versions) return null;
            
            return data.versions.find(v => v.versionId === versionId) || null;
        } catch (error) {
            console.error('getVersionDetail error:', error);
            return null;
        }
    },

    deleteVersion: async (kodeBasis, versionId) => {
        try {
            const currentData = await certCurriculumService.getCertCurriculum(kodeBasis);
            if (!currentData || !currentData.versions) return { success: false, error: 'Data tidak ditemukan.' };

            const remaining = currentData.versions.filter(v => v.versionId !== versionId);
            if (remaining.length === 0) {
                // Jika tidak ada versi tersisa, hapus seluruh dokumen
                await deleteDoc(doc(db, COLLECTIONS.CERT_CURRICULUM, kodeBasis));
                return { success: true, deleted: true };
            }

            // Jika yang dihapus adalah versi aktif, fallback ke versi pertama yang tersisa
            let newActiveId = currentData.activeVersionId;
            if (newActiveId === versionId) {
                newActiveId = remaining[0].versionId;
            }

            await setDoc(doc(db, COLLECTIONS.CERT_CURRICULUM, kodeBasis), {
                ...currentData,
                versions: remaining,
                activeVersionId: newActiveId,
                last_updated: Timestamp.now(),
            });
            return { success: true };
        } catch (error) {
            console.error('deleteVersion error:', error);
            return { success: false, error: error.message };
        }
    },

    deleteBulkVersions: async (kodeBasis, versionIds) => {
        try {
            const currentData = await certCurriculumService.getCertCurriculum(kodeBasis);
            if (!currentData || !currentData.versions) return { success: false, error: 'Data tidak ditemukan.' };

            const remaining = currentData.versions.filter(v => !versionIds.includes(v.versionId));
            if (remaining.length === 0) {
                await deleteDoc(doc(db, COLLECTIONS.CERT_CURRICULUM, kodeBasis));
                return { success: true, deleted: true };
            }

            let newActiveId = currentData.activeVersionId;
            if (versionIds.includes(newActiveId)) {
                newActiveId = remaining[0].versionId;
            }

            await setDoc(doc(db, COLLECTIONS.CERT_CURRICULUM, kodeBasis), {
                ...currentData,
                versions: remaining,
                activeVersionId: newActiveId,
                last_updated: Timestamp.now(),
            });
            return { success: true };
        } catch (error) {
            console.error('deleteBulkVersions error:', error);
            return { success: false, error: error.message };
        }
    },

    deleteCertCurriculum: async (kodeBasis) => {
        try {
            await deleteDoc(doc(db, COLLECTIONS.CERT_CURRICULUM, kodeBasis));
            return { success: true };
        } catch (error) {
            console.error('deleteCertCurriculum error:', error);
            return { success: false, error: error.message };
        }
    },

    deleteBulkCertCurriculum: async (basisArray) => {
        try {
            if (!basisArray || basisArray.length === 0) return { success: true };
            const batch = writeBatch(db);
            basisArray.forEach(basis => {
                const docRef = doc(db, COLLECTIONS.CERT_CURRICULUM, basis);
                batch.delete(docRef);
            });
            await batch.commit();
            return { success: true };
        } catch (error) {
            console.error('deleteBulkCertCurriculum error:', error);
            return { success: false, error: error.message };
        }
    },

    // ============================================================
    // HELPERS
    // ============================================================

    PROGRAM_MAP,
    cleanTitle,

    // ============================================================
    // CERTIFICATE ACCESS SETTINGS
    // ============================================================

    getCertificateSettings: async () => {
        try {
            const docSnap = await getDoc(doc(db, COLLECTIONS.SYSTEM_CONFIG, 'certificate_settings'));
            if (!docSnap.exists()) return { users_bootcamp: false, users_wpb: false, users_vl: false };
            const data = docSnap.data();
            return {
                users_bootcamp: data.users_bootcamp ?? false,
                users_wpb: data.users_wpb ?? false,
                users_vl: data.users_vl ?? false,
            };
        } catch (error) {
            console.error('getCertificateSettings error:', error);
            return { users_bootcamp: false, users_wpb: false, users_vl: false };
        }
    },

    saveCertificateSettings: async (settings) => {
        try {
            await setDoc(doc(db, COLLECTIONS.SYSTEM_CONFIG, 'certificate_settings'), {
                ...settings,
                last_updated: Timestamp.now(),
            });
            return { success: true };
        } catch (error) {
            console.error('saveCertificateSettings error:', error);
            return { success: false, error: error.message };
        }
    },

    // ============================================================
    // CERTIFICATE TEMPLATE MANAGEMENT
    // ============================================================

    /**
     * Ambil template default global dari system_config.
     */
    getGlobalTemplates: async () => {
        try {
            const docSnap = await getDoc(doc(db, COLLECTIONS.SYSTEM_CONFIG, 'certificate_templates'));
            if (!docSnap.exists()) {
                // Return default hardcoded as fallback
                return {
                    users_bootcamp: {
                        completion: '18gPpoG8fW_pctyuVTGtvl6DCB9WH3zTgGTHg9X3hEi0',
                        competency: '1ytSXWIY4YQ-8DdCE8Iec80_8AsYMB42Zq-nm4Z3l7Yg'
                    },
                    users_wpb: {
                        completion: '18gPpoG8fW_pctyuVTGtvl6DCB9WH3zTgGTHg9X3hEi0'
                    },
                    users_vl: {
                        completion: '1PhsgylOlHri3ufsMV-1cBubP0dE0Q1Gg-0oX1c60JW4'
                    }
                };
            }
            return docSnap.data();
        } catch (error) {
            console.error('getGlobalTemplates error:', error);
            return null;
        }
    },

    saveGlobalTemplates: async (templates) => {
        try {
            await setDoc(doc(db, COLLECTIONS.SYSTEM_CONFIG, 'certificate_templates'), {
                ...templates,
                last_updated: Timestamp.now()
            });
            return { success: true };
        } catch (error) {
            console.error('saveGlobalTemplates error:', error);
            return { success: false, error: error.message };
        }
    },

    /**
     * Update template ID khusus untuk satu kelas.
     */
    saveCustomTemplate: async (kodeBasis, customTemplateId) => {
        try {
            await updateDoc(doc(db, COLLECTIONS.CERT_CURRICULUM, kodeBasis), {
                customTemplateId: customTemplateId || null,
                last_updated: Timestamp.now()
            });
            return { success: true };
        } catch (error) {
            console.error('saveCustomTemplate error:', error);
            return { success: false, error: error.message };
        }
    },
};
