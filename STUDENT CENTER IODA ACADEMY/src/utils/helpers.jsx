import React from 'react';
import { toZonedTime } from 'date-fns-tz';

// ... existing code ...

// Constant untuk WIB timezone
const WIB_TIMEZONE = 'Asia/Jakarta';

// DICTIONARIES
const MONTH_MAP = {
    // ID
    'januari': 0, 'februari': 1, 'maret': 2, 'april': 3, 'mei': 4, 'juni': 5,
    'juli': 6, 'agustus': 7, 'september': 8, 'oktober': 9, 'november': 10, 'desember': 11,
    'jan': 0, 'feb': 1, 'mar': 2, 'apr': 3, 'jun': 5, 'jul': 6, 'agu': 7, 'sep': 8, 'okt': 9, 'nov': 10, 'des': 11,
    // EN
    'january': 0, 'february': 1, 'march': 2, 'may': 4, 'june': 5, 'july': 6,
    'august': 7, 'september': 8, 'october': 9, 'november': 10, 'december': 11,
    'aug': 7, 'oct': 9, 'dec': 11
};

/**
 * SMART DATE PARSER - FORCE WIB TIMEZONE
 * Mampu membaca format:
 * - 21 Januari 2026 (ID)
 * - 21 January 2026 (EN)
 * - 21/01/2026 atau 21-01-2026
 * - Firebase Timestamp
 * SEMUA DATE AKAN DI-INTERPRET SEBAGAI WIB TIMEZONE
 */
export const smartParseDate = (input) => {
    if (!input) return null;

    let parsedDate = null;

    // 1. Handle Firebase Timestamp (Object with seconds)
    if (input && typeof input === 'object' && input.toDate) {
        parsedDate = input.toDate();
    } else if (input instanceof Date) {
        parsedDate = input;
    }
    // 2. Handle String
    else if (typeof input === 'string') {
        const cleanInput = input.trim().toLowerCase();

        // PATTERN A: DD Month YYYY (21 Januari 2026)
        const textMatch = cleanInput.match(/^(\d{1,2})\s+([a-z]+)\s+(\d{4})/);
        if (textMatch) {
            const [_, day, monthStr, year] = textMatch;
            const monthIndex = MONTH_MAP[monthStr];
            if (monthIndex !== undefined) {
                // Create date dengan interpretasi WIB
                // Gunakan format ISO string dengan timezone offset WIB (+07:00)
                const dateStr = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}T00:00:00+07:00`;
                parsedDate = new Date(dateStr);
            }
        }

        // PATTERN B: DD/MM/YYYY or DD-MM-YYYY
        if (!parsedDate) {
            const numMatch = cleanInput.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
            if (numMatch) {
                const [_, day, month, year] = numMatch;
                // Create date dengan interpretasi WIB
                const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T00:00:00+07:00`;
                parsedDate = new Date(dateStr);
            }
        }

        // PATTERN C: ISO Standard or Fallback
        if (!parsedDate) {
            const isoTry = new Date(input);
            if (!isNaN(isoTry.getTime())) {
                parsedDate = isoTry;
            }
        }
    }

    // Return parsed date
    if (parsedDate && !isNaN(parsedDate.getTime())) {
        return parsedDate;
    }

    return null; // Failed to parse
};

export const formatDateIndonesian = (date) => {
    const d = smartParseDate(date);
    if (!d) return '-';

    // Format: Senin, 16 Januari 2026 22:46 WIB
    return new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta', // Fixed WIB (GMT+7)
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        //        hour: '2-digit',   // Optional: Uncomment jika mau jam
        //        minute: '2-digit', // Optional: Uncomment jika mau menit
        hour12: false,
        timeZoneName: 'short'
    }).format(d).replace('pukul', '').trim();
};

/**
 * Format Firestore Timestamp to WIB String
 * Khusus untuk timestamp dari Firebase (submittedAt, reviewedAt, dll)
 * @param {Timestamp} firestoreTimestamp - Firestore Timestamp object
 * @param {boolean} includeTime - Include time (default: true)
 * @returns {string} Formatted date in WIB
 */
export const formatFirestoreTimestamp = (firestoreTimestamp, includeTime = true) => {
    if (!firestoreTimestamp) return '-';

    // Handle Firestore Timestamp object (.toDate() method)
    const date = firestoreTimestamp.toDate ? firestoreTimestamp.toDate() : new Date(firestoreTimestamp);

    if (isNaN(date.getTime())) return '-';

    const options = {
        timeZone: 'Asia/Jakarta', // Force WIB
        year: 'numeric',
        month: 'long',
        day: 'numeric',
    };

    if (includeTime) {
        options.hour = '2-digit';
        options.minute = '2-digit';
        options.hour12 = false;
    }

    return date.toLocaleString('id-ID', options);
};

/**
 * LOGIKA DEADLINE PROJECT (REVIEW)
 * Aturan:
 * 1. Base: Tanggal Sesi Terakhir + 14 Hari (2 Minggu)
 * 2. Syarat: Harus melewati MINIMAL 2x Sabtu & 2x Minggu
 * 3. Jika tidak terpenuhi, tambah 7 hari lagi.
 */
