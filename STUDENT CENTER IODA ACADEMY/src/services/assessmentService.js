import { db } from '../lib/firebase';
import { collection, getDocs, query, where, doc, getDoc, setDoc, addDoc, Timestamp } from 'firebase/firestore';

// --- HELPERS ---
const COLLECTIONS = {
    USERS: 'users',
    ASSESSMENT: 'assessment', // NEW: Unified collection (replaces curriculum_v2 & questions_v2)
    LOGS: 'assessment_logs',
    REKAP: 'assessment_rekap_v2'
};

// Constant untuk WIB timezone
const WIB_TIMEZONE = 'Asia/Jakarta';

// Helper: Convert to WIB (Asia/Jakarta) format
const toWIBString = (date = new Date()) => {
    return date.toLocaleString('id-ID', {
        timeZone: WIB_TIMEZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
    }).replace(/\//g, '-').replace(',', '');
};

// ... (retain mock data)

export const assessmentService = {
    // 1. LOGIN / INITIALIZE DATA
    login: async (userOrCode) => {
        try {
            let user;

            // CHECK IF INPUT IS USER OBJECT (From useAuth)
            if (typeof userOrCode === 'object' && userOrCode !== null) {
                // Already authenticated user object
                user = userOrCode;
            } else {
                // LEGACY LOOKUP (If passed string) - Fallback ONLY
                const redeemCode = userOrCode;
                if (!redeemCode) throw new Error("Kode Redeem required");

                // WARNING: This legacy lookup only checks 'users'. 
                // ideally we should migrate this to useAuth context entirely.
                const usersRef = collection(db, COLLECTIONS.USERS);
                const qUser = query(usersRef, where("Kode_Redeem", "==", redeemCode));
                const userSnap = await getDocs(qUser);

                if (userSnap.empty) {
                    // Try find in other collections if needed, OR just throw error 
                    // since useAuth should have handled login.
                    console.warn("User auth checking legacy collection failed.");
                    throw new Error("User data not found in legacy check.");
                }
                user = userSnap.docs[0].data();
            }

            // Normlize User Data if needed (ensure consistency)
            const cleanUser = {
                Kode_Redeem: user.Kode_Redeem || user.redeemCode,
                Nama: user.Nama_Peserta || user.Nama_Mentor || user.nama || user.name || 'Siswa',
                Kode_Kelas: user.Kode_Kelas || user.kodeKelas || user.classCode || '-',
                Kode_Basis: user.Kode_Basis || user.basis || user.kodeBasis || 'WEB-DEV',
                Nama_Kelas: user.Nama_Kelas || user.className || user.namaKelas || 'Kelas',
                Tanggal_Sesi_Terakhir: user.Tanggal_Sesi_Terakhir || user.tanggalSesiTerakhir || null,
                Program: user.Program || user.program || 'BOOTCAMP'
            };

            return proceedLogin(cleanUser);

        } catch (error) {
            console.error("assessmentService.login error:", error);
            return { status: 'error', message: error.message };
        }
    },

    // 2. GET QUIZ (V2 OPTIMIZED)
    getQuiz: async (params) => {
        try {
            const { idKompetensi, tipeSoal, kodeBasis, quizRef } = params;

            // LOGIC V2: DETERMINE DOC ID
            let docId = quizRef || "";
            let fieldTarget = "";
            const tipeLower = String(tipeSoal || "").toLowerCase();

            if (!docId) {
                if (tipeLower.includes("pre") || tipeLower.includes("post")) {
                    docId = `${kodeBasis}_PREPOST`;
                } else {
                    docId = `${kodeBasis}_MODUL_${idKompetensi}`;
                }
            }

            if (tipeLower.includes("pre") || tipeLower.includes("post")) {
                fieldTarget = "soal_list";
            } else if (tipeLower.includes("skill") || tipeLower.includes("praktek")) {
                fieldTarget = "skill";
            } else {
                fieldTarget = "knowledge";
            }

            // CLEAN DOC ID: Mismatch handling (Spaces in roadmap vs Underscores in Firestore)
            if (docId) {
                docId = docId.trim().replace(/\s+/g, '_');
            }

            // NEW: Read from sub-collection assessment/{kodeBasis}/quizzes/{docId}
            const docRef = doc(db, COLLECTIONS.ASSESSMENT, kodeBasis, 'quizzes', docId);
            const docSnap = await getDoc(docRef);

            if (!docSnap.exists()) {
                console.warn(`Document ${docId} not found.`);
                return { status: 'error', message: 'Bank Soal belum tersedia (Doc Not Found).' };
            }

            const data = docSnap.data();
            let rawItems = [];

            // Retrieve Array (Robust with fallbacks)
            if (data[fieldTarget] && Array.isArray(data[fieldTarget])) {
                rawItems = data[fieldTarget];
            } else if (data.knowledge && Array.isArray(data.knowledge)) {
                rawItems = data.knowledge;
            } else if (data.skill && Array.isArray(data.skill)) {
                rawItems = data.skill;
            } else if (data.soal_list && Array.isArray(data.soal_list)) {
                rawItems = data.soal_list;
            } else {
                console.warn(`Field ${fieldTarget} and fallbacks empty in doc ${docId}`, data);
            }

            // FILTERING LOGIC
            let filteredItems = rawItems;
            
            // Only apply strict filtering for PREPOST doc which contains mixed competency data
            if (docId.toLowerCase().includes("prepost")) {
                // If mode is "shared", use all questions (same pool for pre & post, just reshuffled)
                if (data.prepost_mode === 'shared') {
                    filteredItems = rawItems; // no filter, use all
                } else {
                    // "separate" mode (default): filter by ID_Kompetensi & Tipe_Soal
                    filteredItems = rawItems.filter(item => {
                        const cleanStr = (s) => String(s || "").toLowerCase().replace(/[\s\-_]/g, '');
                        const matchStr = (a, b) => cleanStr(a) === cleanStr(b);

                        const itemBasis = item.Kode_Basis || item.kode_basis || item.basis || item["Kode Basis"];
                        const itemIdKom = item.ID_Kompetensi || item.id_kompetensi || item["ID Kompetensi"];
                        const itemTipe = item.Tipe_Soal || item.tipe_soal || item.Tipe || item.tipe || item["Tipe Soal"];

                        // 1. Cek Basis
                        if (itemBasis && !matchStr(itemBasis, kodeBasis)) return false;

                        // 2. Cek ID Kompetensi (Intro vs Final)
                        if (itemIdKom && !matchStr(itemIdKom, idKompetensi)) return false;

                        // 3. Cek Tipe Soal (Pretest vs Posttest)
                        if (itemTipe) {
                            const tipeL = cleanStr(tipeSoal);
                            const itemTipeL = cleanStr(itemTipe);
                            if (tipeL.includes("pre") && !itemTipeL.includes("pre")) return false;
                            if (tipeL.includes("post") && !itemTipeL.includes("post")) return false;
                        }
                        return true;
                    });
                }
            }

            if (filteredItems.length === 0) {
                return { 
                    status: 'error', 
                    message: `Soal belum tersedia (Empty after filter).\nDB Items: ${rawItems.length}\nDoc: ${docId}\nModul: ${idKompetensi}` 
                };
            }

            // Shuffle Questions
            let questionsList = shuffleArray([...filteredItems]);

            const mappedQuestions = questionsList.map((q, idx) => {
                let options = [];
                // Support up to E
                ['A', 'B', 'C', 'D', 'E'].forEach(key => {
                    const val = q[`Opsi_${key}`] || q[`opsi_${key}`] || q[key];
                    if (val) options.push({ key, text: String(val) });
                });

                if (options.length === 0) {
                    // Fallback to Opsi array if any
                    if (q.Opsi && Array.isArray(q.Opsi)) options = q.Opsi;
                }

                // Warn if still empty but don't crash — show placeholder
                if (options.length === 0) {
                    console.warn(`[getQuiz] Soal #${idx + 1} tidak punya opsi jawaban`, q);
                    options = [
                        { key: 'A', text: '(Opsi A tidak tersedia)' },
                        { key: 'B', text: '(Opsi B tidak tersedia)' },
                    ];
                }

                options = shuffleArray(options);

                // Fallback ID if missing
                const qId = q.ID_Soal || q.Soal_ID || `Q_GEN_${idx}`;

                return {
                    Soal_ID: qId,
                    Pertanyaan: q.Pertanyaan || `Soal ${idx + 1}`,
                    Opsi: options,
                    Bobot: q.Bobot || 0,
                    Kunci: String(q.Kunci || '').toUpperCase() || 'A',
                    Feedback_Benar: q.Feedback_Benar || 'Jawaban Benar',
                    Feedback_Salah: q.Feedback_Salah || 'Jawaban Salah'
                };
            });

            const durationSeconds = mappedQuestions.length * 3 * 60; // 3 mins per question

            return { status: 'success', questions: mappedQuestions, duration: durationSeconds };

        } catch (error) {
            console.error("assessmentService.getQuiz error:", error);
            return { status: 'error', message: error.message };
        }
    },

    // 3. SUBMIT QUIZ
    submitQuiz: async (payload) => {
        try {
            const { userAnswers, questions, idKompetensi, tipeSoal, kodeBasis, kodeKelas, nama, kodeRedeem, kkm } = payload;

            // Validasi field kritis sebelum menulis ke Firestore
            if (!kodeRedeem) {
                console.error('[submitQuiz] kodeRedeem missing', payload);
                return { status: 'error', message: 'Data sesi tidak valid (kodeRedeem missing). Coba login ulang.' };
            }
            if (!kodeBasis) {
                console.error('[submitQuiz] kodeBasis missing', payload);
                return { status: 'error', message: 'Data kelas tidak valid (kodeBasis missing). Coba login ulang.' };
            }

            const cleanTipe     = String(tipeSoal     || '').trim();
            const cleanIdKom    = String(idKompetensi || '').trim();
            const cleanRedeem   = String(kodeRedeem).trim();
            const cleanKelas    = String(kodeKelas || '-').trim();

            let totalScore = 0;
            let reviewData = [];

            questions.forEach(q => {
                const opsiList     = Array.isArray(q.Opsi) ? q.Opsi : []; // guard session lama
                const userAnswerKey = userAnswers[q.Soal_ID];
                const dbKey        = String(q.Kunci || '').toUpperCase().trim();
                const isCorrect    = !!(userAnswerKey && userAnswerKey === dbKey);

                if (isCorrect) totalScore += Number(q.Bobot || 0);

                // Build User Review Logic
                const selectedOptIndex = opsiList.findIndex(o => o.key === userAnswerKey);
                let userLabel = '-';
                let userText  = 'Tidak Dijawab';
                if (selectedOptIndex !== -1) {
                    userLabel = String.fromCharCode(65 + selectedOptIndex);
                    userText  = opsiList[selectedOptIndex].text;
                }
                const feedbackMsg = isCorrect
                    ? (q.Feedback_Benar || 'Jawaban Kamu Benar!')
                    : (q.Feedback_Salah || 'Jawaban Salah');

                // Jawaban benar untuk review
                const correctOptIndex = opsiList.findIndex(o => o.key === dbKey);
                let correctLabel = '-';
                let correctText  = '';
                if (correctOptIndex !== -1) {
                    correctLabel = String.fromCharCode(65 + correctOptIndex);
                    correctText  = opsiList[correctOptIndex].text;
                }

                reviewData.push({
                    soalId:         q.Soal_ID,
                    pertanyaan:     q.Pertanyaan,
                    userAnswer:     `${userLabel}. ${userText}`,
                    correctAnswer:  `${correctLabel}. ${correctText}`,
                    isCorrect,
                    feedbackMessage: feedbackMsg
                });
            });

            const isPassed = totalScore >= kkm;

            // --- V2 WRITE LOGIC (One Doc per Student) ---
            // Prioritas: Kelas > Basis
            const rekapIdPrefix = (cleanKelas && cleanKelas !== '-') ? cleanKelas : kodeBasis;
            const raporId  = `${rekapIdPrefix}_${cleanRedeem}`.replace(/\s+/g, '_');
            const scoreKey = `${cleanIdKom}_${cleanTipe}`.replace(/\s+/g, ''); // Key in Map

            const raporRef = doc(db, COLLECTIONS.REKAP, raporId);

            // 1. Get Current Rapor (for Highest Score & Attempts)
            const raporSnap = await getDoc(raporRef);

            let finalScoreToSave = totalScore;
            let currentAttempts = 0;
            let oldScore = 0;

            if (raporSnap.exists()) {
                const data = raporSnap.data();
                const scores = data.scores || {};

                if (scores[scoreKey]) {
                    oldScore = Number(scores[scoreKey].score) || 0;
                    currentAttempts = Number(scores[scoreKey].attempts) || 0;
                    // Keep Highest Score Logic
                    if (totalScore < oldScore) {
                        finalScoreToSave = oldScore;
                    }
                }
            }

            const newAttempts = currentAttempts + 1;

            // 2. Upsert using setDoc + merge (Deep Merge Score Map)
            const updatePayload = {
                kode_redeem: kodeRedeem,
                kode_basis: kodeBasis,
                nama: nama,
                kode_kelas: kodeKelas,
                last_updated: Timestamp.now(),
                // Bersihkan activeSession jika ada
                activeSession: null, 
                scores: {
                    [scoreKey]: {
                        score: finalScoreToSave,
                        last_score: totalScore, // History
                        attempts: newAttempts,
                        status: isPassed ? 'Lulus' : (totalScore >= kkm ? 'Lulus' : 'Belum Lulus'),
                        timestamp: toWIBString(),
                        // Simpan review data untuk akses dari dashboard
                        lastReview: reviewData,
                        kkm: kkm
                    }
                }
            };

            await setDoc(raporRef, updatePayload, { merge: true });

            // 2. SEND TO GAS (Background) - Auto Submit to Sheet Rekap
            // Fire and Forget
            const gasPayload = {
                program: 'SUBMIT_SCORE', // REQUIRED for Code.gs Router
                timestamp: toWIBString(),
                kodeRedeem,
                nama: nama || "Siswa",
                kodeBasis: kodeBasis || "-",
                kodeKelas: kodeKelas || "-",
                idKompetensi,
                tipeSoal,
                score: totalScore, // Send Current Attempt Score to GAS Log
                attempt: newAttempts,
                status: isPassed ? 'Lulus' : 'Gagal'
            };
            sendToGAS(gasPayload); // Active now!

            return {
                status: 'success',
                score: totalScore,
                isPassed: isPassed,
                kkm: kkm,
                reviewData: reviewData // For Review Modal
            };

        } catch (error) {
            console.error("assessmentService.submitQuiz error:", error);
            return { status: 'error', message: error.message };
        }
    },

    // 4. GET REVIEW DATA (Untuk akses review dari dashboard)
    getReviewData: async (params) => {
        try {
            const { kodeBasis, kodeRedeem, kodeKelas, idKompetensi, tipeSoal, remaining } = params;
            const cleanRedeem = String(kodeRedeem).trim();
            const scoreKey = `${idKompetensi}_${tipeSoal}`.replace(/\s+/g, '');

            // TRY MULTIPLE ID FORMATS (sama seperti proceedLogin)
            const idsToTry = [];

            // Format 1: Basis_Redeem
            if (kodeBasis) {
                idsToTry.push(`${kodeBasis}_${cleanRedeem}`.replace(/\s+/g, '_'));
            }

            // Format 2: Kelas_Redeem
            if (kodeKelas && kodeKelas !== '-' && kodeKelas !== kodeBasis) {
                idsToTry.push(`${kodeKelas}_${cleanRedeem}`.replace(/\s+/g, '_'));
            }

            let foundDoc = null;
            let foundId = null;

            // Try each ID format
            for (const raporId of idsToTry) {
                const raporRef = doc(db, COLLECTIONS.REKAP, raporId);
                const raporSnap = await getDoc(raporRef);

                if (raporSnap.exists()) {
                    const data = raporSnap.data();
                    const scores = data.scores || {};

                    // Check if this doc has the score we're looking for
                    if (scores[scoreKey]) {
                        foundDoc = data;
                        foundId = raporId;
                        break;
                    }
                }
            }

            if (!foundDoc) {
                return {
                    status: 'error',
                    message: 'Data rekap tidak ditemukan. Assessment ini mungkin dikerjakan sebelum fitur review diaktifkan.'
                };
            }

            const scores = foundDoc.scores || {};
            const scoreData = scores[scoreKey];

            if (!scoreData) {
                return { status: 'error', message: 'Data assessment tidak ditemukan' };
            }

            let reviewData = scoreData.lastReview || [];

            // Flag untuk data lama (sebelum fitur review)
            const isLegacyData = reviewData.length === 0;

            // FALLBACK untuk data lama: Fetch soal dari database
            if (isLegacyData && kodeBasis && idKompetensi && tipeSoal) {
                try {
                    // Tentukan doc ID dan field target (sama seperti getQuiz)
                    let docId = "";
                    let fieldTarget = "";
                    const tipeLower = String(tipeSoal).toLowerCase();

                    if (tipeLower.includes("pre") || tipeLower.includes("post")) {
                        docId = `${kodeBasis}_PREPOST`;
                        fieldTarget = "soal_list";
                    } else {
                        docId = `${kodeBasis}_MODUL_${idKompetensi}`;
                        if (tipeLower.includes("skill") || tipeLower.includes("praktek")) {
                            fieldTarget = "skill";
                        } else {
                            fieldTarget = "knowledge";
                        }
                    }

                    docId = docId.replace(/\s+/g, '_');

                    // NEW: Read from sub-collection assessment/{kodeBasis}/quizzes/{docId}
                    const questionsRef = doc(db, COLLECTIONS.ASSESSMENT, kodeBasis, 'quizzes', docId);
                    const questionsSnap = await getDoc(questionsRef);

                    if (questionsSnap.exists()) {
                        const qData = questionsSnap.data();
                        let rawItems = [];

                        if (fieldTarget === "soal_list" && qData.soal_list) {
                            rawItems = qData.soal_list;
                        } else if (qData[fieldTarget]) {
                            rawItems = qData[fieldTarget];
                        }

                        // Filter berdasarkan tipe soal jika prepost
                        if (fieldTarget === "soal_list") {
                            rawItems = rawItems.filter(item => {
                                const itemTipe = String(item.Tipe || item.tipe || item.Tipe_Soal || item.tipe_soal || "").toLowerCase();
                                return itemTipe.includes(tipeLower.includes("pre") ? "pre" : "post");
                            });
                        }

                        // Build reviewData dari soal yang di-fetch (DENGAN jawaban benar dari sistem)
                        // Build reviewData dari soal yang di-fetch (DENGAN jawaban benar dari sistem)
                        reviewData = rawItems.map((q, idx) => {
                            // Ambil jawaban benar dari database
                            // Ambil jawaban benar dari database
                            const dbKey = String(q.Kunci || q.kunci || "").toUpperCase().trim();
                            let opsiList = q.Opsi || q.opsi || [];

                            // Handle jika Opsi tersimpan sebagai field terpisah (Opsi_A, Opsi_B, dst) - umum di Pretest/Posttest
                            if (!Array.isArray(opsiList) || opsiList.length === 0) {
                                opsiList = [];
                                ['A', 'B', 'C', 'D', 'E'].forEach(key => {
                                    const val = q[`Opsi_${key}`] || q[`opsi_${key}`]; // Coba case sensitive & insensitive
                                    if (val) {
                                        opsiList.push({ key: key, text: val });
                                    }
                                });
                            }

                            // Cari teks jawaban benar
                            let correctLabel = "-";
                            let correctText = "";

                            // Coba cari match di opsiList
                            const correctOptIndex = opsiList.findIndex(o => o.key === dbKey);
                            if (correctOptIndex !== -1) {
                                correctLabel = opsiList[correctOptIndex].key; // Gunakan key asli (A/B/C)
                                correctText = opsiList[correctOptIndex].text || "";
                            }
                            // Fallback ekstrem jika opsiList masih gagal tapi Opsi_Kunci ada (e.g. q['Opsi_C'])
                            else {
                                const directVal = q[`Opsi_${dbKey}`] || q[`opsi_${dbKey}`];
                                if (directVal) {
                                    correctLabel = dbKey;
                                    correctText = directVal;
                                }
                            }

                            // Ambil feedback benar
                            const feedbackBenar = q.Feedback_Benar || q.feedback_benar || "Ini adalah jawaban yang benar.";

                            return {
                                soalId: q.Soal_ID || `Q${idx}`,
                                pertanyaan: q.Pertanyaan || q.pertanyaan || `Soal ${idx + 1}`,
                                userAnswer: "— Data jawaban siswa tidak tersimpan —",
                                correctAnswer: `${correctLabel}. ${correctText}`,
                                isCorrect: null, // Unknown karena tidak ada data jawaban siswa
                                feedbackMessage: feedbackBenar,
                                isLegacyItem: true // Flag untuk styling khusus
                            };
                        });
                    }
                } catch (fetchErr) {
                    console.error("Failed to fetch legacy questions:", fetchErr);
                    // Tetap lanjut dengan reviewData kosong
                }
            }

            // Determine apakah boleh lihat jawaban benar
            // Boleh jika: Kesempatan habis ATAU Data Legacy (selalu boleh review)
            const showCorrectAnswers = (remaining <= 0) || isLegacyData;

            // Filter reviewData: sembunyikan jawaban benar jika masih ada kesempatan & bukan legacy
            const filteredReview = reviewData.map(item => {
                if (showCorrectAnswers) {
                    // Tampilkan semua termasuk jawaban benar
                    return item;
                } else {
                    // Sembunyikan jawaban benar
                    return {
                        ...item,
                        correctAnswer: null // Hide correct answer
                    };
                }
            });

            return {
                status: 'success',
                score: scoreData.score,
                lastScore: scoreData.last_score,
                attempts: scoreData.attempts,
                kkm: scoreData.kkm || 0,
                isPassed: scoreData.status === 'Lulus',
                reviewData: filteredReview,
                showCorrectAnswers: showCorrectAnswers,
                timestamp: scoreData.timestamp,
                isLegacyData: isLegacyData // Flag untuk UI agar tahu ini data lama
            };

        } catch (error) {
            console.error("assessmentService.getReviewData error:", error);
            return { status: 'error', message: error.message };
        }
    }
};


// --- HELPER LOGIC ---

async function proceedLogin(user) {
    // B. FETCH CURRICULUM from NEW assessment collection
    // Target: assessment/{kodeBasis} -> { roadmap: [...] }
    const docRef = doc(db, COLLECTIONS.ASSESSMENT, user.Kode_Basis);
    const docSnap = await getDoc(docRef);

    let classCurriculum = [];

    if (docSnap.exists()) {
        const data = docSnap.data();
        const roadmap = data.roadmap || data.items || [];

        if (Array.isArray(roadmap) && roadmap.length > 0) {
            // MAP new schema keys -> legacy keys expected by processModulesAndStats
            classCurriculum = roadmap.map(item => ({
                // Legacy keys (used by processModulesAndStats & UI components)
                ID_Kompetensi: item.id_kompetensi || item.ID_Kompetensi || '',
                Topik:         item.nama_kompetensi || item.Topik || item.nama || '',
                Tipe:          item.tipe || item.Tipe || '',
                KKM:           item.kkm ?? item.KKM ?? 75,
                Urutan:        item.urutan ?? item.Urutan ?? 0,
                MaxAttempts:   item.max_attempts ?? item.MaxAttempts ?? 3,
                // Inject Kode_Basis from user so every module knows its basis
                Kode_Basis:    user.Kode_Basis,
                // Pass-through any extra fields
                ...item
            }));

            // AUTO-GENERATE SKILL MODULES FOR BOOTCAMP
            // If the program is BOOTCAMP, ensure every Knowledge module has a corresponding Skill module.
            const programName = String(user.Program || user.program || '').toUpperCase();
            if (programName.includes('BOOTCAMP') || programName === 'BOOTCAMP') {
                const newCurriculum = [];
                classCurriculum.forEach(item => {
                    newCurriculum.push(item);
                    
                    const typeLower = String(item.Tipe || '').toLowerCase();
                    if (typeLower === 'knowledge') {
                        // Cek apakah Skill sudah ada untuk ID_Kompetensi ini
                        const skillExists = classCurriculum.some(other => 
                            other.ID_Kompetensi === item.ID_Kompetensi && 
                            String(other.Tipe || '').toLowerCase() === 'skill'
                        );
                        
                        if (!skillExists) {
                            newCurriculum.push({
                                ...item,
                                Tipe: 'Skill',
                                tipe: 'Skill',
                                Urutan: parseFloat(item.Urutan || 0) + 0.1 // Letakkan persis setelah Knowledge
                            });
                        }
                    }
                });
                classCurriculum = newCurriculum;
            }

        } else {
            console.warn("Assessment collection: roadmap array empty for basis:", user.Kode_Basis);
        }
    } else {
        console.warn("Assessment document not found for basis:", user.Kode_Basis);
    }

    // Client-side Sort (Safety) - order by Urutan ascending
    classCurriculum.sort((a, b) => {
        const uA = parseFloat(a.Urutan || a.Urut || 0);
        const uB = parseFloat(b.Urutan || b.Urut || 0);
        return uA - uB;
    });

    // C. FETCH REKAP (V2 HYBRID STRATEGY - Query + Direct ID)
    const rekapRef = collection(db, COLLECTIONS.REKAP);
    const cleanRedeem = String(user.Kode_Redeem || "").trim();

    const fetches = [];

    // A. Query by Redeem (Primary Strategy)
    const qRekap = query(rekapRef, where("kode_redeem", "==", cleanRedeem));
    fetches.push(getDocs(qRekap).then(snap => snap.docs.map(d => d.data())));

    // B. Direct ID: Basis_Redeem (Fallback 1)
    if (user.Kode_Basis) {
        const idBasis = `${user.Kode_Basis}_${cleanRedeem}`.replace(/\s+/g, '_');
        fetches.push(getDoc(doc(db, COLLECTIONS.REKAP, idBasis)).then(s => s.exists() ? [s.data()] : []));
    }

    // C. Direct ID: Kelas_Redeem (Fallback 2 - Recommended)
    const userKelas = user.Kode_Kelas || user.Kelas || user.kode_kelas || user.class_code;
    if (userKelas && userKelas !== "-" && userKelas !== user.Kode_Basis) {
        const idKelas = `${userKelas}_${cleanRedeem}`.replace(/\s+/g, '_');
        fetches.push(getDoc(doc(db, COLLECTIONS.REKAP, idKelas)).then(s => s.exists() ? [s.data()] : []));
    }

    // Execute Parallel Fetches & Merge
    const results = await Promise.all(fetches);

    let rekapData = {};
    results.flat().forEach(data => {
        const scores = data.scores || {};
        rekapData = { ...rekapData, ...scores };
    });

    const logs = [];

    // D. PROCESS MODULES STATUS
    // Pass deadline info (Tanggal_Sesi_Terakhir & Program)
    const deadlineInfo = {
        Tanggal_Sesi_Terakhir: user.Tanggal_Sesi_Terakhir,
        Program: user.Program
    };

    const { processedModules, stats } = processModulesAndStats(
        classCurriculum,
        rekapData,
        logs,
        deadlineInfo
    );

    return {
        status: 'success',
        user,
        modules: processedModules,
        stats
    };
}

function processModulesAndStats(curriculum, rekapData, logs, deadlineInfo = {}) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    let isPrevModuleDone = true;
    let sumSkill = 0, countSkill = 0, sumKnow = 0, countKnow = 0, pretestScore = '-', postestScore = '-';
    let hasSkillModules = false;

    // === DEADLINE LOGIC - WIB TIMEZONE ===
    // Hitung deadline berdasarkan Tanggal_Sesi_Terakhir + 2 hari
    // Video Learning (VL) tidak ada deadline
    // Date akan di-parse dengan awareness WIB timezone
    let globalDeadline = null;
    const programUpper = String(deadlineInfo.Program || '').toUpperCase();
    const isVideoLearning = programUpper.includes('VL') || programUpper.includes('VIDEO') || programUpper.includes('LEARNING');

    if (!isVideoLearning && deadlineInfo.Tanggal_Sesi_Terakhir) {
        // Parse tanggal sesi terakhir
        const sesiTerakhir = new Date(deadlineInfo.Tanggal_Sesi_Terakhir);
        if (!isNaN(sesiTerakhir.getTime())) {
            globalDeadline = new Date(sesiTerakhir);

            // ========================================
            // ⚠️ TEMPORARY HARDCODE - DELETE AFTER 1 FEB 2026 ⚠️
            // Extension untuk siswa terdampak error website 28-30 Jan 2026
            // Deadline diperpanjang jadi 1 Februari 2026 pukul 23:59 WIB
            // 
            // TODO: HAPUS BLOCK INI SETELAH 1 FEBRUARI 2026!
            // (Same logic as in helpers.jsx)
            // ========================================
            const year = globalDeadline.getUTCFullYear();
            const month = globalDeadline.getUTCMonth(); // 0 = Jan
            const day = globalDeadline.getUTCDate();

            // Check if date is 28, 29, or 30 January 2026
            if (year === 2026 && month === 0 && (day === 28 || day === 29 || day === 30)) {
                // Override: Set deadline to 1 February 2026 23:59:59 WIB
                globalDeadline = new Date('2026-02-01T16:59:59.999Z'); // 1 Feb 2026 23:59:59 WIB
            } else {
                // Normal calculation
                globalDeadline.setUTCDate(globalDeadline.getUTCDate() + 2); // +2 hari (use UTC)
                globalDeadline.setUTCHours(23, 59, 59, 999); // Sampai akhir hari (use UTC)
            }
            // ========================================
            // END OF TEMPORARY HARDCODE
            // ========================================
        }
    }

    // Helper (Match Backend SyncRekap.gs)
    const cleanStr = (s) => String(s || "").replace(/\s+/g, '');

    let isPretestDone = false; // [V2.5] Tracker for Random Access Logic

    const processed = curriculum.map((mod, index) => {
        // 1. Strict Key Construction (Backend Style)
        let key = cleanStr(mod.ID_Kompetensi) + "_" + cleanStr(mod.Tipe);

        let foundData = rekapData[key];

        // 2. Fuzzy / Fallback Logic if Strict fails
        if (!foundData) {
            const modId = cleanStr(mod.ID_Kompetensi).toLowerCase();
            const modType = cleanStr(mod.Tipe).toLowerCase();

            // Cari kandidat key yang cocok secara logika
            const candidateKey = Object.keys(rekapData).find(k => {
                const kLower = k.toLowerCase();
                if (!kLower.includes(modId)) return false; // ID harus match setidaknya subsring

                // Cek Tipe
                const typePart = kLower; // simplify checking whole string
                if (modType.includes("pre") && typePart.includes("pre")) return true;
                if (modType.includes("post") && typePart.includes("post")) return true;
                if ((modType.includes("know") || modType.includes("quiz")) && (typePart.includes("know") || typePart.includes("quiz"))) return true;
                if ((modType.includes("skill") || modType.includes("praktek")) && (typePart.includes("skill") || typePart.includes("praktek"))) return true;

                return false;
            });

            if (candidateKey) {
                console.log(`Fuzzy Match: Requested[${key}] -> Found[${candidateKey}]`);
                foundData = rekapData[candidateKey];
            }
        }

        let score = '-';
        let attempts = 0;

        if (foundData) {
            score = Number(foundData.score);
            attempts = Number(foundData.attempts) || 0;
        }

        if (score !== '-' && attempts === 0) attempts = 1;

        let maxAttempts = 3;
        const tipeLower = String(mod.Tipe || mod.tipe || '').toLowerCase();
        if (tipeLower.includes('pretest')) maxAttempts = 1;

        const remaining = Math.max(0, maxAttempts - attempts);

        // Deadline - Gunakan globalDeadline jika ada
        let deadlineDate = globalDeadline ? new Date(globalDeadline) : new Date('2099-12-31');
        if (!globalDeadline) deadlineDate.setHours(23, 59, 59, 999);

        // [V2.5] Status Logic
        let status = 'LOCKED';
        if (score !== '-') {
            // Sudah dikerjakan
            status = (score >= mod.KKM) ? 'DONE' : (remaining > 0 ? 'REMEDIAL' : 'FAILED');
        } else {
            // Belum dikerjakan - Cek Akses
            let isOpen = false;

            // 1. Check Deadline (Expiring)
            if (today > deadlineDate) {
                status = 'EXPIRED';
            } else {
                // 2. Check Sequence / Access Rules
                if (index === 0) {
                    isOpen = true; // First module always open
                } else if (isVideoLearning) {
                    // CASE A: VIDEO LEARNING (Strict Sequential)
                    // Haya terbuka jika modul sebelumnya sudah "Attempted" (isPrevModuleDone)
                    if (isPrevModuleDone) isOpen = true;
                } else {
                    // CASE B: BOOTCAMP / WPB (Random Access after Pretest)
                    if (isPretestDone) {
                        isOpen = true; // FREE ACCESS: Unlock all if Pretest is done
                    } else {
                        // Fallback: Strict Sequence (jika Pretest belum selesai/belum ketemu)
                        if (isPrevModuleDone) isOpen = true;
                    }
                }

                if (isOpen) status = 'OPEN';
            }
        }

        if (remaining === 0 && score !== '-' && score < mod.KKM) {
            status = 'FAILED';
        }

        const isAttempted = (score !== '-');

        // Logic Loop: Update track previous
        if (!isAttempted) isPrevModuleDone = false;

        // [V2.5] Update Pretest Tracker
        // Jika modul ini adalah Pretest dan sudah dikerjakan (Attempted), maka flag isPretestDone = true
        if (tipeLower.includes('pretest') && isAttempted) {
            isPretestDone = true;
        }

        const modTipeLower = String(mod.Tipe || mod.tipe || '').toLowerCase();
        if (modTipeLower.includes('skill')) hasSkillModules = true;

        if (score !== '-') {
            const tipe = modTipeLower;
            if (tipe.includes('pretest')) pretestScore = score;
            else if (tipe.includes('posttest')) postestScore = score;
            else if (tipe.includes('skill')) { sumSkill += score; countSkill++; }
            else if (tipe.includes('knowledge') || tipe.includes('kuis')) { sumKnow += score; countKnow++; }
        }

        return { ...mod, status, score, attempts, remaining, Deadline: deadlineDate.toISOString() };
    });

    const avgSkill = countSkill > 0 ? (sumSkill / countSkill).toFixed(1) : '-';
    const avgKnow = countKnow > 0 ? (sumKnow / countKnow).toFixed(1) : '-';

    return {
        processedModules: processed,
        stats: {
            avgSkill,
            avgKnow,
            pretest: pretestScore,
            postest: postestScore,
            hasSkillModules: hasSkillModules
        }
    };
}

function shuffleArray(array) {
    for (let i = array.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
}

// --- GOOGLE APPS SCRIPT CONFIG ---
const GAS_URL = "https://script.google.com/macros/s/AKfycbxZePKIZcz9L9-aO9M0eEigYysfpbdCUOckNFY4A44ZSx3gx5lgeMh-hOglXeKJTwQAag/exec";

async function sendToGAS(data) {
    if (!GAS_URL || GAS_URL.includes("GANTI")) return;
    try {
        await fetch(GAS_URL, {
            method: "POST",
            mode: "no-cors",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data)
        });
    } catch (e) {
        console.error("Failed send to GAS:", e);
    }
}
