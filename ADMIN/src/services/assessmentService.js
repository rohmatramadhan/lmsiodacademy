import { db } from '../lib/firebase';
import { collection, getDocs, query, where, doc, getDoc, setDoc, addDoc, Timestamp } from 'firebase/firestore';

// --- HELPERS ---
const COLLECTIONS = {
    USERS: 'users',
    CURRICULUM: 'curriculum_v2',
    QUESTIONS: 'questions_v2', // UPDATED TO V2
    LOGS: 'assessment_logs',
    REKAP: 'assessment_rekap_v2'
};

// ... (retain mock data)

export const assessmentService = {
    // 1. LOGIN ... (No Change)
    login: async (redeemCode) => {
        // ... (Keep existing login logic)
        try {
            if (!redeemCode) throw new Error("Kode Redeem required");

            // A. FETCH USER
            const usersRef = collection(db, COLLECTIONS.USERS);
            const qUser = query(usersRef, where("Kode_Redeem", "==", redeemCode));
            const userSnap = await getDocs(qUser);

            let user;

            if (userSnap.empty) {
                // FALLBACK: Coba cari legacy 'redeemCode'
                const qOld = query(usersRef, where("redeemCode", "==", redeemCode));
                const oldSnap = await getDocs(qOld);
                if (oldSnap.empty) {
                    console.warn("User authentic not found in DB");
                    throw new Error("User tidak ditemukan");
                }
                const userData = oldSnap.docs[0].data();
                user = {
                    Kode_Redeem: userData.redeemCode || redeemCode,
                    Nama: userData.nama || userData.Nama || 'Siswa',
                    Kode_Kelas: userData.classCode || userData.kodeKelas || userData.Kode_Kelas || '-',
                    Kode_Basis: userData.basis || userData.kodeBasis || userData.Kode_Basis || 'WEB-DEV',
                    Nama_Kelas: userData.classTitle || userData.namaKelas || userData.Nama_Kelas || 'Kelas'
                };
            } else {
                const userData = userSnap.docs[0].data();
                user = {
                    Kode_Redeem: userData.Kode_Redeem || redeemCode,
                    Nama: userData.Nama_Peserta || userData.Nama_Mentor || userData.nama || 'Siswa',
                    Kode_Kelas: userData.Kode_Kelas || userData.classCode || '-',
                    Kode_Basis: userData.Kode_Basis || userData.basis || 'WEB-DEV',
                    Nama_Kelas: userData.Nama_Kelas || userData.className || 'Kelas'
                };
            }

            return proceedLogin(user);

        } catch (error) {
            console.error("assessmentService.login error:", error);
            return { status: 'error', message: error.message };
        }
    },

    // 2. GET QUIZ (V2 OPTIMIZED)
    getQuiz: async (params) => {
        try {
            console.log("DEBUG: Service getQuiz called with:", params);
            const { idKompetensi, tipeSoal, kodeBasis } = params;

            // LOGIC V2: DETERMINE DOC ID
            let docId = "";
            let fieldTarget = "";
            const tipeLower = String(tipeSoal).toLowerCase();

            if (tipeLower.includes("pre") || tipeLower.includes("post")) {
                // PREPOST BANK
                docId = `${kodeBasis}_PREPOST`;
                fieldTarget = "soal_list";
            } else {
                // MODULE PACK (Knowledge / Skill)
                docId = `${kodeBasis}_MODUL_${idKompetensi}`;
                if (tipeLower.includes("skill") || tipeLower.includes("praktek")) {
                    fieldTarget = "skill";
                } else {
                    fieldTarget = "knowledge";
                }
            }

            // CLEAN DOC ID from spaces just in case
            docId = docId.replace(/\s+/g, '_');

            console.log(`DEBUG: Fetching Questions V2 form Doc: ${docId}, Field: ${fieldTarget}`);

            const docRef = doc(db, COLLECTIONS.QUESTIONS, docId);
            const docSnap = await getDoc(docRef);

            if (!docSnap.exists()) {
                console.warn(`Document ${docId} not found.`);
                return { status: 'error', message: 'Bank Soal belum tersedia (Doc Not Found).' };
            }

            const data = docSnap.data();
            let rawItems = [];

            // Retrieve Array
            if (data[fieldTarget] && Array.isArray(data[fieldTarget])) {
                rawItems = data[fieldTarget];
            } else {
                console.warn(`Field ${fieldTarget} empty in doc ${docId}`);
            }

            // FILTERING (CRUCIAL FOR PREPOST)
            // PrePost doc contains mixed items "Intro", "Final", etc. 
            // We must filter by ID_Kompetensi AND Tipe_Soal logic (loose match)

            let filteredItems = rawItems.filter(item => {
                // Loose Compare helper (V3 Robust - mengabaikan spasi, dash, underscore)
                const cleanStr = (s) => String(s || "").toLowerCase().replace(/[\s\-_]/g, '');
                const matchStr = (a, b) => cleanStr(a) === cleanStr(b);
                const containStr = (a, b) => cleanStr(a).includes(cleanStr(b));

                // Property Fallbacks (in case Google Sheet headers miss the underscore)
                const itemBasis = item.Kode_Basis || item.kode_basis || item.basis || item["Kode Basis"];
                const itemIdKom = item.ID_Kompetensi || item.id_kompetensi || item["ID Kompetensi"];
                const itemTipe = item.Tipe_Soal || item.tipe_soal || item.Tipe || item.tipe || item["Tipe Soal"];

                // 1. Cek Basis (Just in case mixed)
                if (itemBasis && !matchStr(itemBasis, kodeBasis)) return false;

                // 2. Cek ID Kompetensi (Utk PrePost ini membedakan Pretest A vs Pretest B)
                if (itemIdKom && !matchStr(itemIdKom, idKompetensi)) return false;

                // 3. Cek Tipe Soal (Pretest vs Posttest)
                if (itemTipe) {
                    const tipeL = cleanStr(tipeSoal);
                    const itemTipeL = cleanStr(itemTipe);
                    
                    if (tipeL.includes("pre") && !itemTipeL.includes("pre")) return false;
                    if (tipeL.includes("post") && !itemTipeL.includes("post")) return false;
                    // For knowledge/skill, usually explicit match
                    if (tipeL.includes("knowledge") && !itemTipeL.includes("knowledge")) return false;
                    if (tipeL.includes("skill") && !itemTipeL.includes("skill")) return false;
                }

                return true;
            });

            console.log(`DEBUG: Items after filter: ${filteredItems.length} (from total ${rawItems.length})`);

            if (filteredItems.length === 0) {
                return { 
                    status: 'error', 
                    message: `Soal belum tersedia (Empty after filter).\nDB Items: ${rawItems.length}\nBasis: ${kodeBasis}\nModul: ${idKompetensi}\nTipe: ${tipeSoal}` 
                };
            }

            // Shuffle Questions
            let questionsList = shuffleArray([...filteredItems]);

            const mappedQuestions = questionsList.map((q, idx) => {
                let options = [
                    { key: 'A', text: q.Opsi_A },
                    { key: 'B', text: q.Opsi_B },
                    { key: 'C', text: q.Opsi_C },
                    { key: 'D', text: q.Opsi_D }
                ];
                options = shuffleArray(options);

                // Fallback ID if missing
                const qId = q.ID_Soal || `Q_GEN_${idx}`;

                return {
                    Soal_ID: qId,
                    Pertanyaan: q.Pertanyaan,
                    Opsi: options,
                    Bobot: q.Bobot || 0,
                    Kunci: q.Kunci,
                    Feedback_Benar: q.Feedback_Benar || "Jawaban Benar",
                    Feedback_Salah: q.Feedback_Salah || "Jawaban Salah"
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

            let totalScore = 0;
            let reviewData = [];

            questions.forEach(q => {
                const userAnswerKey = userAnswers[q.Soal_ID]; // Key dari DB
                const dbKey = String(q.Kunci).toUpperCase().trim();
                const isCorrect = (userAnswerKey && userAnswerKey === dbKey);

                if (isCorrect) totalScore += Number(q.Bobot || 0);

                // Build User Review Logic
                const selectedOptIndex = q.Opsi.findIndex(o => o.key === userAnswerKey);
                let userLabel = "-";
                let userText = "Tidak Dijawab";
                if (selectedOptIndex !== -1) {
                    userLabel = String.fromCharCode(65 + selectedOptIndex);
                    userText = q.Opsi[selectedOptIndex].text;
                }
                let feedbackMsg = isCorrect ? (q.Feedback_Benar || "Jawaban Kamu Benar!") : (q.Feedback_Salah || "Jawaban Salah");
                reviewData.push({ pertanyaan: q.Pertanyaan, userAnswer: `${userLabel}. ${userText}`, isCorrect, feedbackMessage: feedbackMsg });
            });

            const isPassed = totalScore >= kkm;

            // --- V2 WRITE LOGIC (One Doc per Student) ---
            const raporId = `${kodeBasis}_${kodeRedeem}`.replace(/\s+/g, '_');
            const scoreKey = `${idKompetensi}_${tipeSoal}`.replace(/\s+/g, ''); // Key in Map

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
                scores: {
                    [scoreKey]: {
                        score: finalScoreToSave,
                        last_score: totalScore, // History
                        attempts: newAttempts,
                        status: isPassed ? 'Lulus' : (totalScore >= kkm ? 'Lulus' : 'Belum Lulus'),
                        timestamp: new Date().toISOString()
                    }
                }
            };

            await setDoc(raporRef, updatePayload, { merge: true });

            // 2. SEND TO GAS (Background) - Auto Submit to Sheet Rekap
            // Fire and Forget
            const gasPayload = {
                program: 'SUBMIT_SCORE', // REQUIRED for Code.gs Router
                timestamp: new Date().toISOString(),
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
    }
};


// --- HELPER LOGIC ---

async function proceedLogin(user) {
    // B. FETCH CURRICULUM (V2 OPTIMIZED)
    // Target: curriculum_v2/[Kode_Basis] -> { items: [...] }

    // NOTE: 'COLLECTIONS.CURRICULUM' sudah diupdate ke 'curriculum_v2' di atas
    const docRef = doc(db, COLLECTIONS.CURRICULUM, user.Kode_Basis);
    const docSnap = await getDoc(docRef);

    let classCurriculum = [];

    if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.items && Array.isArray(data.items)) {
            classCurriculum = data.items;
        } else {
            console.warn("Curriculum V2 structure invalid (missing items array).", data);
        }
    } else {
        console.warn("Curriculum V2 Document not found for basis:", user.Kode_Basis);
    }

    // Client-side Sort (Safety) as data order from DB array is reliable but sort ensures order
    classCurriculum.sort((a, b) => {
        const uA = parseInt(a.Urutan || a.Urut || 0);
        const uB = parseInt(b.Urutan || b.Urut || 0);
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
    const { processedModules, stats } = processModulesAndStats(
        classCurriculum,
        rekapData,
        logs
    );

    return {
        status: 'success',
        user,
        modules: processedModules,
        stats
    };
}

function processModulesAndStats(curriculum, rekapData, logs) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    let isPrevModuleDone = true;
    let sumSkill = 0, countSkill = 0, sumKnow = 0, countKnow = 0, pretestScore = '-', postestScore = '-';
    let hasSkillModules = false;

    // Helper (Match Backend SyncRekap.gs)
    const cleanStr = (s) => String(s || "").replace(/\s+/g, '');

    console.log("DEBUG: Rekap Keys Available:", Object.keys(rekapData));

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
        const tipeLower = String(mod.Tipe).toLowerCase();
        if (tipeLower.includes('pretest')) maxAttempts = 1;

        const remaining = Math.max(0, maxAttempts - attempts);

        // Deadline
        let deadlineDate = new Date('2099-12-31');
        deadlineDate.setHours(23, 59, 59, 999);

        // Status Logic
        let status = 'LOCKED';
        if (score !== '-') {
            status = (score >= mod.KKM) ? 'DONE' : (remaining > 0 ? 'REMEDIAL' : 'FAILED');
        } else {
            if (today > deadlineDate) {
                status = 'EXPIRED';
            } else if (isPrevModuleDone || index === 0) {
                status = 'OPEN';
            }
        }

        if (remaining === 0 && score !== '-' && score < mod.KKM) {
            status = 'FAILED';
        }

        const isAttempted = (score !== '-');

        if (!isAttempted) isPrevModuleDone = false;

        if (mod.Tipe.toLowerCase().includes('skill')) hasSkillModules = true;

        if (score !== '-') {
            const tipe = String(mod.Tipe).toLowerCase();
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
