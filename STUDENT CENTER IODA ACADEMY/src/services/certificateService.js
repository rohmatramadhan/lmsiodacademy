import { db } from '../lib/firebase';
import { smartParseDate } from '../utils/helpers';
import {
    collection, getDocs, query, where, doc, getDoc, setDoc, updateDoc, Timestamp
} from 'firebase/firestore';

const COLLECTIONS = {
    REKAP: 'assessment_rekap_v2',
    CERT_CURRICULUM: 'cert_curriculum',
    CERTIFICATES: 'certificates',
    CURRICULUM: 'assessment',
};

// GAS Web App URL — replace with your deployed URL
const GAS_CERT_URL = 'https://script.google.com/macros/s/AKfycbzAu7HV3YOL-Nah6SW3g3aujpXaQhr0tEG9HuTvNb1VUDlGCRU6R1MgdmQBoqUVWKbZ/exec';

// PDF availability in days
const CERT_EXPIRY_DAYS = 10;

/**
 * Certificate Service — Student Center
 * 
 * Handles eligibility checks, score retrieval, and certificate claims.
 * Supports classes with AND without assessment.
 */
export const certificateService = {

    // ============================================================
    // 1. CHECK ELIGIBILITY
    // ============================================================
    /**
     * Check if user is eligible for a certificate type.
     * 
     * @param {Object} user - User object from useAuth (Kode_Basis, Kode_Kelas, Kode_Redeem, Program)
     * @param {'completion'|'competency'} type - Certificate type
     * @returns {Object} { eligible, reason, details }
     */
    checkEligibility: async (user, type) => {
        try {
            // 1. Fetch rekap scores
            const scores = await certificateService._fetchRekapScores(user);
            const hasAssessment = Object.keys(scores).length > 0;

            // 2. Fetch curriculum to know what quizzes exist
            const curriculum = await certificateService._fetchCurriculum(user.Kode_Basis);

            // 3. Fetch presence data (count and total)
            const presenceData = await certificateService._fetchPresenceData(user);

            if (type === 'completion') {
                return certificateService._checkCompletionEligibility(scores, curriculum, hasAssessment, user, presenceData);
            } else if (type === 'competency') {
                return certificateService._checkCompetencyEligibility(scores, curriculum, hasAssessment, user, presenceData);
            }

            return { eligible: false, reason: 'Tipe sertifikat tidak valid.' };
        } catch (error) {
            console.error('checkEligibility error:', error);
            return { eligible: false, reason: 'Gagal memeriksa kelayakan.' };
        }
    },

    // --- Completion Eligibility Dispatcher ---
    _checkCompletionEligibility: (scores, curriculum, hasAssessment, user, presenceData) => {
        const program = (user.Program || user.program || '').toUpperCase();
        const collection = (user._collection || '').toLowerCase();
        const isVL = program.includes('VIDEO') || collection === 'users_vl';

        const isBootcamp = program.includes('BOOTCAMP');

        // Check Feedback 1 (only for Bootcamp)
        if (isBootcamp && !user.feedback1_submitted) {
            return {
                eligible: false,
                reason: 'Belum memenuhi syarat:',
                details: { failures: ['Kamu belum mengisi Feedback Sesi 1 (Akses melalui halaman Materi sesi 1).'] }
            };
        }

        // SPECIAL CASE: VL tanpa assessment (Assessment menu hidden)
        // Use hasAssessmentAccess flag — same flag that controls Assessment menu visibility
        const classHasAssessment = user.hasAssessmentAccess !== false; // default true if undefined
        if (isVL && !classHasAssessment) {
            return certificateService._checkCompletionVLTimeBased(user);
        }

        // If curriculum is empty (non-VL, no cert requirements) → eligible
        if (curriculum.length === 0 && !hasAssessment) {
            const failures = [];
            
            // Tetap cek presensi walau tidak ada kurikulum jika bukan VL
            if (!isVL && presenceData.count < 1) {
                failures.push('Kamu belum pernah menghadiri Sesi Live Class / Offline.');
            }

            // TUGAS B: Validasi Kelayakan Berdasarkan Jadwal (Sesi Terakhir)
            if (!isVL && presenceData.lastSessionDate) {
                const now = new Date();
                const claimDate = new Date(presenceData.lastSessionDate);
                claimDate.setHours(23, 59, 59, 999); // Akhir hari dari tanggal sesi terakhir
                
                if (now < claimDate) {
                    const claimNextDay = new Date(claimDate);
                    claimNextDay.setDate(claimNextDay.getDate() + 1);
                    const dateStr = claimNextDay.toLocaleDateString('id-ID', { 
                        weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' 
                    });
                    failures.push(`Kelas belum selesai. Silakan klaim pada ${dateStr}.`);
                }
            }

            if (failures.length > 0) {
                return { eligible: false, reason: 'Belum memenuhi syarat:', details: { failures } };
            }

            return { eligible: true, reason: null, details: { hasAssessment: false } };
        }

        // Video Learning WITH assessment
        if (isVL) {
            return certificateService._checkCompletionVideoLearning(scores, curriculum);
        }

        // Standard Logic (WPB, Bootcamp)
        return certificateService._checkCompletionStandard(scores, presenceData);
    },

    // --- Completion: VL tanpa Assessment (Time-Based H+2) ---
    _checkCompletionVLTimeBased: (user) => {
        const tanggalRaw = user.Tanggal_Sesi_Terakhir || user.lastSessionDate
            || user.Tanggal_Daftar || user.registrationDate || null;

        if (!tanggalRaw) {
            return {
                eligible: false,
                reason: 'Belum memenuhi syarat:',
                details: { failures: ['Data tanggal belum tersedia. Hubungi admin.'] }
            };
        }

        // Parse date
        let deadlineDate;
        if (tanggalRaw?.toDate) {
            // Firestore Timestamp
            deadlineDate = new Date(tanggalRaw.toDate());
        } else if (tanggalRaw?.seconds) {
            deadlineDate = new Date(tanggalRaw.seconds * 1000);
        } else {
            deadlineDate = smartParseDate(tanggalRaw);
        }

        if (!deadlineDate || isNaN(deadlineDate.getTime())) {
            return {
                eligible: false,
                reason: 'Belum memenuhi syarat:',
                details: { failures: ['Format Tanggal Sesi Terakhir tidak valid. Hubungi admin.'] }
            };
        }

        // H+2 setelah Tanggal Sesi Terakhir
        deadlineDate.setDate(deadlineDate.getDate() + 2);
        deadlineDate.setHours(23, 59, 59, 999); // End of day

        const now = new Date();
        if (now < deadlineDate) {
            const diffMs = deadlineDate - now;
            const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
            const deadlineStr = deadlineDate.toLocaleDateString('id-ID', {
                day: 'numeric', month: 'long', year: 'numeric'
            });

            return {
                eligible: false,
                reason: 'Belum memenuhi syarat:',
                details: {
                    failures: [
                        `Sertifikat baru bisa diklaim setelah ${deadlineStr} (${diffDays} hari lagi).`
                    ]
                }
            };
        }

        // H+2 sudah lewat → eligible
        return { eligible: true, reason: null, details: { hasAssessment: false, timeBased: true } };
    },

    // --- Completion: Standard (WPB & Bootcamp) ---
    // Rule: Pretest (Attempted), Posttest (>= 70), Presence (>= min)
    _checkCompletionStandard: (scores, presenceData) => {
        const failures = [];

        // Check Pretest: Must be attempted
        const preKeys = Object.keys(scores).filter(k => k.toLowerCase().includes('pretest'));
        if (preKeys.length === 0) {
            failures.push('Pretest belum dikerjakan.');
        }

        // Check Posttest: >= 70
        const postKeys = Object.keys(scores).filter(k => k.toLowerCase().includes('posttest') || k.toLowerCase().includes('postest'));
        if (postKeys.length === 0) {
            failures.push('Posttest belum dikerjakan.');
        } else {
            const postScore = Math.max(...postKeys.map(k => scores[k]?.score || 0));
            if (postScore < 70) failures.push(`Nilai Posttest: ${postScore} (minimum 70).`);
        }

        // Check Attendance (Untuk Penyelesaian cukup minimal 1 kali hadir)
        if (presenceData.count < 1) {
            failures.push('Kamu belum pernah menghadiri Sesi Kelas (Presensi masih 0).');
        }

        // TUGAS B: Validasi Kelayakan Berdasarkan Jadwal (Sesi Terakhir)
        if (presenceData.lastSessionDate) {
            const now = new Date();
            const claimDate = new Date(presenceData.lastSessionDate);
            claimDate.setHours(23, 59, 59, 999); // Akhir hari dari tanggal sesi terakhir
            
            if (now < claimDate) {
                const claimNextDay = new Date(claimDate);
                claimNextDay.setDate(claimNextDay.getDate() + 1);
                const dateStr = claimNextDay.toLocaleDateString('id-ID', { 
                    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' 
                });
                failures.push(`Kelas belum selesai. Silakan klaim pada ${dateStr}.`);
            }
        }

        if (failures.length > 0) {
            return { eligible: false, reason: 'Belum memenuhi syarat:', details: { failures } };
        }
        return { eligible: true, reason: null };
    },

    // --- Completion: Video Learning ---
    // Rule: Pretest (Attempted), All Quizzes (>= 70), Posttest (>= 70)
    _checkCompletionVideoLearning: (scores, curriculum) => {
        const failures = [];

        // Check Pretest: Must be attempted
        const preKeys = Object.keys(scores).filter(k => k.toLowerCase().includes('pretest'));
        if (preKeys.length === 0) {
            failures.push('Pretest belum dikerjakan.');
        }

        // Check Posttest: >= 70
        const postKeys = Object.keys(scores).filter(k => k.toLowerCase().includes('posttest') || k.toLowerCase().includes('postest'));
        if (postKeys.length === 0) {
            failures.push('Posttest belum dikerjakan.');
        } else {
            const postScore = Math.max(...postKeys.map(k => scores[k]?.score || 0));
            if (postScore < 70) failures.push(`Nilai Posttest: ${postScore} (minimum 70).`);
        }

        // Check all Knowledge & Skill quizzes: >= 70
        const quizItems = curriculum.filter(item => {
            const tipe = (item.Tipe || item.type || '').toLowerCase();
            return !tipe.includes('pretest') && !tipe.includes('posttest');
        });

        quizItems.forEach(item => {
            const id = (item.ID_Kompetensi || item.id || '').replace(/\s+/g, '');
            const tipe = (item.Tipe || item.type || '').replace(/\s+/g, '');
            const key = `${id}_${tipe}`;

            const scoreData = scores[key];
            if (!scoreData) {
                failures.push(`${item.Topik || item.title || id} (${tipe}) belum dikerjakan.`);
            } else if (scoreData.score < 70) {
                failures.push(`${item.Topik || item.title || id} (${tipe}): ${scoreData.score} (minimum 70).`);
            }
        });

        if (failures.length > 0) {
            return { eligible: false, reason: 'Belum memenuhi syarat:', details: { failures } };
        }
        return { eligible: true, reason: null };
    },

    // --- Competency Eligibility (Bootcamp Only) ---
    _checkCompetencyEligibility: (scores, curriculum, hasAssessment, user, presenceData) => {
        // Competency only for Bootcamp
        const program = (user.Program || user.program || '').toUpperCase();
        if (!program.includes('BOOTCAMP')) {
            return { eligible: false, reason: 'Sertifikat kompetensi hanya tersedia untuk program Bootcamp.' };
        }

        if (curriculum.length === 0) {
            return { eligible: false, reason: 'Tidak ada data assessment untuk kelas ini.' };
        }

        // REMOVED generic !hasAssessment check to allow detailed failure reporting 
        // Logic below will naturally fail with specific reasons (e.g. "Pretest belum dikerjakan")

        // Bootcamp Competency Rule: Same as VL Completion + Attendance
        // Rule: Pretest (Attempted), All Quizzes (>= 70), Posttest (>= 70), Presence (>= min)
        const minPresence = certificateService._getMinAttendance(presenceData.total);
        const res = certificateService._checkCompletionVideoLearning(scores, curriculum);
        
        if (presenceData.count < minPresence) {
            res.eligible = false;
            res.reason = 'Belum memenuhi syarat:';
            if (!res.details) res.details = { failures: [] };
            if (!res.details.failures) res.details.failures = [];
            res.details.failures.push(`Kehadiran Kelas kurang (Saat ini: ${presenceData.count}, Minimal: ${minPresence} dari ${presenceData.total} sesi).`);
        }

        if (!user.feedback1_submitted) {
            res.eligible = false;
            res.reason = 'Belum memenuhi syarat:';
            if (!res.details) res.details = { failures: [] };
            if (!res.details.failures) res.details.failures = [];
            res.details.failures.push('Kamu belum mengisi Feedback Sesi 1 (Akses melalui halaman Materi sesi 1).');
        }

        // TUGAS B: Validasi Kelayakan Berdasarkan Jadwal (Sesi Terakhir)
        if (presenceData.lastSessionDate) {
            const now = new Date();
            const claimDate = new Date(presenceData.lastSessionDate);
            claimDate.setHours(23, 59, 59, 999); // Akhir hari dari tanggal sesi terakhir
            
            if (now < claimDate) {
                res.eligible = false;
                res.reason = 'Belum memenuhi syarat:';
                if (!res.details) res.details = { failures: [] };
                if (!res.details.failures) res.details.failures = [];
                
                const claimNextDay = new Date(claimDate);
                claimNextDay.setDate(claimNextDay.getDate() + 1);
                const dateStr = claimNextDay.toLocaleDateString('id-ID', { 
                    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' 
                });
                
                res.details.failures.push(`Kelas belum selesai. Silakan klaim pada ${dateStr}.`);
            }
        }
        
        return res;
    },

    // ============================================================
    // 2. GET DATA HELPER
    // ============================================================
    _getMinAttendance: (total) => {
        const table = { 1:1, 2:2, 3:2, 4:3, 5:3, 6:5, 7:5, 8:6, 9:7, 10:8, 11:8, 12:9, 13:10, 14:11, 15:12 };
        if (!total || total === 0) return 1; // Default minimal 1 hadir jika total sesi 0 (belum di set)
        return table[total] ?? Math.ceil(total * 0.75);
    },

    _fetchPresenceData: async (user) => {
        const programStr = (user?.Program || '').toLowerCase();
        // VL doesn't have presence
        if (programStr.includes('video') || user._collection === 'users_vl') return { count: 0, total: 0 };

        const classCodeParam = user.classCode || user.Kode_Kelas;
        if (!classCodeParam) return { count: 0, total: 0 };

        try {
            // Fetch total sessions from schedule
            const colNameJadwal = programStr.includes('wpb') ? 'Jadwal_WPB' : 'Jadwal_Bootcamp';
            const qJadwal = query(collection(db, colNameJadwal), where("Kode_Kelas", "==", classCodeParam));
            const snapJadwal = await getDocs(qJadwal);
            let totalSesi = 0;
            let lastSessionDate = null;
            if (!snapJadwal.empty) {
                const scheduleData = snapJadwal.docs[0].data();
                // Usually Total_Sesi or sessions.length
                totalSesi = scheduleData.Total_Sesi || (scheduleData.sessions ? scheduleData.sessions.length : 0);
                
                // Cari tanggal sesi terakhir untuk memblokir siswa yang mencoba klaim sebelum kelas berakhir
                if (scheduleData.sessions && Array.isArray(scheduleData.sessions)) {
                     const validSessions = scheduleData.sessions.filter(s => s.tanggal);
                     if (validSessions.length > 0) {
                         const lastSesi = validSessions[validSessions.length - 1]; // Elemen terakhir
                         lastSessionDate = smartParseDate(lastSesi.tanggal); // Menghasilkan Date object
                     }
                }
            }

            // Fetch presence
            const docId = `${user.Kode_Basis}_${classCodeParam}`;
            const colNamePresensi = programStr.includes('wpb') ? 'presensi_wpb' : 'presensi_bootcamp';
            const presensiRef = doc(db, colNamePresensi, docId);
            const snapPresensi = await getDoc(presensiRef);
            
            let count = 0;
            if (snapPresensi.exists()) {
                const data = snapPresensi.data();
                if (data.sessions) {
                    Object.values(data.sessions).forEach(sesi => {
                        if (sesi.attendees && Array.isArray(sesi.attendees)) {
                            if (sesi.attendees.some(a => a.Kode_Redeem === user.Kode_Redeem)) {
                                count++;
                            }
                        }
                    });
                }
            }

            return { count, total: totalSesi, lastSessionDate };
        } catch (error) {
            console.error('_fetchPresenceData error:', error);
            return { count: 0, total: 0 };
        }
    },

    // ============================================================
    // 2. GET SCORES FROM LINKED QUIZZES
    // ============================================================
    /**
     * Get scores mapped to cert_curriculum competencies via linked_quizzes.
     * 
     * @param {Object} user - User object
     * @param {Object} certCurriculum - Data from cert_curriculum collection
     * @returns {Array} competencies with scores attached
     */
    getScoresFromLinkedQuizzes: async (user) => {
        try {
            const [scores, certData] = await Promise.all([
                certificateService._fetchRekapScores(user),
                certificateService.getCertCurriculum(user.Kode_Basis),
            ]);

            if (!certData?.items) return [];

            return certData.items.map(comp => {
                const quizScores = (comp.linked_quizzes || []).map(q => {
                    const id = (q.id_kompetensi || '').replace(/\s+/g, '');
                    const tipe = (q.tipe || '').replace(/\s+/g, '');
                    const key = `${id}_${tipe}`;
                    const scoreData = scores[key];
                    return {
                        ...q,
                        score: scoreData?.score ?? null,
                        status: scoreData?.status ?? null,
                    };
                });

                return {
                    nama_kompetensi: comp.nama_kompetensi,
                    topiks: comp.topiks || [],
                    linked_quizzes: quizScores,
                    hasScores: quizScores.some(q => q.score !== null),
                };
            });
        } catch (error) {
            console.error('getScoresFromLinkedQuizzes error:', error);
            return [];
        }
    },

    // ============================================================
    // 3. GET CERT CURRICULUM
    // ============================================================
    getCertCurriculum: async (kodeBasis) => {
        try {
            const docRef = doc(db, COLLECTIONS.CERT_CURRICULUM, kodeBasis);
            const docSnap = await getDoc(docRef);
            if (!docSnap.exists()) return null;
            
            const data = docSnap.data();
            
            // Versioning support: Pick the active version's items
            if (data.versions && data.versions.length > 0) {
                let active = data.versions.find(v => v.versionId === data.activeVersionId);
                if (!active) active = data.versions[0]; // fallback to first version
                
                // Return in a format compatible with existing code (items at root)
                return {
                    ...data,
                    items: active.items || []
                };
            }
            
            // Fallback for legacy format (already has items at root)
            return data;
        } catch (error) {
            console.error('getCertCurriculum error:', error);
            return null;
        }
    },

    // ============================================================
    // 4. GET CERTIFICATE STATUS
    // ============================================================
    /**
     * Check if user already claimed a certificate.
     * @returns {Object} { completion: certData|null, competency: certData|null }
     */
    getCertificateStatus: async (user) => {
        try {
            const cleanRedeem = String(user.Kode_Redeem || '').trim();
            const basis = user.Kode_Basis || '';

            const q = query(
                collection(db, COLLECTIONS.CERTIFICATES),
                where('kode_redeem', '==', cleanRedeem),
                where('kode_basis', '==', basis)
            );
            const snap = await getDocs(q);

            const result = { completion: null, competency: null };
            snap.docs.forEach(d => {
                const data = { id: d.id, ...d.data() };
                if (data.type === 'completion') result.completion = data;
                if (data.type === 'competency') result.competency = data;
            });

            return result;
        } catch (error) {
            console.error('getCertificateStatus error:', error);
            return { completion: null, competency: null };
        }
    },

    // ============================================================
    // 5. CLAIM CERTIFICATE
    // ============================================================
    /**
     * Claim a certificate: save to Firestore + trigger GAS for PDF generation.
     * 
     * @param {Object} user
     * @param {'completion'|'competency'} type
     * @param {string} displayName - Name to show on certificate
     * @returns {Object} { success, credentialCode, certData }
     */
    claimCertificate: async (user, type, displayName) => {
        try {
            // Generate credential code
            const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
            const random = Math.random().toString(36).substring(2, 7).toUpperCase();
            const kelas = user.Kode_Kelas || user.Kode_Basis;
            const credentialCode = `${kelas}-${dateStr}-${random}`;

            // Build cert data
            // Build cert data
            const certData = {
                kode_redeem: String(user.Kode_Redeem || '').trim(),
                name: displayName,
                type,
                kode_basis: user.Kode_Basis || '',
                kode_kelas: user.Kode_Kelas || '',
                program: user._collection || 'users', // For admin filtering
                nama_kelas_sertif: user.Nama_Kelas_Sertif || user.Nama_Kelas || user.className || '', // 3-level fallback

                credential_code: credentialCode,
                claimed_at: Timestamp.now(),
                status: 'pending', // Will be updated to 'generated' after GAS creates PDF

                // Required for Verification Page
                user_id: user.id || user.uid || '',
                user_email: user.Email || '',
                program_start_date: user.Tanggal_Daftar || user.created_at || new Date().toISOString(), // First class date
            };

            // Attach scores (Both for Completion and Competency since both now have second page)
            const competenciesWithScores = await certificateService.getScoresFromLinkedQuizzes(user);

            // Get pre/post scores
            const scores = await certificateService._fetchRekapScores(user);
            const preKeys = Object.keys(scores).filter(k => k.toLowerCase().includes('pretest'));
            const postKeys = Object.keys(scores).filter(k => k.toLowerCase().includes('posttest') || k.toLowerCase().includes('postest'));

            const preScore = preKeys.length > 0 ? Math.max(...preKeys.map(k => scores[k]?.score || 0)) : null;
            const postScore = postKeys.length > 0 ? Math.max(...postKeys.map(k => scores[k]?.score || 0)) : null;

            // Generate Capaian Teks (Sertifikat Penyelesaian)
            const capaian_teks = competenciesWithScores
                .map((comp, idx) => {
                    let text = `${idx + 1}. ${comp.nama_kompetensi || '-'}`;
                    if (comp.topiks && comp.topiks.length > 0) {
                        const topikLines = [];
                        comp.topiks.forEach((t, ti) => {
                            const topikLine = typeof t === 'string'
                                ? `    •  ${t}`
                                : `    •  ${t.topik || '-'}`;

                            const hasSubTopik = t.sub_topik && typeof t.sub_topik === 'string' && t.sub_topik.trim();

                            if (hasSubTopik) {
                                const subLines = t.sub_topik
                                    .split(/;\s*/)
                                    .filter(s => s.trim())
                                    .map(s => `         ↳  ${s.trim()}`)
                                    .join('\n');
                                
                                // Cek apakah ada topik berikutnya
                                const hasNextTopik = ti < comp.topiks.length - 1;
                                // Tambah baris kosong setelah sub-topik jika ada topik berikutnya
                                topikLines.push(subLines ? `${topikLine}\n${subLines}${hasNextTopik ? '\n' : ''}` : topikLine);
                            } else {
                                topikLines.push(topikLine);
                            }
                        });
                        text += `\n${topikLines.join('\n')}`;
                    }
                    return text;
                })
                .join('\n\n');

            // Generate Competency Table (Sertifikat Kompetensi / Sertifikat Penyelesaian)
            let totalKnow = 0;
            let totalSkill = 0;
            let validKnow = 0;
            let validSkill = 0;

            const competency_table = competenciesWithScores.map(comp => {
                const knowQ = comp.linked_quizzes.find(q => (q.tipe || '').toLowerCase() === 'knowledge');
                const skillQ = comp.linked_quizzes.find(q => (q.tipe || '').toLowerCase() === 'skill');
                
                const know = knowQ?.score !== null && knowQ?.score !== undefined ? knowQ.score : 0;
                const skill = skillQ?.score !== null && skillQ?.score !== undefined ? skillQ.score : 0;
                
                if (knowQ?.score !== null && knowQ?.score !== undefined) { totalKnow += know; validKnow++; }
                if (skillQ?.score !== null && skillQ?.score !== undefined) { totalSkill += skill; validSkill++; }

                const status = (know >= 70 && skill >= 70) ? 'Kompeten' : 'Belum Kompeten';

                return {
                    nama: comp.nama_kompetensi || '-',
                    know: know,
                    skill: skill,
                    status: status
                };
            });

            const avgKnow = validKnow > 0 ? Math.round(totalKnow / validKnow) : 0;
            const avgSkill = validSkill > 0 ? Math.round(totalSkill / validSkill) : 0;
            const avgStatus = (avgKnow >= 70 && avgSkill >= 70) ? 'Kompeten' : 'Belum Kompeten';
            const postStatus = ((postScore || 0) >= 70) ? 'Kompeten' : 'Belum Kompeten';

            certData.scores = {
                pretest: preScore,
                postest: postScore,
                competencies: competenciesWithScores,
            };

            certData.capaian_teks = capaian_teks;
            certData.competency_table = competency_table;
            certData.average_know = avgKnow;
            certData.average_skill = avgSkill;
            certData.average_status = avgStatus;
            certData.posttest_score = postScore || 0;
            certData.posttest_status = postStatus;

            // Save to Firestore
            const docRef = doc(db, COLLECTIONS.CERTIFICATES, credentialCode);
            await setDoc(docRef, certData);

            return { success: true, credentialCode, certData };
        } catch (error) {
            console.error('claimCertificate error:', error);
            return { success: false, error: error.message };
        }
    },

    // ============================================================
    // 6. DOWNLOAD CERTIFICATE
    // ============================================================
    downloadCertificate: async (certData) => {
        // Check if expired
        if (certificateService.isExpired(certData)) {
            return { success: false, expired: true, error: 'PDF sudah kedaluwarsa. Silakan generate ulang.' };
        }
        // Direct download PDF via Drive
        if (certData.file_id) {
            const downloadUrl = `https://drive.google.com/uc?export=download&id=${certData.file_id}`;
            const a = document.createElement('a');
            a.href = downloadUrl;
            a.target = '_blank';
            a.click();
            return { success: true };
        }
        // Fallback: open file_url
        if (certData.file_url) {
            window.open(certData.file_url, '_blank');
            return { success: true };
        }
        return { success: false, error: 'PDF belum tersedia. Coba lagi nanti.' };
    },

    // ============================================================
    // 7. GENERATE PDF (call GAS Web App)
    // ============================================================
    /**
     * Trigger GAS to generate certificate PDF.
     * Sends cert data → GAS generates PDF → saves to Drive → returns file_url.
     * Then updates Firestore with file_url, file_id, generated_at.
     */
    generatePDF: async (certData) => {
        if (GAS_CERT_URL.startsWith('GANTI_')) {
            return { success: false, error: 'GAS URL belum dikonfigurasi.' };
        }

        try {
            // Determine Template ID
            let templateId = certData.customTemplateId;
            
            if (!templateId) {
                // Fetch global defaults from Firestore
                const globalSnap = await getDoc(doc(db, 'system_config', 'certificate_templates'));
                if (globalSnap.exists()) {
                    const globalTemplates = globalSnap.data();
                    const programKey = certData.program; // e.g. 'users_bootcamp'
                    const type = certData.type; // 'completion' or 'competency'
                    templateId = globalTemplates[programKey]?.[type];
                }
            }

            // Convert Firestore Timestamp to epoch ms for GAS
            const claimedAt = certData.claimed_at?.toDate
                ? certData.claimed_at.toDate().getTime()
                : certData.claimed_at?.seconds
                    ? certData.claimed_at.seconds * 1000
                    : Date.now();

            const payload = {
                action: 'generate_certificate',
                data: {
                    template_id: templateId || null, // Send explicit template ID if found
                    credential_code: certData.credential_code,
                    name: certData.name,
                    type: certData.type,
                    program: certData.program,
                    kode_basis: certData.kode_basis,
                    kode_kelas: certData.kode_kelas,
                    nama_kelas_sertif: certData.nama_kelas_sertif || certData.kode_kelas || '', // Add TITLE (with fallback)
                    claimed_at: claimedAt,
                    scores: certData.scores || null,
                    capaian_teks: certData.capaian_teks || '',
                    competency_table: certData.competency_table || [],
                    average_know: certData.average_know || 0,
                    average_skill: certData.average_skill || 0,
                    average_status: certData.average_status || 'Belum Kompeten',
                    posttest_score: certData.posttest_score || 0,
                    posttest_status: certData.posttest_status || 'Belum Kompeten',
                    base_url: `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, '')}`, // Send full base URL (origin + path) for QR generation
                },
            };

            const response = await fetch(GAS_CERT_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain' },
                body: JSON.stringify(payload),
                redirect: 'follow',
            });

            const result = await response.json();

            if (result.status !== 'success') {
                return { success: false, error: result.message || 'GAS error.' };
            }

            // Update Firestore with file info
            const docRef = doc(db, COLLECTIONS.CERTIFICATES, certData.credential_code);
            await updateDoc(docRef, {
                status: 'generated',
                file_url: result.file_url,
                file_id: result.file_id,
                generated_at: Timestamp.now(),
            });

            return {
                success: true,
                file_url: result.file_url,
                file_id: result.file_id,
            };
        } catch (error) {
            console.error('generatePDF error:', error);
            return { success: false, error: 'Gagal generate PDF: ' + error.message };
        }
    },

    // ============================================================
    // 8. CHECK IF PDF IS EXPIRED (> 10 DAYS)
    // ============================================================
    isExpired: (certData) => {
        if (!certData.generated_at) return false;
        const generatedAt = certData.generated_at?.toDate
            ? certData.generated_at.toDate()
            : certData.generated_at?.seconds
                ? new Date(certData.generated_at.seconds * 1000)
                : null;
        if (!generatedAt) return false;

        const now = new Date();
        const diffDays = (now.getTime() - generatedAt.getTime()) / (1000 * 60 * 60 * 24);
        return diffDays > CERT_EXPIRY_DAYS;
    },

    /**
     * Get remaining days before PDF expires.
     * @returns {number|null} Days remaining, or null if not generated.
     */
    getRemainingDays: (certData) => {
        if (!certData.generated_at) return null;
        const generatedAt = certData.generated_at?.toDate
            ? certData.generated_at.toDate()
            : certData.generated_at?.seconds
                ? new Date(certData.generated_at.seconds * 1000)
                : null;
        if (!generatedAt) return null;

        const now = new Date();
        const diffDays = (now.getTime() - generatedAt.getTime()) / (1000 * 60 * 60 * 24);
        return Math.max(0, Math.ceil(CERT_EXPIRY_DAYS - diffDays));
    },

    // ============================================================
    // PRIVATE HELPERS
    // ============================================================

    /**
     * Fetch rekap scores using hybrid strategy (same as assessmentService.proceedLogin)
     */
    _fetchRekapScores: async (user) => {
        const cleanRedeem = String(user.Kode_Redeem || '').trim();
        if (!cleanRedeem) return {};

        const fetches = [];

        // A. Query by kode_redeem
        const qRekap = query(
            collection(db, COLLECTIONS.REKAP),
            where('kode_redeem', '==', cleanRedeem)
        );
        fetches.push(getDocs(qRekap).then(snap => snap.docs.map(d => d.data())));

        // B. Direct ID: Basis_Redeem
        if (user.Kode_Basis) {
            const idBasis = `${user.Kode_Basis}_${cleanRedeem}`.replace(/\s+/g, '_');
            fetches.push(getDoc(doc(db, COLLECTIONS.REKAP, idBasis)).then(s => s.exists() ? [s.data()] : []));
        }

        // C. Direct ID: Kelas_Redeem
        const kelas = user.Kode_Kelas || user.kode_kelas;
        if (kelas && kelas !== '-' && kelas !== user.Kode_Basis) {
            const idKelas = `${kelas}_${cleanRedeem}`.replace(/\s+/g, '_');
            fetches.push(getDoc(doc(db, COLLECTIONS.REKAP, idKelas)).then(s => s.exists() ? [s.data()] : []));
        }

        const results = await Promise.all(fetches);
        let merged = {};
        results.flat().forEach(data => {
            const scores = data.scores || {};
            merged = { ...merged, ...scores };
        });

        return merged;
    },

    /**
     * Fetch curriculum items from curriculum_v2
     */
    _fetchCurriculum: async (kodeBasis) => {
        if (!kodeBasis) return [];
        try {
            const docRef = doc(db, COLLECTIONS.CURRICULUM, kodeBasis);
            const docSnap = await getDoc(docRef);
            if (!docSnap.exists()) return [];
            
            const data = docSnap.data();
            const roadmap = data.roadmap || data.items || [];
            
            // Map to legacy format
            return roadmap.map(item => ({
                ID_Kompetensi: item.id_kompetensi || item.ID_Kompetensi || '',
                Topik: item.nama_kompetensi || item.Topik || '',
                Tipe: item.tipe || item.Tipe || '',
                KKM: item.kkm ?? item.KKM ?? 75,
                Urut: item.urutan ?? item.Urutan ?? 0,
                quizRef: item.quizRef || ''
            }));
        } catch (error) {
            console.error('_fetchCurriculum error:', error);
            return [];
        }
    },
};
