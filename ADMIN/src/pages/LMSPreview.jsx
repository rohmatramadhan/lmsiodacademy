import React from 'react';
import { Construction } from 'lucide-react';

export default function LMSPreview() {
    return (
        <div className="flex flex-col items-center justify-center min-h-[60vh] text-center p-8">
            <div className="bg-yellow-100 p-6 rounded-full mb-6">
                <Construction size={64} className="text-yellow-600" />
            </div>
            <h1 className="text-3xl font-bold text-gray-800 mb-2">Coming Soon!</h1>
            <p className="text-gray-600 max-w-md">
                Fitur LMS Preview (God Mode) sedang dalam tahap pengembangan akhir.
                Nantikan update selanjutnya untuk bisa mensimulasikan tampilan siswa.
            </p>
        </div>
    );
}
