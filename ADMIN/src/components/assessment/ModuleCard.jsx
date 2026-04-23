import React from 'react';

const ModuleCard = ({ mod, onInit, fullWidth = false, hideTitle = false }) => {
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

    // 4. Format Date
    let dateStr = "Tanpa Batas";
    if (mod.Deadline) {
        const d = new Date(mod.Deadline);
        // Checks if year is likely '2099' (mock default) or essentially infinite
        if (!isNaN(d.getTime()) && d.getFullYear() < 2090) {
            dateStr = d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
        }
    }

    // 5. Title & Label Logic Override
    let displayTitle = mod.Topik;
    let showTypeLabel = true;

    if (typeLower.includes('pretest')) {
        displayTitle = 'Pretest';
        showTypeLabel = false;
    } else if (typeLower.includes('posttest')) {
        displayTitle = 'Posttest';
        showTypeLabel = false;
    }

    return (
        <div className={`border-2 rounded-2xl p-4 flex flex-col justify-between transition-all duration-200 ${statusStyle} ${fullWidth ? 'w-full' : ''} hover:shadow-lg`}>
            <div>
                <div className="flex justify-between items-start mb-2">
                    {showTypeLabel ? (
                        <span className="text-[10px] font-bold px-2 py-1 rounded bg-white border uppercase shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 tracking-wider">
                            {mod.Tipe}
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
                    <div className='flex items-center gap-1 opacity-80'>
                        <span>Deadline: {dateStr}</span>
                    </div>
                    <div>KKM: <span className="font-mono">{mod.KKM}</span></div>
                </div>
            </div>

            <div className="mt-2">
                {(mod.score !== '-' && mod.score !== null) && (
                    <div className="mb-2 text-sm font-bold text-[#652f8e] bg-white/70 px-2 py-1 rounded border inline-block">
                        Nilai: {mod.score}
                    </div>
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
