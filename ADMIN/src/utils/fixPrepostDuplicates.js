import { collection, getDocs, doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../lib/firebase';

/**
 * fixPrepostDuplicates
 *
 * Scans all PREPOST quiz documents in assessment/{basis}/quizzes/.
 * Idempotent — skips documents that already have prepost_mode set.
 *
 * CASE 1 — Duplicate questions (Pretest text == Posttest text, ≥70% match):
 *   → Deduplicate soal_list (keep Pretest items only)
 *   → Retag each item's Tipe_Soal → "Prepost"  (neutral, used for both)
 *   → Set prepost_mode: "shared" on the document
 *
 * CASE 2 — Genuinely different Pretest & Posttest questions:
 *   → Do NOT modify soal_list
 *   → Set prepost_mode: "separate" on the document
 */
export const fixPrepostDuplicates = async (onProgress = () => {}) => {
    const stats = { processed: 0, fixed: 0, skipped: 0, errors: 0 };

    try {
        onProgress('🔍 Mengambil daftar basis dari collection assessment...');

        const assessmentSnap = await getDocs(collection(db, 'assessment'));
        const bases = assessmentSnap.docs.map(d => d.id);

        onProgress(`📦 Ditemukan ${bases.length} basis. Mulai scan PREPOST...\n`);

        for (const basis of bases) {
            try {
                const quizzesSnap = await getDocs(
                    collection(db, 'assessment', basis, 'quizzes')
                );

                for (const quizDoc of quizzesSnap.docs) {
                    const quizId = quizDoc.id;
                    if (!quizId.toLowerCase().includes('prepost')) continue;

                    const data = quizDoc.data();
                    const soalList = data.soal_list || [];

                    // Check if soal_list is already fully retagged (all Tipe_Soal === "Prepost")
                    const stillHasOldTags = soalList.some(item => {
                        const tipe = (item.Tipe_Soal || item.tipe_soal || '').toLowerCase();
                        return tipe === 'pretest' || tipe === 'posttest';
                    });

                    // Skip ONLY if prepost_mode is set AND soal_list is already clean
                    if (data.prepost_mode && !stillHasOldTags) {
                        onProgress(`⏭️  ${quizId} — sudah bersih (prepost_mode: "${data.prepost_mode}"), skip.`);
                        stats.skipped++;
                        continue;
                    }

                    // If prepost_mode set but soal_list still dirty → re-process
                    if (data.prepost_mode && stillHasOldTags) {
                        onProgress(`🔄 ${quizId} — prepost_mode ada tapi soal_list masih ada tag lama, re-process...`);
                    }

                    if (soalList.length === 0) {
                        onProgress(`⚠️  ${quizId} — soal_list kosong, skip.`);
                        stats.skipped++;
                        continue;
                    }

                    // Split items by type
                    const pretestItems  = soalList.filter(isPre);
                    const posttestItems = soalList.filter(isPost);
                    const otherItems    = soalList.filter(i => !isPre(i) && !isPost(i));

                    const isDup = areDuplicates(pretestItems, posttestItems);
                    const quizRef = doc(db, 'assessment', basis, 'quizzes', quizId);

                    if (isDup) {
                        // Deduplicate & retag: use Pretest items + untagged items → Tipe_Soal = "Prepost"
                        const uniqueItems = deduplicateAndRetag([...pretestItems, ...otherItems]);

                        onProgress(`✅ ${quizId}`);
                        onProgress(`   Sebelum : ${soalList.length} soal  (${pretestItems.length} Pretest + ${posttestItems.length} Posttest)`);
                        onProgress(`   Sesudah : ${uniqueItems.length} soal unik  →  Tipe_Soal = "Prepost"`);
                        onProgress(`   Mode    : SHARED ✔\n`);

                        await updateDoc(quizRef, {
                            soal_list: uniqueItems,
                            prepost_mode: 'shared',
                            fixed_at: serverTimestamp()
                        });
                        stats.fixed++;

                    } else {
                        onProgress(`📌 ${quizId} — soal Pre & Post BERBEDA → Mode: SEPARATE\n`);

                        await updateDoc(quizRef, {
                            prepost_mode: 'separate',
                            fixed_at: serverTimestamp()
                        });
                        stats.skipped++;
                    }

                    stats.processed++;
                }

            } catch (err) {
                onProgress(`❌ Error pada basis ${basis}: ${err.message}\n`);
                stats.errors++;
            }
        }

        onProgress('━━━━━━━━━━━━━━━━━━━━━━━━━');
        onProgress('🎉 Selesai!');
        onProgress(`   Processed : ${stats.processed}`);
        onProgress(`   Fixed     : ${stats.fixed}`);
        onProgress(`   Skipped   : ${stats.skipped}`);
        onProgress(`   Errors    : ${stats.errors}`);

        return { success: true, stats };

    } catch (err) {
        onProgress(`❌ CRASH: ${err.message}`);
        return { success: false, error: err.message, stats };
    }
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

function isPre(item) {
    const tipe  = (item.Tipe_Soal || item.tipe_soal || '').toLowerCase();
    const idKom = (item.ID_Kompetensi || item.id_kompetensi || '').toLowerCase();
    return tipe.includes('pre') || idKom === 'intro';
}

function isPost(item) {
    const tipe  = (item.Tipe_Soal || item.tipe_soal || '').toLowerCase();
    const idKom = (item.ID_Kompetensi || item.id_kompetensi || '').toLowerCase();
    return tipe.includes('post') || idKom === 'final';
}

function cleanText(s) {
    return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Returns true if pretestItems & posttestItems share ≥70% of the same questions
 * (compared by Pertanyaan text).
 */
function areDuplicates(pretestItems, posttestItems) {
    if (pretestItems.length === 0 || posttestItems.length === 0) return false;
    const preTexts  = new Set(pretestItems.map(i  => cleanText(i.Pertanyaan)));
    const postTexts = new Set(posttestItems.map(i => cleanText(i.Pertanyaan)));
    let matchCount  = 0;
    for (const t of preTexts) { if (postTexts.has(t)) matchCount++; }
    const threshold = Math.min(preTexts.size, postTexts.size) * 0.7;
    return matchCount >= threshold;
}

/**
 * Deduplicate items by Pertanyaan text, then retag each item's Tipe_Soal → "Prepost".
 * ID_Kompetensi is preserved as-is (it stays "Intro" from original Pretest items,
 * but the prepost_mode: "shared" flag is what the client reads, not this field).
 */
function deduplicateAndRetag(items) {
    const seen   = new Set();
    const result = [];
    for (const item of items) {
        const key = cleanText(item.Pertanyaan);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        result.push({ ...item, Tipe_Soal: 'Prepost' });
    }
    return result;
}
