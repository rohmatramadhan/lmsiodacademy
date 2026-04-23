import React from 'react';
import SalesDashboard from '../components/dashboard/SalesDashboard';

export default function Dashboard() {
    return (
        <div className="space-y-8 h-full bg-gray-50/50">
            <div>
                <h1 className="text-2xl font-bold text-[#2e1a47]">Sales & Analytics Dashboard</h1>
                <p className="text-gray-500 text-sm mt-1">Pemantauan data penjualan dan performa bisnis IODA Academy.</p>
            </div>

            <div className="animate-in fade-in duration-300">
                <SalesDashboard />
            </div>
        </div>
    );
}
