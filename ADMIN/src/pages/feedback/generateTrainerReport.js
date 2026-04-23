/**
 * generateTrainerReport.js
 * Utility untuk mengekspor Laporan Evaluasi Trainer ke file .docx
 * Dijalankan di browser — menggunakan library docx (npm install docx)
 *
 * Cara pakai di komponen React:
 *   import { exportTrainerReportDocx } from '../generateTrainerReport';
 *   await exportTrainerReportDocx(mt, scores, totalResponden);
 */

import {
    Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
    AlignmentType, BorderStyle, WidthType, ShadingType, VerticalAlign,
    HeadingLevel
} from 'docx';

const INDIKATOR = [
    { no: 1, label: 'Opening dan Apersepsi', desc: 'Membuka sesi dengan semangat, menyampaikan agenda, melakukan bridging materi, dan menjelaskan urgensi materi di dunia profesional/industri.', bobot: 10, source: null },
    { no: 2, label: 'Penyampaian Materi', desc: 'Alur penjelasan runut (chunking), memberikan signposting pada konsep penting, instruksi jelas, mengaitkan dengan pengalaman lapangan, dan rutin mengecek pemahaman peserta.', bobot: 25, source: 'mentor_q1' },
    { no: 3, label: 'Engagement / Class Control', desc: 'Interaksi dua arah seimbang (polling/tanya jawab), energi stabil & positif, serta manajemen Q&A yang efektif.', bobot: 15, source: 'mentor_q2' },
    { no: 4, label: 'Demonstrasi dan Praktik', desc: 'Demo fokus pada core skill, menggunakan teknik think-aloud, memberikan contoh benchmark yang baik, serta menunjukkan common mistakes.', bobot: 25, source: 'mentor_q3' },
    { no: 5, label: 'Manajemen Waktu & Pacing', desc: 'Sesi mulai dan berakhir tepat waktu, transisi antar topik mulus, proporsi teori & praktik seimbang.', bobot: 10, source: null },
    { no: 6, label: 'Profesionalisme', desc: 'Tidak melakukan reschedule mendadak, hadir & standby 10-15 menit sebelum sesi, patuh pada aturan.', bobot: 10, source: null },
    { no: 7, label: 'Technical & Grooming', desc: 'Kualitas audio bersih, kamera jernih dengan lighting memadai, koneksi stabil, dan penampilan konsisten profesional.', bobot: 5, source: 'mentor_q4' },
];

/**
 * Export laporan evaluasi trainer ke DOCX dan trigger download browser
 * @param {Object} mt - data trainer dari staff_directory
 * @param {Object} scores - { mentor_q1, mentor_q2, mentor_q3, mentor_q4 } nilai rata-rata
 * @param {number} totalResponden - jumlah peserta yang memberikan feedback
 */