export const calculateServiceDeadline = (startDateStr) => {
    const startDate = smartParseDate(startDateStr);
    if (!startDate) return null;

    let deadline = new Date(startDate);
    deadline.setUTCDate(deadline.getUTCDate() + 14); // Base 2 weeks - use UTC methods

    // Validate 2 Sats & 2 Suns between start and deadline
    let saturdays = 0;
    let sundays = 0;

    // Iterate from start to deadline
    let current = new Date(startDate);

    // Safety loop guard
    const maxLoop = 60;
    let loopCount = 0;

    while (current <= deadline && loopCount < maxLoop) {
        const day = current.getUTCDay(); // Use UTC day to avoid timezone issues
        if (day === 6) saturdays++; // 6 = Sabtu
        if (day === 0) sundays++;   // 0 = Minggu

        current.setUTCDate(current.getUTCDate() + 1); // Use UTC methods
        loopCount++;
    }

    // If requirement not met, extend by 1 week
    if (saturdays < 2 || sundays < 2) {
        deadline.setUTCDate(deadline.getUTCDate() + 7); // Use UTC methods
    }

    return deadline;
};

/**
 * LOGIKA DEADLINE ASSESSMENT - FORCE WIB TIMEZONE
 * Aturan: Tanggal Sesi Terakhir + 2 Hari
 * Deadline diset ke akhir hari (23:59:59) WIB
 */
export const calculateAssessmentDeadline = (startDateStr) => {
    const startDate = smartParseDate(startDateStr);
    if (!startDate) return null;

    // ========================================
    // ⚠️ TEMPORARY HARDCODE - DELETE AFTER 1 FEB 2026 ⚠️
    // Extension untuk siswa terdampak error website 28-30 Jan 2026
    // Deadline diperpanjang jadi 1 Februari 2026 pukul 23:59 WIB
    // 
    // TODO: HAPUS BLOCK INI SETELAH 1 FEBRUARI 2026!
    // ========================================
    const startDateUTC = new Date(startDate);
    const year = startDateUTC.getUTCFullYear();
    const month = startDateUTC.getUTCMonth(); // 0 = Jan
    const day = startDateUTC.getUTCDate();

    // Check if date is 28, 29, or 30 January 2026
    if (year === 2026 && month === 0 && (day === 28 || day === 29 || day === 30)) {
        // Override: Set deadline to 1 February 2026 23:59:59 WIB
        // 1 Feb 2026 00:00 WIB = 2026-01-31T17:00:00Z (UTC)
        // Add 23:59:59 to get end of day
        return new Date('2026-02-01T16:59:59.999Z'); // 1 Feb 2026 23:59:59 WIB
    }
    // ========================================
    // END OF TEMPORARY HARDCODE
    // ========================================

    // Add 2 days menggunakan UTC methods untuk avoid timezone drift
    let deadline = new Date(startDate);
    deadline.setUTCDate(deadline.getUTCDate() + 2);
    deadline.setUTCHours(23, 59, 59, 999); // Set ke akhir hari UTC

    return deadline;
};

// NEW: Simple Text Formatter
export const formatReviewText = (text) => {
    if (!text) return null;

    // 1. Split lines
    const lines = text.split('\n');

    return (
        <div className="space-y-1 text-left">
            {lines.map((line, idx) => {
                const trimmed = line.trim();

                // Helper to parse bold: *text* or **text**
                const parseBold = (str) => {
                    const parts = str.split(/(\*\*.*?\*\*|\*.*?\*)/g);
                    return parts.map((part, i) => {
                        if (part.startsWith('**') && part.endsWith('**')) {
                            return <strong key={i}>{part.slice(2, -2)}</strong>;
                        }
                        if (part.startsWith('*') && part.endsWith('*')) {
                            return <strong key={i}>{part.slice(1, -1)}</strong>;
                        }
                        return part;
                    });
                };

                // A. Bullet List (-)
                if (trimmed.startsWith('- ')) {
                    return (
                        <div key={idx} className="flex gap-2 ml-4">
                            <span className="shrink-0">•</span>
                            <span>{parseBold(trimmed.substring(2))}</span>
                        </div>
                    );
                }

                // B. Numbered List (1. )
                const numMatch = trimmed.match(/^(\d+)\.\s+(.*)/);
                if (numMatch) {
                    return (
                        <div key={idx} className="flex gap-2 ml-4">
                            <span className="shrink-0 font-bold">{numMatch[1]}.</span>
                            <span>{parseBold(numMatch[2])}</span>
                        </div>
                    );
                }

                // C. Empty line -> Spacer
                if (!trimmed) {
                    return <div key={idx} className="h-2"></div>;
                }

                // D. Normal Paragraph
                return (
                    <p key={idx} className="text-gray-700 leading-relaxed">
                        {parseBold(line)}
                    </p>
                );
            })}
        </div>
    );
};

// NEW: Helper Link Embedder (Mencegah Blank Screen)
export const getEmbedUrl = (url) => {
    if (!url) return '';

    // 1. YouTube
    if (url.includes('youtu')) {
        const videoIdMatch = url.match(/(?:youtu\.be\/|youtube\.com\/.*v=|youtube\.com\/embed\/)([^&?]*)/);
        const videoId = videoIdMatch ? videoIdMatch[1] : null;
        if (videoId) {
            return `https://www.youtube.com/embed/${videoId}?rel=0&modestbranding=1`;
        }
    }

    // 2. Google Drive
    if (url.includes('drive.google.com')) {
        return url.replace('/view', '/preview').replace('/edit', '/preview');
    }

    return url;
};
