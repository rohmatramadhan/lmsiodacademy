import React, { useState, useEffect } from 'react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Webhook, Plus, Trash2, Save, X, Edit2, Loader2 } from 'lucide-react';

export default function WebhooksConfig({ showToast }) {
    const [webhooks, setWebhooks] = useState({});
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [isEditing, setIsEditing] = useState(false);
    const [editData, setEditData] = useState([]); // Array of { key: string, value: string }

    useEffect(() => {
        fetchWebhooks();
    }, []);

    const fetchWebhooks = async () => {
        setLoading(true);
        try {
            const docRef = doc(db, 'system_config', 'n8n_webhooks');
            const snap = await getDoc(docRef);
            if (snap.exists()) {
                const data = snap.data();
                setWebhooks(data);
            } else {
                setWebhooks({});
            }
        } catch (err) {
            console.error("Error fetching webhooks:", err);
            showToast && showToast("âŒ Gagal memuat konfigurasi Webhook");
        } finally {
            setLoading(false);
        }
    };

    const handleEditClick = () => {
        // Convert object to array for easy mapping in form
        const dataArr = Object.entries(webhooks).map(([k, v]) => ({ key: k, value: v }));
        setEditData(dataArr.length > 0 ? dataArr : [{ key: 'batal_kelas', value: '' }]);
        setIsEditing(true);
    };

    const handleCancelEdit = () => {
        setIsEditing(false);
        setEditData([]);
    };

    const handleAddRow = () => {
        setEditData([...editData, { key: '', value: '' }]);
    };

    const handleRemoveRow = (index) => {
        const newData = [...editData];
        newData.splice(index, 1);
        setEditData(newData);
    };

    const handleChangeRow = (index, field, val) => {
        const newData = [...editData];
        newData[index][field] = val;
        setEditData(newData);
    };

    const handleSave = async () => {
        setSaving(true);
        try {
            // Build object from array
            const payload = {};
            for (const item of editData) {
                const k = item.key.trim();
                const v = item.value.trim();
                if (k) {
                    payload[k] = v;
                }
            }

            const docRef = doc(db, 'system_config', 'n8n_webhooks');
            await setDoc(docRef, payload);
            
            setWebhooks(payload);
            setIsEditing(false);
            showToast && showToast("✅ Webhooks berhasil disimpan!");
        } catch (err) {
            console.error("Error saving webhooks:", err);
            showToast && showToast("âŒ Gagal menyimpan webhooks");
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return (
            <div className="bg-white rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 border border-gray-100 p-6 flex flex-col items-center justify-center text-gray-500 min-h-[150px]">
                <Loader2 className="animate-spin mb-2 text-[#652f8e]" size={24} />
                <p className="text-sm">Memuat konfigurasi webhook...</p>
            </div>
        );
    }

    return (
        <div className="bg-white rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 border border-gray-100 overflow-hidden">
            <div className="p-5 border-b border-gray-100 flex items-center justify-between bg-gray-50/50">
                <div>
                    <h3 className="text-base font-bold text-[#2e1a47] flex items-center gap-2">
                        <Webhook size={18} className="text-[#652f8e]" />
                        Konfigurasi Webhook Otomasi
                    </h3>
                    <p className="text-xs text-gray-500 mt-1">Kelola endpoint automation untuk berbagai trigger sistem.</p>
                </div>
                {!isEditing && (
                    <button
                        onClick={handleEditClick}
                        className="flex items-center gap-2 px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-sm font-medium hover:bg-gray-50 text-gray-700 transition-colors"
                    >
                        <Edit2 size={14} /> Edit Webhooks
                    </button>
                )}
            </div>

            <div className="p-5">
                {!isEditing ? (
                    <div className="space-y-3">
                        {Object.keys(webhooks).length === 0 ? (
                            <div className="text-center py-6 text-sm text-gray-500 bg-gray-50 rounded-2xl border border-dashed border-gray-200">
                                Belum ada webhook yang dikonfigurasi. Klik Edit untuk menambahkan.
                            </div>
                        ) : (
                            Object.entries(webhooks).map(([key, value]) => (
                                <div key={key} className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 p-3 rounded-2xl border border-gray-100 bg-gray-50/30">
                                    <div className="w-48 font-mono text-xs font-bold text-[#652f8e] shrink-0">
                                        {key}
                                    </div>
                                    <div className="flex-1 font-mono text-xs text-gray-600 bg-white border border-gray-200 px-3 py-2 rounded-lg truncate" title={value}>
                                        {value || '-'}
                                    </div>
                                </div>
                            ))
                        )}
                    </div>
                ) : (
                    <div className="space-y-4">
                        {editData.map((item, index) => (
                            <div key={index} className="flex flex-col sm:flex-row items-start gap-2 sm:gap-3 p-3 rounded-2xl border border-purple-100 bg-purple-50/30">
                                <input
                                    type="text"
                                    placeholder="Key (ex: batal_kelas)"
                                    value={item.key}
                                    onChange={(e) => handleChangeRow(index, 'key', e.target.value)}
                                    className="w-full sm:w-48 px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-[#652f8e]/20 outline-none font-mono text-xs"
                                />
                                <div className="flex-1 w-full flex gap-2">
                                    <input
                                        type="text"
                                        placeholder="https://..."
                                        value={item.value}
                                        onChange={(e) => handleChangeRow(index, 'value', e.target.value)}
                                        className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-[#652f8e]/20 outline-none font-mono text-xs"
                                    />
                                    <button
                                        onClick={() => handleRemoveRow(index)}
                                        className="p-2 text-red-500 hover:bg-red-50 rounded-lg transition-colors border border-transparent hover:border-red-100 shrink-0"
                                        title="Hapus baris"
                                    >
                                        <Trash2 size={16} />
                                    </button>
                                </div>
                            </div>
                        ))}

                        <div className="flex items-center justify-between pt-2">
                            <button
                                onClick={handleAddRow}
                                className="flex items-center gap-1 px-3 py-1.5 text-sm font-medium text-[#652f8e] hover:bg-purple-50 rounded-lg transition-colors"
                            >
                                <Plus size={16} /> Tambah Webhook
                            </button>
                            
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={handleCancelEdit}
                                    disabled={saving}
                                    className="px-4 py-2 border border-gray-200 text-gray-600 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors disabled:opacity-50"
                                >
                                    Batal
                                </button>
                                <button
                                    onClick={handleSave}
                                    disabled={saving}
                                    className="flex items-center gap-2 px-4 py-2 bg-[#652f8e] text-white rounded-lg text-sm font-medium hover:bg-opacity-90 transition-colors disabled:opacity-50"
                                >
                                    {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                                    Simpan Config
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
