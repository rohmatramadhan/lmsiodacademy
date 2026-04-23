/**
 * Utility functions untuk parsing dan formatting tanggal
 * Mendukung berbagai format input dengan smart detection
 */

/**
 * Smart Date Parser - Mendeteksi format tanggal otomatis
 * Support format: DD/MM/YYYY, DD-MM-YYYY, DD,MM,YYYY atau kombinasi apapun
 * @param {string} dateStr - String tanggal dari Excel atau input user
 * @returns {string} - Tanggal dalam format DD/MM/YYYY atau null jika invalid
 */
export function parseSmartDate(dateStr) {
    if (!dateStr) return null;

    // Jika sudah dalam format Date object dari Excel
    if (dateStr instanceof Date) {
        const day = String(dateStr.getDate()).padStart(2, '0');
        const month = String(dateStr.getMonth() + 1).padStart(2, '0');
        const year = dateStr.getFullYear();
        return `${day}/${month}/${year}`;
    }

    // Convert ke string dan trim
    const str = String(dateStr).trim();
    if (!str) return null;

    // Deteksi Excel Serial Number (angka bulat antara 1 - 100000)
    // Excel menyimpan tanggal sebagai serial number (1 = 1 Jan 1900)
    const numValue = Number(str);
    if (!isNaN(numValue) && numValue > 0 && numValue < 100000 && str.indexOf('/') === -1 && str.indexOf('-') === -1 && str.indexOf(',') === -1) {
        // Convert Excel serial number ke JavaScript Date
        // Excel epoch: 1 Jan 1900, JavaScript epoch: 1 Jan 1970
        // Excel has a bug: treats 1900 as leap year, so we adjust
        const excelEpochUtc = Date.UTC(1899, 11, 30); // 30 Dec 1899 in UTC
        const jsDate = new Date(excelEpochUtc + Math.floor(numValue) * 24 * 60 * 60 * 1000);

        const day = String(jsDate.getUTCDate()).padStart(2, '0');
        const month = String(jsDate.getUTCMonth() + 1).padStart(2, '0');
        const year = jsDate.getUTCFullYear();

        return `${day}/${month}/${year}`;
    }

    // Deteksi pemisah (/, -, atau ,)
    let separator = '/';
    if (str.includes('-')) separator = '-';
    else if (str.includes(',')) separator = ',';

    // Split berdasarkan pemisah
    const parts = str.split(separator).map(p => p.trim());

    // Harus ada 3 bagian: DD, MM, YYYY
    if (parts.length !== 3) return null;

    const [day, month, year] = parts.map(p => parseInt(p, 10));

    // Validasi range
    if (isNaN(day) || isNaN(month) || isNaN(year)) return null;
    if (day < 1 || day > 31) return null;
    if (month < 1 || month > 12) return null;
    if (year < 1900 || year > 2100) return null; // Range logis

    // Format ke DD/MM/YYYY
    const formattedDay = String(day).padStart(2, '0');
    const formattedMonth = String(month).padStart(2, '0');

    return `${formattedDay}/${formattedMonth}/${year}`;
}

/**
 * Validasi apakah string adalah tanggal valid
 * @param {string} dateStr - String tanggal
 * @returns {boolean} - True jika valid
 */
export function isValidDate(dateStr) {
    return parseSmartDate(dateStr) !== null;
}

/**
 * Convert tanggal DD/MM/YYYY ke ISO format untuk Firestore timestamp
 * @param {string} dateStr - String tanggal format DD/MM/YYYY
 * @returns {string} - ISO string atau null
 */
export function dateToISO(dateStr) {
    const parsed = parseSmartDate(dateStr);
    if (!parsed) return null;

    const [day, month, year] = parsed.split('/');
    const date = new Date(year, month - 1, day);

    return date.toISOString();
}

/**
 * Format timestamp untuk display (24 Jan 2026, 12:34)
 * @param {string|Date} timestamp - ISO string atau Date object
 * @returns {string} - Formatted string
 */
export function formatDisplayDate(timestamp) {
    if (!timestamp) return '-';

    const date = timestamp instanceof Date ? timestamp : new Date(timestamp);

    return date.toLocaleString('id-ID', {
        timeZone: 'Asia/Jakarta', // WIB (GMT+7)
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
}

/**
 * Format tanggal ke DD/MM/YYYY untuk display
 * @param {string|Date} date - ISO string atau Date object
 * @returns {string} - DD/MM/YYYY
 */
export function formatDateDDMMYYYY(date) {
    if (!date) return '-';

    const d = date instanceof Date ? date : new Date(date);
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();

    return `${day}/${month}/${year}`;
}

/**
 * Convert berbagai format tanggal ke YYYY-MM-DD untuk HTML date input
 * Support: DD/MM/YYYY, DD-MM-YYYY, "24 Januari 2026", ISO string, Firebase Timestamp
 * @param {string|Date|Object} dateInput - Tanggal dalam berbagai format
 * @returns {string} - Format YYYY-MM-DD atau empty string jika invalid
 */
export function toInputDateFormat(dateInput) {
    if (!dateInput) return '';

    // Handle Firebase Timestamp object
    if (dateInput && typeof dateInput.toDate === 'function') {
        const d = dateInput.toDate();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    // Handle Date object
    if (dateInput instanceof Date) {
        return `${dateInput.getFullYear()}-${String(dateInput.getMonth() + 1).padStart(2, '0')}-${String(dateInput.getDate()).padStart(2, '0')}`;
    }

    const str = String(dateInput).trim();
    if (!str) return '';

    // Jika sudah format YYYY-MM-DD, langsung return
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
        return str;
    }

    // Format DD/MM/YYYY atau DD-MM-YYYY
    const slashMatch = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (slashMatch) {
        const [, day, month, year] = slashMatch;
        return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
    }

    // Format Indonesia: "24 Januari 2026" atau "24 Jan 2026"
    const bulanIndo = {
        'januari': '01', 'jan': '01',
        'februari': '02', 'feb': '02',
        'maret': '03', 'mar': '03',
        'april': '04', 'apr': '04',
        'mei': '05', 'may': '05',
        'juni': '06', 'jun': '06',
        'juli': '07', 'jul': '07',
        'agustus': '08', 'agt': '08', 'aug': '08',
        'september': '09', 'sep': '09',
        'oktober': '10', 'okt': '10', 'oct': '10',
        'november': '11', 'nov': '11',
        'desember': '12', 'des': '12', 'dec': '12'
    };

    const indoMatch = str.match(/^(\d{1,2})\s+(\w+)\s+(\d{4})$/i);
    if (indoMatch) {
        const [, day, monthName, year] = indoMatch;
        const month = bulanIndo[monthName.toLowerCase()];
        if (month) {
            return `${year}-${month}-${day.padStart(2, '0')}`;
        }
    }

    // Try ISO format parse
    try {
        const d = new Date(str);
        if (!isNaN(d.getTime())) {
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        }
    } catch (e) {
        // ignore
    }

    return '';
}
