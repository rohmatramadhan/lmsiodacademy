import { db } from '../lib/firebase';
import { collection, query, where, getDocs, doc, getDoc, addDoc, updateDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { getProjectScheduleStatus } from './projectScheduleService';

/**
 * PROJECT SERVICE
 * "Jembatan Data" untuk fitur Project.
 * Menangani logika aturan main (business rules) agar frontend tetap ringan.
 */

const COLLECTION_PROJECTS = 'projects';
const COLLECTION_SUBMISSIONS = 'submissions';
const COLLECTION_CLASSES = 'classes';
const COLLECTION_USERS = 'users';

// URL Deployment Web App Google Apps Script
const GAS_API_URL = "https://script.google.com/macros/s/AKfycbxVEJn3Mkpyh5ulYxjOKtIIWsN4n06Qo7P_0cVEFVyY-AQOmrfCxdppcNwHwC1e4K8y/exec";

// Helper: Convert File to Base64
const fileToBase64 = (file) => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = () => {
            // Remove data:image/png;base64, prefix
            const base64String = reader.result.split(',')[1];
            resolve(base64String);
        };
        reader.onerror = (error) => reject(error);
    });
};

export const projectService = {

    /**
     * 0. UPLOAD FILE TO DRIVE (via GAS)
     * Mengupload file fisik ke Google Drive Admin melalui perantara GAS.
     */
    uploadProjectFile: async (file, user, fileIdToDelete = null) => {
        try {
            if (!GAS_API_URL || GAS_API_URL.includes("PLACEHOLDER")) {
                throw new Error("Sistem Upload belum dikonfigurasi.");
            }

            // 1. Jika ada request hapus file lama (Resubmit)
            if (fileIdToDelete) {
                try {
                    // Gunakan mode no-cors untuk delete karena kita tidak butuh response body
                    // dan ini sering kena CORS issue kalau GAS redirect
                    await fetch(GAS_API_URL, {
                        method: "POST",
                        mode: 'no-cors',
                        headers: { "Content-Type": "text/plain" },
                        body: JSON.stringify({
                            action: 'delete',
                            fileId: fileIdToDelete
                        })
                    });
                } catch (e) {
                    console.warn("Gagal hapus file lama di Drive (Non-Critical):", e);
                }
            }

            // 2. Upload File Baru
            const base64Content = await fileToBase64(file);
            const payload = {
                filename: file.name,
                mimeType: file.type,
                file: base64Content,
                userName: user.name,
                userEmail: user.email
            };

            const response = await fetch(GAS_API_URL, {
                method: "POST",
                headers: { "Content-Type": "text/plain" }, // PENTING: Cegah Preflight OPTIONS
                body: JSON.stringify(payload)
            });

            const result = await response.json();
            console.log("GAS Response:", result); // Debugging

            if (!result.success && result.status !== 'success') {
                throw new Error(result.message || "Gagal mengupload ke Google Drive.");
            }

            // Fallback: Jika GAS lupa balikin URL tapi ada ID
            let finalUrl = result.fileUrl || result.url;
            const finalId = result.fileId;

            if (!finalUrl && finalId) {
                finalUrl = `https://drive.google.com/file/d/${finalId}/view?usp=sharing`;
            }

            return {
                url: finalUrl,
                fileId: finalId || null
            };

        } catch (error) {
            console.error("Upload Service Error:", error);
            throw error;
        }
    },

    /**
     * 1. GET ALL PROJECTS (Peserta)
     * Mengambil daftar project berdasarkan Basis siswa.
     */
    /**
     * 1. GET ALL PROJECTS (V2 - Optimized Grouping)
     * Mengambil daftar project berdasarkan Basis siswa dari One-Doc structure.
     */
    getProjects: async (user) => {
        try {
            // A. FETCH PROJECTS MASTER (V2)
            let basisId = user.Kode_Basis || user.basis || "";
            if (!basisId) throw new Error("Data user tidak lengkap (basis kosong).");

            basisId = basisId.replace(/\s+/g, '_');
            const docRef = doc(db, 'projects_v2', basisId);
            const docSnap = await getDoc(docRef);

            let projects = [];
            if (docSnap.exists()) {
                const data = docSnap.data();
                projects = (data.projects_list || []).map(item => ({
                    ...item,
                    id: item.id,
                    judul: item.title,
                    kompetensi: item.kompetensi,
                    level: item.level,
                    urutan: Number(item.order) || 999,
                    link_project: item.link,
                    has_competency: item.has_competency
                }));
            } else {
                console.warn(`Project V2 not found for basis: ${basisId}`);
                return [];
            }

            // B. FETCH SUBMISSION STATUS via REKAP V2 (Shadow Copy Strategy)
            // Hybrid Fetch: Query + Direct ID (Basis/Kelas)
            const cleanRedeem = String(user.redeemCode || "").trim();
            const rekapRef = collection(db, 'assessment_rekap_v2');
            const fetches = [];

            // 1. Query
            const qRekap = query(rekapRef, where("kode_redeem", "==", cleanRedeem));
            fetches.push(getDocs(qRekap).then(snap => snap.docs.map(d => d.data())));

            // 2. Direct ID (Basis)
            const idBasis = `${basisId}_${cleanRedeem}`.replace(/\s+/g, '_');
            fetches.push(getDoc(doc(db, 'assessment_rekap_v2', idBasis)).then(s => s.exists() ? [s.data()] : []));

            // 3. Direct ID (Kelas)
            const userKelas = user.classCode || user.kode_kelas || user.Kode_Kelas;
            if (userKelas && userKelas !== "-" && userKelas !== basisId) {
                const idKelas = `${userKelas.replace(/\s+/g, '_')}_${cleanRedeem}`.replace(/\s+/g, '_');
                fetches.push(getDoc(doc(db, 'assessment_rekap_v2', idKelas)).then(s => s.exists() ? [s.data()] : []));
            }

            const results = await Promise.all(fetches);
            let rekapScores = {};
            results.flat().forEach(data => {
                const scores = data.scores || {};
                rekapScores = { ...rekapScores, ...scores };
            });

            // console.log("DEBUG SHADOW COPY:", rekapScores); // DIAGNOSIS


            // C. MERGE PROJECTS + STATUS
            const mergedProjects = projects.map(p => {
                // Status is stored in scores map with key = project.id
                const statusData = rekapScores[p.id];

                // Map rekap data to "UserSubmissions" format expected by UI
                const myStatus = statusData ? {
                    status: statusData.status || 'pending',
                    score: statusData.score || 0,
                    linkUrl: statusData.link || '',
                    submittedAt: statusData.submittedAt || null,
                    attempt: statusData.attempt || 1,
                    feedback: statusData.feedback || ''
                } : null;

                return { ...p, myStatus };
            });

            // Filter & Sort
            return mergedProjects.sort((a, b) => a.urutan - b.urutan);

        } catch (error) {
            console.error("Error fetching projects V2:", error);
            return [];
        }
    },

    /**
     * 2. GET PROJECT DETAIL
     * Ambil satu project lengkap dengan submission user.
     */
    /**
     * 2. GET PROJECT DETAIL (Hybrid V2/V1)
     * Ambil satu project lengkap dengan submission user.
     * Support V2 (Array in Basis Doc) & V1 (Single Doc).
     */
    getProjectDetail: async (projectId, user) => {
        try {
            let project = null;

            // --- STRATEGY A: TRY V2 (Optimal) ---
            if (user && (user.Kode_Basis || user.basis)) {
                let basisId = (user.Kode_Basis || user.basis).replace(/\s+/g, '_');
                const v2Ref = doc(db, 'projects_v2', basisId);
                const v2Snap = await getDoc(v2Ref);

                if (v2Snap.exists()) {
                    const data = v2Snap.data();
                    const list = data.projects_list || [];
                    const found = list.find(p => p.id === projectId);

                    if (found) {
                        project = {
                            ...found, // Spread all properties
                            id: found.id,
                            judul: found.title,
                            kompetensi: found.kompetensi,
                            level: found.level,
                            urutan: Number(found.order) || 999,
                            link_project: found.link,
                            basis: basisId,
                            has_competency: found.has_competency
                            // Add extra fields if V2 stores them
                        };
                    }
                }
            }

            // --- STRATEGY B: FALLBACK TO V1 (Legacy) ---
            if (!project) {
                const docRef = doc(db, COLLECTION_PROJECTS, projectId);
                const docSnap = await getDoc(docRef);

                if (docSnap.exists()) {
                    const rawData = docSnap.data();
                    project = {
                        id: docSnap.id,
                        ...rawData,
                        judul: rawData.Judul || rawData.judul,
                        kompetensi: rawData.Nama_Kompetensi || rawData.kompetensi,
                        level: rawData.Level || rawData.level || 'Mudah',
                        urutan: rawData.Urutan || rawData.urutan || 99,
                        link_project: rawData['Link Project'] || rawData.link_project,
                        basis: rawData.Kode_Basis || rawData.basis
                    };
                }
            }

            if (!project) return null; // Not found in V2 or V1

            // --- FETCH SUBMISSION ---
            // Ambil submission terakhir user untuk project ini
            const subQ = query(
                collection(db, COLLECTION_SUBMISSIONS),
                where('kodeRedeem', '==', user.redeemCode),
                where('projectId', '==', projectId)
            );
            const subSnap = await getDocs(subQ);

            let latestSubmission = null;
            subSnap.forEach(doc => {
                const data = { id: doc.id, ...doc.data() };
                if (!latestSubmission || data.attempt > latestSubmission.attempt) {
                    latestSubmission = data;
                }
            });

            return { project, submission: latestSubmission };
        } catch (error) {
            console.error("Error getting detail:", error);
            throw error;
        }
    },

    // Helper: Hitung Used Quota (Dynamic)
    getUsedQuota: async (user) => {
        try {
            const cleanRedeem = String(user.redeemCode || "").trim();

            // Prioritize Class > Basis for ID
            const fetches = [];
            const idBasis = `${(user.Kode_Basis || user.basis || 'BLG').replace(/\s+/g, '_')}_${cleanRedeem}`.replace(/\s+/g, '_');
            fetches.push(getDoc(doc(db, 'assessment_rekap_v2', idBasis)).then(s => s.exists() ? s.data().scores : {}));

            const userKelas = user.classCode || user.kode_kelas || user.Kode_Kelas;
            if (userKelas && userKelas !== "-" && userKelas !== user.basis) {
                const idKelas = `${userKelas.replace(/\s+/g, '_')}_${cleanRedeem}`.replace(/\s+/g, '_');
                fetches.push(getDoc(doc(db, 'assessment_rekap_v2', idKelas)).then(s => s.exists() ? s.data().scores : {}));
            }

            const results = await Promise.all(fetches);

            /* 
            console.group("DEBUG DYNAMIC QUOTA");
            console.log("IDs Checked:", fetches.length, "BasisID:", idBasis);

            let uniqueProjects = new Set();
            results.forEach((scores, idx) => {
                // console.log(`Checking Source #${idx}:`, scores);
                if (!scores) return;
                Object.keys(scores).forEach(pid => {
                    const item = scores[pid];
                    if (item.type === 'project' || !item.type) {
                        uniqueProjects.add(pid);
                        // console.log(`=> Found Used Project: ${pid} (${item.status})`);
                    }
                });
            });
            console.log("Total Used:", uniqueProjects.size);
            console.groupEnd();
            */

            let uniqueProjects = new Set();
            results.forEach(scores => {
                if (!scores) return;
                Object.keys(scores).forEach(pid => {
                    const item = scores[pid];
                    // FIX: Hanya hitung item dengan type === 'project' secara eksplisit
                    // Sebelumnya: !item.type juga dihitung, menyebabkan assessment lama ikut terhitung
                    if (item.type === 'project') {
                        uniqueProjects.add(pid);
                    }
                });
            });

            return uniqueProjects.size;
        } catch (e) {
            console.error("Error calculating quota:", e);
            return 0; // Fail safe
        }
    },

    /**
     * 3. SUBMIT PROJECT
     * Inti logika aturan main ada di sini.
     */
    submitProject: async (user, projectId, submissionData) => {
        // --- 1. ATURAN HARI (Weekend Check with Override Support) ---
        const now = new Date();
        const day = now.getDay(); // 0=Sun, 1=Mon, 2=Tue, 3=Wed...
        const validDays = [0, 6]; // Minggu (0), Sabtu (6)

        // Check admin override from Firestore
        const scheduleStatus = await getProjectScheduleStatus();
        const isOverrideEnabled = scheduleStatus.overrideEnabled || false;

        // Strict Check: Hanya Sabtu-Minggu KECUALI override aktif
        if (!validDays.includes(day) && !isOverrideEnabled) {
            throw new Error("Formulir Pengumpulan Project HANYA BUKA hari Sabtu dan Minggu.");
        }

        // --- 2. ATURAN BATAS AKHIR LAYANAN (SERVICE DEADLINE) ---
        let serviceDeadLine = null;
        if (user.Tanggal_Selesai) {
            // Logic Live Class: +14 Hari
            const endDate = new Date(user.Tanggal_Selesai);
            endDate.setDate(endDate.getDate() + 14);
            serviceDeadLine = endDate;
        } else if (user.Tanggal_Daftar) {
            // Logic Video Learning: +30 Hari
            const regDate = new Date(user.Tanggal_Daftar);
            regDate.setDate(regDate.getDate() + 30);
            serviceDeadLine = regDate;
        }

        if (serviceDeadLine) {
            serviceDeadLine.setHours(23, 59, 59);
            if (now > serviceDeadLine) {
                throw new Error("Layanan Review Anda sudah berakhir pada " + serviceDeadLine.toLocaleDateString("id-ID"));
            }
        }

        // --- 3. ATURAN KUOTA & RESUBMIT ---
        // Cek submission sebelumnya
        const existingQ = query(
            collection(db, COLLECTION_SUBMISSIONS),
            where('kodeRedeem', '==', user.redeemCode),
            where('projectId', '==', projectId)
        );
        const existingSnap = await getDocs(existingQ);

        // Ambil data lama (jika ada)
        let oldSubmission = null;
        if (!existingSnap.empty) {
            // Ambil yang paling baru
            existingSnap.forEach(doc => {
                oldSubmission = { id: doc.id, ...doc.data() };
            });
        }

        const isResubmit = !!oldSubmission;

        // --- LOGIC RESUBMIT ---
        if (isResubmit) {
            // A. Cek Status Review
            if (oldSubmission.status === 'reviewed') {
                throw new Error("Project sudah direview Mentor. Tidak bisa dikirim ulang.");
            }

            // B. Cek Batas 24 Jam
            const firstSubmitTime = oldSubmission.submittedAt ? oldSubmission.submittedAt.toDate() : new Date();
            const hoursSinceFirst = (now - firstSubmitTime) / (1000 * 60 * 60);

            // BYPASS FOR TESTING: 24 Hour Limit Ignored
            // if (hoursSinceFirst > 24) {
            //     throw new Error("Batas waktu perbaikan (24 Jam) sudah habis.");
            // }
            if (hoursSinceFirst > 24) {
                console.warn("BYPASS: Submission > 24 Hours allowed for testing.");
            }

            // Aturan Kuota: RESUBMIT = GRATIS

        } else {
            // --- LOGIC NEW SUBMIT (DYNAMIC QUOTA) ---
            const maxQuota = user.Project ? parseInt(user.Project) : 0;

            // Hitung Kuota Terpakai (Realtime from DB)
            const usedQuota = await projectService.getUsedQuota(user);

            // console.log(`DEBUG QUOTA: Max=${maxQuota}, Used=${usedQuota}`);

            if (usedQuota >= maxQuota) {
                throw new Error(`Kuota kirim project Anda habis. (Max: ${maxQuota}, Terpakai: ${usedQuota})`);
            }

            // NOTE: Tidak ada pengurangan user.Project lagi!
            // Sistem Kuota sekarang bersifat "Dynamic Limit Check"
        }

        // --- 4. PROSES SIMPAN (SAVE / UPDATE) ---
        const finalData = {
            projectId: projectId,
            kodeRedeem: user.redeemCode,
            namaSiswa: user.name,
            kodeKelas: user.classCode || '-',
            // Simpan Judul Kelas
            classTitle: user.classTitle || user.className || user.classCode || 'Unknown Class',

            // Data Jawaban
            linkUrl: submissionData.linkUrl || '',
            fileUrl: submissionData.fileUrl || '',
            fileId: submissionData.fileId || '', // PENTING: ID File Drive
            fileName: submissionData.fileName || '',

            // Meta
            attempt: isResubmit ? (oldSubmission.attempt + 1) : 1,
            submittedAt: serverTimestamp(),
            status: 'pending', // Reset jadi pending

            // Helper
            isLatest: true
        };

        // EXECUTE WRITE (Submission + Shadow Copy)
        const rekapIdPrefix = (user.classCode && user.classCode !== '-') ? user.classCode : (user.Kode_Basis || user.basis || 'BLG');
        const rekapId = `${rekapIdPrefix}_${user.redeemCode}`.replace(/\s+/g, '_');

        // Data for Shadow Copy
        const shadowData = {
            scores: {
                [projectId]: {
                    status: 'pending',
                    submittedAt: finalData.submittedAt,
                    link: finalData.linkUrl || finalData.fileUrl || '',
                    attempt: finalData.attempt,
                    type: 'project'
                }
            }
        };

        if (isResubmit) {
            // UPDATE data lama
            const subRef = doc(db, COLLECTION_SUBMISSIONS, oldSubmission.id);
            await Promise.all([
                updateDoc(subRef, finalData),
                setDoc(doc(db, 'assessment_rekap_v2', rekapId), shadowData, { merge: true })
            ]);
            return { success: true, message: "Revisi berhasil dikirim! (Data diperbarui)" };
        } else {
            // NEW data baru
            await Promise.all([
                addDoc(collection(db, COLLECTION_SUBMISSIONS), finalData),
                setDoc(doc(db, 'assessment_rekap_v2', rekapId), shadowData, { merge: true })
            ]);
            return { success: true, message: "Tugas berhasil dikirim! (Kuota berkurang 1)" };
        }
    },

    /**
     * 4. MENTOR: GET SUBMISSIONS PER CLASS
     * Untuk tampilan Mentor melihat tugas masuk.
     */
    /**
     * 4. MENTOR: GET ALL SUBMISSIONS (For Dashboard)
     * Mengambil daftar tugas dari SEMUA status (Pending/Reviewed) dan SEMUA kelas.
     * Nanti di Frontend baru digrouping per Kelas (Folder).
     */
    /**
     * 4. MENTOR: GET ALL SUBMISSIONS (Optimized V2)
     * Mengambil daftar tugas dari SEMUA status (Pending/Reviewed) dan SEMUA kelas.
     * Strategy: Prefetch All Projects V2 -> Map -> Join in Memory.
     * Avoids N+1 Query Problem.
     */
    getAllMentorSubmissions: async (mentorUser) => {
        try {
            // Validasi Role (Case Insensitive)
            if (mentorUser.role?.toLowerCase() !== 'mentor') throw new Error("Akses ditolak. Fitur ini hanya untuk Mentor.");

            // STEP 1: PREFETCH ALL PROJECTS V2 (Hemat Read)
            // Ambil semua dokumen basis di projects_v2 (biasanya < 20 docs)
            const projectsV2Snap = await getDocs(collection(db, 'projects_v2'));
            const projectMap = {}; // Key: projectId, Value: { title, level }

            projectsV2Snap.forEach(docSnap => {
                const data = docSnap.data();
                const list = data.projects_list || [];
                list.forEach(p => {
                    // ID V2 generated by SyncProjects
                    if (p.id) {
                        projectMap[p.id] = {
                            judul: p.title,
                            level: p.level || '-'
                        };
                    }
                });
            });

            // STEP 2: FETCH SUBMISSIONS
            // Query sort by submittedAt desc (Terbaru diatas)
            const q = query(
                collection(db, COLLECTION_SUBMISSIONS)
                // orderBy('submittedAt', 'desc') // Note: Perlu index, kalau error sementara handle sort di client
            );

            const querySnapshot = await getDocs(q);
            const submissions = [];

            for (const docSnap of querySnapshot.docs) {
                const subData = docSnap.data();

                // DEBUG MENTOR
                // if (submissions.length === 0) console.log("DEBUG MENTOR First Item:", subData);

                // JOIN DATA (Memory Lookup)
                const projectInfo = projectMap[subData.projectId] || {
                    judul: subData.projectTitle || 'Unknown Project',
                    level: '-'
                };

                if (!projectMap[subData.projectId]) {
                    // console.warn(`DEBUG MENTOR: Project ID ${subData.projectId} not found in V2 Map. Using fallback title.`);
                }

                submissions.push({
                    id: docSnap.id,
                    ...subData,
                    projectTitle: projectInfo.judul, // Use Fresh Title from Master Data
                    projectLevel: projectInfo.level,
                    // Pastikan field status ada, default pending
                    status: subData.status || 'pending',
                    // Pastikan kodeKelas ada (untuk grouping)
                    kodeKelas: subData.kodeKelas || 'Unassigned'
                });
            }

            // Sortir Client Side: Pending duluan, baru berdasarkan tanggal
            return submissions.sort((a, b) => {
                // Prioritas: Pending > Reviewed
                if (a.status === 'pending' && b.status !== 'pending') return -1;
                if (a.status !== 'pending' && b.status === 'pending') return 1;

                // Jika status sama, urutkan tanggal descending (Baru -> Lama)
                const dateA = a.submittedAt?.toMillis() || 0;
                const dateB = b.submittedAt?.toMillis() || 0;
                return dateB - dateA;
            });

        } catch (error) {
            console.error("Error getAllMentorSubmissions:", error);
            throw error;
        }
    },

    /**
     * 5. MENTOR: SUBMIT REVIEW
     * Menyimpan nilai dan feedback dari mentor.
     */
    submitReview: async (submissionId, reviewData) => {
        try {
            const { score, feedback, mentorName, feedbackFileUrl, feedbackFileName } = reviewData;

            // Validasi Input
            // Score OPSIONAL: Cek hanya jika diisi (tidak null/empty string)
            let parsedScore = null;
            if (score !== '' && score !== null && score !== undefined) {
                parsedScore = parseInt(score);
                if (isNaN(parsedScore) || parsedScore < 0 || parsedScore > 100) {
                    throw new Error("Nilai harus antara 0 - 100.");
                }
            }

            // Validasi Minimal ada Feedback ATAU File
            if (!feedback && !feedbackFileUrl) {
                throw new Error("Wajib memberikan feedback teks ATAU upload dokumen review.");
            }

            const subRef = doc(db, COLLECTION_SUBMISSIONS, submissionId);

            // 1. Fetch Submission Context (Need User & Class info for Shadow Copy)
            const subSnap = await getDoc(subRef);
            if (!subSnap.exists()) throw new Error("Data submission tidak ditemukan.");
            const subData = subSnap.data();

            // 2. Prepare Update Data
            const updatePayload = {
                status: 'reviewed',
                score: parsedScore,
                feedback: feedback || '',
                feedbackFileUrl: feedbackFileUrl || null,
                feedbackFileName: feedbackFileName || null,
                reviewedBy: mentorName || 'Mentor',
                reviewedAt: serverTimestamp()
            };

            // 3. Prepare Shadow Copy Data
            const rekapIdPrefix = (subData.kodeKelas && subData.kodeKelas !== '-') ? subData.kodeKelas : (subData.basis || 'BLG'); // Fallback logic
            const rekapId = `${rekapIdPrefix}_${subData.kodeRedeem}`.replace(/\s+/g, '_');

            const shadowUpdate = {
                scores: {
                    [subData.projectId]: {
                        status: 'reviewed',
                        score: parsedScore,
                        feedback: feedback || '', // Simple feedback for Rekap
                        feedbackFileUrl: feedbackFileUrl || null, // Optional for Shadow
                        reviewedAt: updatePayload.reviewedAt
                        // Link etc remains from submission
                    }
                }
            };

            // 4. Execute Both Updates
            await Promise.all([
                updateDoc(subRef, updatePayload),
                setDoc(doc(db, 'assessment_rekap_v2', rekapId), shadowUpdate, { merge: true })
            ]);

            return { success: true, message: "Review berhasil disimpan!" };
        } catch (error) {
            console.error("Error submitReview:", error);
            throw error;
        }
    }
};
