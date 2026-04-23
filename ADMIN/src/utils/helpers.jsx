import React from 'react';

// ... existing code ...

export const formatDateIndonesian = (date) => {
    if (!date) return '-';
    // Handle Firestore Timestamp or Date object or String
    const d = date.toDate ? date.toDate() : new Date(date);

    // Format: Day, DD Month YYYY HH:mm Zone
    // Example: Senin, 16 Januari 2026 22:46 WIB
    return new Intl.DateTimeFormat('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZoneName: 'short'
    }).format(d).replace('pukul', '').trim(); // Remove 'pukul' if present in some implementations
};

/**
 * Calculate Service Deadline (14 days base)
 * Rule: Must include at least 2 Saturdays and 2 Sundays.
 * If not, extend by 7 days.
 */
export const calculateServiceDeadline = (startDateStr) => {
    if (!startDateStr) return null;

    const startDate = new Date(startDateStr);
    let deadline = new Date(startDate);
    deadline.setDate(deadline.getDate() + 14); // Base 2 weeks

    // Validate 2 Sats & 2 Suns
    let saturdays = 0;
    let sundays = 0;

    // Iterate from start to deadline
    let current = new Date(startDate);
    while (current <= deadline) {
        const day = current.getDay();
        if (day === 6) saturdays++;
        if (day === 0) sundays++;
        current.setDate(current.getDate() + 1);
    }

    // If requirement not met, extend by 1 week
    if (saturdays < 2 || sundays < 2) {
        deadline.setDate(deadline.getDate() + 7);
    }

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