export async function exportTrainerReportDocx(mt, scores, totalResponden, aiSummary = null, metadata = {}) {
    const today = new Date().toLocaleDateString('id-ID', {
        day: 'numeric', month: 'long', year: 'numeric'
    });

    const program = mt.program || mt.linked_classes?.[0] || '—';
    const periode = mt.linked_classes?.join(', ') || '—';

    // ─── Warna & Border Helper ─────────────────────────────────────────────
    const PURPLE_IODA = '652F8E';
    const GOLD_IODA   = 'FFC107';
    const LIGHT_PURPLE = 'F5F0F9';

    const GOLD_BG   = GOLD_IODA;
    const HEADER_BG = PURPLE_IODA;
    const LIGHT_BG  = LIGHT_PURPLE;

    const borderThin = { style: BorderStyle.SINGLE, size: 4, color: 'CCCCCC' };
    const borderNone = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
    const allBordersThin = { top: borderThin, bottom: borderThin, left: borderThin, right: borderThin };
    const allBordersNone = { top: borderNone, bottom: borderNone, left: borderNone, right: borderNone };

    const cell = (text, opts = {}) => new TableCell({
        borders: opts.borders || allBordersThin,
        shading: opts.shading || undefined,
        width: opts.width ? { size: opts.width, type: WidthType.DXA } : undefined,
        verticalAlign: VerticalAlign.CENTER,
        margins: { top: 80, bottom: 80, left: 120, right: 120 },
        columnSpan: opts.span || 1,
        children: String(text ?? '').split('\n').map(line => new Paragraph({
            alignment: opts.align || AlignmentType.LEFT,
            children: [
                new TextRun({
                    text: line,
                    bold: opts.bold || false,
                    size: opts.size || 20,
                    color: opts.color || '222222',
                    font: 'Arial',
                })
            ]
        }))
    });

    const headerCell = (text, width) => new TableCell({
        borders: allBordersThin,
        shading: { fill: GOLD_BG, type: ShadingType.CLEAR },
        width: { size: width, type: WidthType.DXA },
        verticalAlign: VerticalAlign.CENTER,
        margins: { top: 80, bottom: 80, left: 120, right: 120 },
        children: [
            new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ text, bold: true, size: 18, color: '222222', font: 'Arial' })]
            })
        ]
    });

    const bigHeaderCell = (text, span = 1) => new TableCell({
        borders: allBordersThin,
        shading: { fill: GOLD_BG, type: ShadingType.CLEAR },
        columnSpan: span,
        margins: { top: 80, bottom: 80, left: 120, right: 120 },
        children: [
            new Paragraph({
                children: [new TextRun({ text, bold: true, size: 20, color: '222222', font: 'Arial' })]
            })
        ]
    });

    // ─── Tabel Identitas ───────────────────────────────────────────────────
    const W_LABEL = 2000;
    const W_VALUE = 7026;
    const TABLE_W = W_LABEL + W_VALUE;

    const identitasRows = [
        ['LAPORAN EVALUASI TRAINER', ''],
        ['Nama Trainer', mt.name || '—'],
        ['Program', metadata.program || '—'],
        ['Periode', ''],
        ['Daftar Kelas', metadata.daftarKelas || '—'],
        ['Jumlah Responden', `${totalResponden} peserta`],
        ['Tanggal Export', today],
    ];

    const tableIdentitas = new Table({
        width: { size: TABLE_W, type: WidthType.DXA },
        columnWidths: [W_LABEL, W_VALUE],
        rows: identitasRows.map((row, idx) => new TableRow({
            children: idx === 0
                ? [new TableCell({
                    borders: allBordersThin,
                    shading: { fill: HEADER_BG, type: ShadingType.CLEAR },
                    columnSpan: 2,
                    margins: { top: 100, bottom: 100, left: 140, right: 140 },
                    children: [new Paragraph({
                        alignment: AlignmentType.CENTER,
                        children: [new TextRun({ text: row[0], bold: true, size: 24, color: 'FFFFFF', font: 'Arial' })]
                    })]
                })]
                : [
                    cell(row[0], { bold: true, width: W_LABEL, shading: { fill: LIGHT_BG, type: ShadingType.CLEAR } }),
                    cell(row[1], { width: W_VALUE }),
                ]
        }))
    });

    // ─── Tabel Ringkasan Performa ──────────────────────────────────────────
    const COL_NO    = 500;
    const COL_IND   = 2000;
    const COL_DESC  = 3000;
    const COL_BOBOT = 700;
    const COL_SKOR  = 900;
    const COL_KET   = 1926;
    const PERF_W    = COL_NO + COL_IND + COL_DESC + COL_BOBOT + COL_SKOR + COL_KET;

    const tablePerforma = new Table({
        width: { size: PERF_W, type: WidthType.DXA },
        columnWidths: [COL_NO, COL_IND, COL_DESC, COL_BOBOT, COL_SKOR, COL_KET],
        rows: [
            new TableRow({ children: [bigHeaderCell('I. RINGKASAN PERFORMA', 6)] }),
            new TableRow({
                children: [
                    headerCell('No', COL_NO),
                    headerCell('Indikator', COL_IND),
                    headerCell('Deskripsi', COL_DESC),
                    headerCell('Bobot', COL_BOBOT),
                    headerCell('Skor (1-4)', COL_SKOR),
                    headerCell('Keterangan', COL_KET),
                ]
            }),
            ...INDIKATOR.map((ind) => {
                const score = ind.source ? scores[ind.source] : null;
                const scoreTxt = score !== null && score !== undefined ? score.toFixed(2) : '—';
                const ketTxt = !ind.source
                    ? '[Harus dinilai Oleh PIC Product]'
                    : (score !== null ? `Rata-rata ${totalResponden} peserta` : 'Belum ada data');
                const rowBg = !ind.source ? 'FFFBF0' : 'FFFFFF';

                return new TableRow({
                    children: [
                        cell(String(ind.no), { width: COL_NO, align: AlignmentType.CENTER, shading: { fill: rowBg, type: ShadingType.CLEAR } }),
                        cell(ind.label, { width: COL_IND, bold: true, shading: { fill: rowBg, type: ShadingType.CLEAR } }),
                        cell(ind.desc, { width: COL_DESC, size: 18, shading: { fill: rowBg, type: ShadingType.CLEAR } }),
                        cell(`${ind.bobot}%`, { width: COL_BOBOT, align: AlignmentType.CENTER, shading: { fill: rowBg, type: ShadingType.CLEAR } }),
                        cell(scoreTxt, { width: COL_SKOR, align: AlignmentType.CENTER, bold: score !== null, shading: { fill: rowBg, type: ShadingType.CLEAR } }),
                        cell(ketTxt, { width: COL_KET, size: 16, color: !ind.source ? '652F8E' : '555555', shading: { fill: rowBg, type: ShadingType.CLEAR } }),
                    ]
                });
            })
        ]
    });

    // ─── Tabel Strength & Improvement (kosong, untuk diisi manual) ────────
    const SI_LABEL = 900;
    const SI_ASPEK = 3600;
    const SI_KET   = 4526;
    const SI_W     = SI_LABEL + SI_ASPEK + SI_KET;

    // ─── Helper: buat row data dari AI atau row kosong ────────────────────
    const dataOrEmptyRow = (items, col2Key, col3Key) => {
        if (items && items.length > 0) {
            return items.map((item, i) => new TableRow({
                children: [
                    cell(String(i + 1), { width: SI_LABEL, align: AlignmentType.CENTER }),
                    cell(item[col2Key] || '', { width: SI_ASPEK }),
                    cell(item[col3Key] || '', { width: SI_KET }),
                ]
            }));
        }
        return [1, 2, 3].map(n => new TableRow({
            height: { value: 500, rule: 'atLeast' },
            children: [
                cell(String(n), { width: SI_LABEL, align: AlignmentType.CENTER }),
                cell('', { width: SI_ASPEK }),
                cell('', { width: SI_KET }),
            ]
        }));
    };

    const tableSI = new Table({
        width: { size: SI_W, type: WidthType.DXA },
        columnWidths: [SI_LABEL, SI_ASPEK, SI_KET],
        rows: [
            new TableRow({ children: [bigHeaderCell('II. STRENGTH & IMPROVEMENT', 3)] }),
            new TableRow({
                children: [new TableCell({
                    borders: allBordersThin,
                    shading: { fill: GOLD_BG, type: ShadingType.CLEAR },
                    columnSpan: 3,
                    margins: { top: 80, bottom: 80, left: 120, right: 120 },
                    children: [
                        new Paragraph({ children: [new TextRun({ text: 'I. STRENGTH', bold: true, size: 20, color: '222222', font: 'Arial' })] }),
                        new Paragraph({ children: [new TextRun({ text: '(Aspek yang Sudah Baik)', size: 18, color: '555555', font: 'Arial' })] }),
                    ]
                })]
            }),
            new TableRow({ children: [headerCell('No', SI_LABEL), headerCell('Aspek', SI_ASPEK), headerCell('Kutipan Feedback Peserta', SI_KET)] }),
            ...dataOrEmptyRow(aiSummary?.strengths, 'aspek', 'kutipan'),
            new TableRow({
                children: [new TableCell({
                    borders: allBordersThin,
                    shading: { fill: GOLD_BG, type: ShadingType.CLEAR },
                    columnSpan: 3,
                    margins: { top: 80, bottom: 80, left: 120, right: 120 },
                    children: [
                        new Paragraph({ children: [new TextRun({ text: 'II. IMPROVEMENT', bold: true, size: 20, color: '222222', font: 'Arial' })] }),
                        new Paragraph({ children: [new TextRun({ text: '(Aspek yang Perlu Ditingkatkan)', size: 18, color: '555555', font: 'Arial' })] }),
                    ]
                })]
            }),
            new TableRow({ children: [headerCell('No', SI_LABEL), headerCell('Aspek', SI_ASPEK), headerCell('Action Plan', SI_KET)] }),
            ...dataOrEmptyRow(aiSummary?.improvements, 'aspek', 'action_plan'),
        ]
    });

    // ─── Tabel Kelanjutan Kerjasama (PIC Only) ────────────────────────────
    const W_KAT = 5000;
    const W_PIL = 1000;
    const W_CAT = 3026;
    const KJ_W  = W_KAT + W_PIL + W_CAT;

    const tableKerjasama = new Table({
        width: { size: KJ_W, type: WidthType.DXA },
        columnWidths: [W_KAT, W_PIL, W_CAT],
        rows: [
            new TableRow({ children: [bigHeaderCell('III. KELANJUTAN KERJASAMA', 3)] }),
            new TableRow({
                children: [
                    headerCell('Kategori', W_KAT),
                    headerCell('Pilihan', W_PIL),
                    headerCell('Catatan', W_CAT),
                ]
            }),
            new TableRow({
                children: [
                    cell('DILANJUTKAN\n(Performa konsisten sangat baik dan memenuhi standar)', { width: W_KAT, bold: true, size: 18 }),
                    cell('▢', { width: W_PIL, align: AlignmentType.CENTER, size: 24 }),
                    cell('', { width: W_CAT }),
                ]
            }),
            new TableRow({
                children: [
                    cell('DILANJUTKAN DENGAN CATATAN PERBAIKAN\n(Performa cukup, namun ada area yang perlu ditingkatkan)', { width: W_KAT, bold: true, size: 18 }),
                    cell('▢', { width: W_PIL, align: AlignmentType.CENTER, size: 24 }),
                    cell('', { width: W_CAT }),
                ]
            }),
            new TableRow({
                children: [
                    cell('TIDAK DILANJUTKAN\n(Performa belum memenuhi standar yang dibutuhkan)', { width: W_KAT, bold: true, size: 18 }),
                    cell('▢', { width: W_PIL, align: AlignmentType.CENTER, size: 24 }),
                    cell('', { width: W_CAT }),
                ]
            }),
        ]
    });

    // ─── Buat Dokumen ──────────────────────────────────────────────────────
    const docFile = new Document({
        styles: { default: { document: { run: { font: 'Arial', size: 20 } } } },
        sections: [{
            properties: {
                page: {
                    size: { width: 11906, height: 16838 },
                    margin: { top: 720, right: 720, bottom: 720, left: 720 }
                }
            },
            children: [
                new Paragraph({
                    alignment: AlignmentType.CENTER,
                    spacing: { after: 200 },
                    children: [new TextRun({ text: 'LAPORAN EVALUASI MASTER TRAINER', bold: true, size: 28, font: 'Arial', color: PURPLE_IODA })]
                }),
                new Paragraph({
                    alignment: AlignmentType.CENTER,
                    spacing: { after: 400 },
                    children: [new TextRun({ text: `IODA Academy — Dicetak: ${today}`, size: 20, font: 'Arial', color: '888888' })]
                }),
                tableIdentitas,
                new Paragraph({ spacing: { after: 400 } }),
                tablePerforma,
                new Paragraph({ spacing: { after: 400 } }),
                tableSI,
                new Paragraph({ spacing: { after: 400 } }),
                tableKerjasama,
                new Paragraph({ spacing: { after: 200 } }),
                new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    children: [new TextRun({ text: 'Dokumen ini digenerate otomatis dari sistem IODA Academy.', size: 16, color: 'AAAAAA', italics: true, font: 'Arial' })]
                }),
            ]
        }]
    });

    // ─── Download ──────────────────────────────────────────────────────────
    const blob = await Packer.toBlob(docFile);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Laporan_Evaluasi_${(mt.name || 'trainer').replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.docx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}
