import React from 'react';
import { useAuth } from '../hooks/useAuth';
import { Loader2 } from 'lucide-react';
import ProjectPaidView from './project/ProjectPaidView';
import ProjectNonPaidView from './project/ProjectNonPaidView';

export default function ProjectView() {
    const { user, loading } = useAuth();

    if (loading) {
        return (
            <div className="flex flex-col items-center justify-center h-64 text-gray-400">
                <Loader2 className="w-10 h-10 animate-spin mb-3 text-[#652f8e]" />
                <p>Memuat data user...</p>
            </div>
        );
    }

    if (!user) return null;

    // CHECK QUOTA
    // Logic: Jika quota > 0 -> FULL MODE (Paid)
    //        Jika quota 0/null -> VIEWER MODE (NonPaid)
    // Note: Pastikan user.Project di-cast ke Number untuk keamanan
    const hasProjectQuota = Number(user.Project || 0) > 0;

    // EXCEPTION: MENTOR selalu pakai Full View (Paid View logic handle mentor check inside)
    if (user.role?.toLowerCase() === 'mentor') {
        return <ProjectPaidView />;
    }

    if (hasProjectQuota) {
        return <ProjectPaidView />;
    } else {
        return <ProjectNonPaidView />;
    }
}
