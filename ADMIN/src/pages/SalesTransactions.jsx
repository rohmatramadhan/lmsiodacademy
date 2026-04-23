import React from 'react';
import SalesList from '../components/dashboard/SalesList';

export default function SalesTransactions() {
    return (
        <div className="space-y-8 h-full bg-gray-50/50">
            <div>
                <h1 className="text-2xl font-bold text-[#2e1a47]">Rincian Transaksi Sales</h1>
                <p className="text-gray-500 text-sm mt-1">Saring dan ekspor data pembeli berdasarkan periode, kelas, atau produk.</p>
            </div>

            <div className="animate-in fade-in duration-300">
                <SalesList />
            </div>
        </div>
    );
}
