/**
 * feedbackUtils.js
 * Kumpulan konstanta dan helper untuk mengolah data feedback ioda.
 */

export const CM_SCORE_MAP = { A: 4, B: 3, C: 2, D: 1 };

export const CM_SCORE_LABEL = { 
    A: 'Sangat Baik (A)', 
    B: 'Baik (B)', 
    C: 'Cukup (C)', 
    D: 'Kurang (D)' 
};

export const CM_SCORE_COLOR = { 
    A: '#16a34a', 
    B: '#2563eb', 
    C: '#d97706', 
    D: '#dc2626' 
};

export const LIKERT_LABEL = { 
    1: 'Sangat Tidak Setuju', 
    2: 'Tidak Setuju', 
    3: 'Setuju', 
    4: 'Sangat Setuju' 
};

export const LIKERT_COLOR = { 
    1: '#dc2626', 
    2: '#d97706', 
    3: '#2563eb', 
    4: '#16a34a' 
};

export const PROGRAM_LABEL = { 
    USERS_BOOTCAMP: 'BOOTCAMP', 
    BOOTCAMP: 'BOOTCAMP', 
    USERS_WPB: 'WPB', 
    WPB: 'WPB', 
    USERS_VL: 'VIDEO LEARNING' 
};

export const getScoreColor = (pct) => {
    if (pct >= 75) return '#16a34a'; // Green
    if (pct >= 50) return '#2563eb'; // Blue
    if (pct >= 25) return '#d97706'; // Amber
    return '#dc2626'; // Red
};

export const toPercent = (score, max = 4) => (score > 0 ? Math.round(((score - 1) / (max - 1)) * 100) : 0);

export const normalizeProgram = (prog) => {
    const p = String(prog || 'Lainnya').toUpperCase();
    return PROGRAM_LABEL[p] || p;
};

export const calcCMAvg = (docs) => {
    if (!docs.length) return 0;
    let sum = 0, count = 0;
    docs.forEach(d => {
        const s = (CM_SCORE_MAP[d.cm_informasi] || 0) + (CM_SCORE_MAP[d.cm_live] || 0) + (CM_SCORE_MAP[d.cm_responsivitas] || 0);
        if (s > 0) { sum += s / 3; count++; }
    });
    return count ? +(sum / count).toFixed(2) : 0;
};

export const calcMentorAvg = (docs) => {
    if (!docs.length) return 0;
    let total = 0, count = 0;
    docs.forEach(d => {
        const vals = [d.mentor_q1, d.mentor_q2, d.mentor_q3, d.mentor_q4].filter(v => v > 0);
        if (vals.length) { 
            total += vals.reduce((a, b) => a + b, 0) / vals.length; 
            count++; 
        }
    });
    return count ? +(total / count).toFixed(2) : 0;
};

export const calcMateriAvg = (docs) => {
    if (!docs.length) return 0;
    const vals = docs.map(d => d.materi_rating || 0).filter(v => v > 0);
    return vals.length ? +(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2) : 0;
};

export const extractBasis = (k) => {
    if (!k) return '';
    const s = String(k).trim();
    // Cari bagian alfabet di awal (misal: DFS5 -> DFS, WPB-01 -> WPB)
    const match = s.match(/^([A-Za-z]+)/);
    return match ? match[1].toUpperCase() : s.toUpperCase();
};
