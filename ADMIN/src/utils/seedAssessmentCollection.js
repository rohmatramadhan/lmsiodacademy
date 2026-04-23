import { collection, getDocs } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { assessmentCollectionService } from '../services/assessmentCollectionService';
import { certCurriculumService } from '../services/certCurriculumService';

export const runSeedMigration = async () => {
    console.log("🚀 STARTING MIGRATION: curriculum_v2 & questions_v2 -> assessment collection");
    
    let stats = {
        basesProcessed: 0,
        quizzesMigrated: 0,
        errors: 0
    };

    try {
        // 1. Fetch data lama
        console.log("Fetching curriculum_v2...");
        const curriculumSnap = await getDocs(collection(db, 'curriculum_v2'));
        const curriculumData = {};
        curriculumSnap.docs.forEach(doc => {
            curriculumData[doc.id] = doc.data().items || [];
        });

        console.log("Fetching questions_v2...");
        const questionsSnap = await getDocs(collection(db, 'questions_v2'));
        const questionsData = [];
        questionsSnap.docs.forEach(doc => {
            questionsData.push({ id: doc.id, ...doc.data() });
        });

        // 2. Group questions by kode_basis
        const groupedQuestions = {};
        questionsData.forEach(q => {
            const kb = q.kode_basis || q.Kode_Basis;
            if (!kb) {
                console.warn(`⚠️ Quiz ${q.id} tidak memiliki kode_basis. Diskipping.`);
                return;
            }
            if (!groupedQuestions[kb]) groupedQuestions[kb] = [];
            groupedQuestions[kb].push(q);
        });

        const allBases = new Set([
            ...Object.keys(curriculumData),
            ...Object.keys(groupedQuestions)
        ]);

        console.log(`Bases to process: ${allBases.size}`);

        // 3. Process each basis
        for (const basis of allBases) {
            console.log(`\n⏳ Processing Basis: ${basis}`);
            try {
                // A. Roadmap
                const items = curriculumData[basis] || [];
                const programType = await certCurriculumService.detectProgram(basis);
                
                const roadmap = items.map(item => {
                    // Coba susun quizRef jika tidak ada
                    let quizRef = item.quizRef || '';
                    if (!quizRef && item.ID_Kompetensi) {
                        const tipe = (item.Tipe || item.type || '').toUpperCase();
                        if (tipe.includes('PRE') || tipe.includes('POST')) {
                            quizRef = `${basis}_PREPOST`;
                        } else {
                            quizRef = `${basis}_MODUL_${item.ID_Kompetensi}`;
                        }
                    }

                    return {
                        id_kompetensi: item.ID_Kompetensi || item.id || '',
                        nama_kompetensi: item.Topik || item.title || item.nama_kompetensi || '',
                        tipe: item.Tipe || item.type || '',
                        kkm: Number(item.KKM) || 0,
                        urutan: Number(item.Urutan || item.Urut) || 0,
                        quizRef: quizRef
                    };
                });

                // Tulis roadmap ke induk
                console.log(`   📝 Saving roadmap for ${basis}...`);
                const rmRes = await assessmentCollectionService.saveRoadmap(basis, roadmap, programType);
                if (!rmRes.success) throw new Error(`Roadmap save failed: ${rmRes.error}`);
                stats.basesProcessed++;

                // B. Quizzes
                const basisQuizzes = groupedQuestions[basis] || [];
                for (const q of basisQuizzes) {
                    const quizId = q.id;
                    const quizData = { ...q };
                    delete quizData.id; // Jangan simpan id di dalam dokumen jika tidak perlu
                    
                    console.log(`   📝 Saving quiz ${quizId}...`);
                    const qRes = await assessmentCollectionService.saveQuiz(basis, quizId, quizData);
                    if (!qRes.success) throw new Error(`Quiz save failed for ${quizId}: ${qRes.error}`);
                    stats.quizzesMigrated++;
                }

                console.log(`✅ Basis ${basis} migrated successfully.`);
            } catch (err) {
                console.error(`❌ Error migrating basis ${basis}:`, err);
                stats.errors++;
            }
        }

        console.log("\n🎉 MIGRATION FINISHED!");
        console.log(`📊 Summary:`);
        console.log(`   - Bases Processed: ${stats.basesProcessed}`);
        console.log(`   - Quizzes Migrated: ${stats.quizzesMigrated}`);
        console.log(`   - Errors: ${stats.errors}`);

        return { success: true, stats };
    } catch (error) {
        console.error("❌ MIGRATION CRASHED:", error);
        return { success: false, error: error.message, stats };
    }
};
