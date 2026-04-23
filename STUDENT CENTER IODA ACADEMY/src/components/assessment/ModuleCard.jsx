import React from 'react';
import { Eye } from 'lucide-react';

import { calculateAssessmentDeadline } from '../../utils/helpers';

const ModuleCard = ({ mod, onInit, onReview, fullWidth = false, hideTitle = false, sessionDate }) => {
    let statusStyle = 'border-gray-200 bg-white';
    let btnStyle = 'bg-gray-600';
    let btnText = 'Mulai';
    let disabled = false;

    // Normalize type string safely
    const typeLower = (mod.Tipe || '').toLowerCase();

    // 1. Determine Color Scheme based on Type
    if (typeLower.includes('pretest')) {
        statusStyle = 'border-cyan-400 bg-cyan-50';
        btnStyle = 'bg-cyan-600 hover:bg-cyan-700';
    }
    else if (typeLower.includes('posttest')) {
        statusStyle = 'border-orange-200 bg-[#fff7ed]';
        btnStyle = 'bg-[#c2410c] hover:bg-[#9a3412]';
    }
    else if (typeLower.includes('skill')) {
        statusStyle = 'border-green-500 bg-green-50';
        btnStyle = 'bg-green-600 hover:bg-green-700';
    }
    else {
        statusStyle = 'border-purple-400 bg-purple-50';
        btnStyle = 'bg-[#652f8e] hover:bg-[#502570]';
    }

    // 2. Override based on Status
    if (mod.status === 'LOCKED') {
        statusStyle = 'border-gray-200 bg-gray-50 opacity-60';
        btnText = 'Terkunci';
        disabled = true;
        btnStyle = 'bg-gray-400 cursor-not-allowed';
    }
    else if (mod.status === 'DONE' || mod.status === 'REMEDIAL') {
        btnText = 'Ulangi';
    }
    else if (mod.status === 'EXPIRED') {
        btnText = 'Terlewat';
        disabled = true;
        btnStyle = 'bg-red-500 cursor-not-allowed';
    }
    else if (mod.status === 'FAILED') {
        btnText = 'Kuota Ulangi Telah Habis'; // Updated per user request
        disabled = true;
        btnStyle = 'bg-red-500 cursor-not-allowed opacity-80'; // Add opacity for visual "disabled" feel
    }

    // 3. ATTEMPT LIMIT CHECK (Universal)
    // If remaining attempts <= 0, disable action regardless of status (unless it's just 'OPEN' which is impossible if attempts 0)
    if (mod.remaining <= 0) {
        disabled = true;
        btnStyle = 'bg-gray-400 opacity-60 cursor-not-allowed';

        if (mod.status === 'DONE') {
            btnText = 'Kuota ulangi telah habis';
        } else if (mod.status === 'FAILED') {
            btnText = 'Kuota ulangi telah habis';
        } else {
            btnText = 'Kuota Habis';
        }
    } else if (!disabled && mod.attempts > 0) {
        // Has attempts but still has remaining
        if (typeLower.includes('pretest')) {
            // Pretest special (usually max 1, so handled above, but just in case)
            btnText = 'Selesai';
            disabled = true;
        } else {
            btnText = 'Ulangi';
        }
    }

    // [V2.5] Format Date with Visual Indicator (Server-Driven)
    let dateStr = "Tanpa Batas";
    let deadlineStyle = "opacity-80"; // Default style

    let targetDate = null;

    // A. Use Server Deadline (Priority)
    if (mod.Deadline) {
        const d = new Date(mod.Deadline);
        // Valid & Not infinite future (e.g. > 2090)
        if (!isNaN(d.getTime()) && d.getFullYear() < 2090) {
            targetDate = d;
        }
    }
    // B. Fallback: Calculate Locally
    else if (sessionDate) {
        targetDate = calculateAssessmentDeadline(sessionDate);
    }

    if (targetDate) {
        // Force WIB timezone untuk display
        dateStr = targetDate.toLocaleDateString('id-ID', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            timeZone: 'Asia/Jakarta' // Force WIB timezone
        });

        // Check deadline status for visual indicator
        const now = new Date();
        const diffDays = Math.ceil((targetDate - now) / (1000 * 60 * 60 * 24));

        if (diffDays < 0) {
            // Past deadline
            deadlineStyle = "text-red-600 font-bold";
            dateStr = `⚠️ Lewat: ${dateStr}`;
        } else if (diffDays <= 1) { // Warning H-1
            // Approaching deadline (within 1 day)
            deadlineStyle = "text-amber-600 font-semibold";
            dateStr = `🕐 ${dateStr}`;
        }
    }

    // 5. Title & Label Logic Override
    let displayTitle = mod.Topik || mod.nama_kompetensi || mod.ID_Kompetensi;
    
    // Clean displayTitle from tech prefixes
    displayTitle = displayTitle
        .replace(/^[A-Z0-9]+_MODUL_/i, '')
        .replace(/_/g, ' ')
        .trim();
    displayTitle = displayTitle.charAt(0).toUpperCase() + displayTitle.slice(1);

    let displayType = mod.Tipe || 'Kuis';
    let showTypeLabel = true;

    // Handle "UMUM" or empty type by inferring from ID or just making it "Knowledge"
    if (displayType.toUpperCase() === 'UMUM' || !displayType) {
        const idLower = (mod.ID_Kompetensi || '').toLowerCase();
        if (idLower.includes('skill') || idLower.includes('praktek')) {
            displayType = 'Skill';
        } else if (idLower.includes('know') || idLower.includes('materi')) {
            displayType = 'Knowledge';
        } else {
            displayType = 'Kuis'; // Fallback neutral
        }
    }

    if (typeLower.includes('pretest')) {
        displayTitle = 'Pretest';
        showTypeLabel = false;
    } else if (typeLower.includes('posttest')) {
        displayTitle = 'Posttest';
        showTypeLabel = false;
    }

    // 6. Show Review Button Logic
    // Tampilkan tombol review jika sudah pernah mengerjakan (attempts > 0)
    const canReview = mod.attempts > 0 && onReview;

    return (
        <div className={`border-2 rounded-xl p-4 flex flex-col justify-between transition-all duration-200 ${statusStyle} ${fullWidth ? 'w-full' : ''} hover:shadow-lg`}>
            <div>
                <div className="flex justify-between items-start mb-2">
                    {showTypeLabel ? (
                        <span className="text-[10px] font-bold px-2 py-1 rounded bg-white border uppercase shadow-sm tracking-wider">
                            {displayType}
                        </span>
                    ) : (
                        <span></span> // Empty span to keep flex spacing if needed, or just null. Flex justify-between will push status to right.
                    )}
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${mod.status === 'DONE' ? 'bg-green-100 text-green-700 border-green-200' : 'bg-white/80 text-gray-500'}`}>
                        {mod.status}
                    </span>
                </div>

                {!hideTitle && (
                    <h3 className="font-bold text-lg leading-tight mb-2 text-[#2e1a47]">
                        {displayTitle}
                    </h3>
                )}

                <div className="text-xs text-gray-500 mb-2 space-y-1">
                    <div className={`flex items-center gap-1 ${deadlineStyle}`}>
                        <span>Deadline: {dateStr}</span>
                    </div>
                    <div>KKM: <span className="font-mono">{mod.KKM}</span></div>
                </div>
            </div>

            <div className="mt-2 space-y-2">
                {(mod.score !== '-' && mod.score !== null) && (
                    <div className="mb-2 text-sm font-bold text-[#652f8e] bg-white/70 px-2 py-1 rounded border inline-block">
                        Nilai: {mod.score}
                    </div>
                )}

                {/* Tombol Review - Muncul jika sudah pernah mengerjakan */}
                {canReview && (
                    <button
                        onClick={() => onReview(mod)}
                        className="w-full py-2 rounded-lg text-sm font-semibold text-[#652f8e] border-2 border-[#652f8e] bg-white hover:bg-purple-50 transition flex items-center justify-center gap-2"
                    >
                        <Eye size={16} />
                        Lihat Review
                    </button>
                )}

                <button
                    onClick={() => onInit(mod)}
                    disabled={disabled}
                    className={`w-full py-2.5 rounded-lg text-sm font-bold text-white shadow-md transition transform active:scale-95 ${btnStyle} ${disabled ? '' : 'hover:-translate-y-0.5'}`}
                >
                    {btnText}
                </button>
            </div>
        </div>
    );
};

export default ModuleCard;

