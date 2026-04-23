import React, { useState, useEffect } from 'react';
import {
    collection, getDocs, addDoc, updateDoc, deleteDoc,
    doc, serverTimestamp, setDoc, query, where, orderBy, writeBatch
} from 'firebase/firestore';
import { feedbackDb } from '../../lib/feedbackFirebase';
import { db as mainDb } from '../../lib/firebase'; // untuk baca users_staff
import { read as xlsxRead, utils as xlsxUtils } from 'xlsx';
import Swal from 'sweetalert2';
import {
    Database, UserCheck, Star, Plus, Edit2, Trash2,
    Upload, CheckCircle, AlertCircle, X, Users, FileSpreadsheet, ChevronDown, Loader
} from 'lucide-react';
import { extractBasis } from './feedbackUtils';

// ─── Tab Button ─────────────────────────────────────────────────
function Tab({ active, onClick, icon: Icon, label }) {
    return (
        <button
            onClick={onClick}
            className={`flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-bold transition-all ${
                active
                    ? 'bg-violet-50 text-violet-700 border border-violet-200'
                    : 'text-gray-500 hover:bg-gray-50 hover:text-gray-800'
            }`}
        >
            <Icon size={16} />
            {label}
        </button>
    );
}

// ─── Staff Modal ─────────────────────────────────────────────────
function StaffModal({ onClose, onSave, initial }) {
    const [name, setName] = useState(initial?.name || '');
    const [role, setRole] = useState(initial?.role || 'class_manager');
    const [classes, setClasses] = useState((initial?.linked_classes || []).join(', '));
    const [loading, setLoading] = useState(false);

    // Daftar CM dari users_staff (student-center-ioda)
    const [cmList, setCmList] = useState([]);
    const [loadingCm, setLoadingCm] = useState(false);

    // Load daftar CM saat modal terbuka atau role berubah ke class_manager
    useEffect(() => {
        if (role !== 'class_manager') return;
        setLoadingCm(true);
        // Load keseluruhan dan filter di frontend untuk menghindari masalah index
        getDocs(collection(mainDb, 'users_staff'))
            .then(snap => {
                const names = snap.docs
                    .map(d => d.data())
                    .filter(data => 
                        data.role?.toLowerCase() === 'class_manager' || 
                        data.Role?.toLowerCase() === 'class_manager'
                    )
                    .map(data => data.name || data.displayName || data.Nama_Mentor || data.Nama_Peserta || '')
                    .filter(Boolean)
                    .sort();
                // Buat unique agar tidak ada nama ganda
                setCmList([...new Set(names)]);
            })
            .catch(err => {
                console.error("Gagal meload CM:", err);
                setCmList([]);
            })
            .finally(() => setLoadingCm(false));
    }, [role]);

    // Daftar Kelas dari Database
    const [availableClasses, setAvailableClasses] = useState([]);
    
    useEffect(() => {
        const loadAvailableClasses = async () => {
            try {
                const [wpbSnap, bcSnap] = await Promise.all([
                    getDocs(collection(mainDb, "Jadwal_WPB")),
                    getDocs(collection(mainDb, "Jadwal_Bootcamp"))
                ]);
                const wpbIds = wpbSnap.docs.map(d => d.id);
                const bcIds = bcSnap.docs.map(d => d.id);
                setAvailableClasses([...new Set([...wpbIds, ...bcIds])].sort());
            } catch (err) {
                console.error("Gagal meload daftar kelas:", err);
            }
        };
        loadAvailableClasses();
    }, []);

    // Reset nama saat role berubah (kecuali saat edit)
    const handleRoleChange = (newRole) => {
        setRole(newRole);
        if (!initial) setName('');
    };

    const handleSave = async () => {
        if (!name.trim()) return Swal.fire({ icon: 'warning', title: 'Nama wajib diisi', confirmButtonColor: '#7c3aed' });
        setLoading(true);
        const linked_classes = classes.split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
        await onSave({ name: name.trim(), role, linked_classes, active: true });
        setLoading(false);
        onClose();
    };

    return (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
                <div className="flex items-center justify-between p-5 border-b border-gray-100">
                    <h3 className="font-bold text-gray-800">{initial ? 'Edit Staff' : 'Tambah Staff Baru'}</h3>
                    <button onClick={onClose} className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors"><X size={18} /></button>
                </div>
                <div className="p-5 space-y-4">
                    {/* Pilih Peran dulu */}
                    <div>
                        <label className="text-sm font-semibold text-gray-700 mb-1.5 block">Peran</label>
                        <select
                            value={role}
                            onChange={e => handleRoleChange(e.target.value)}
                            className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-300"
                        >
                            <option value="class_manager">Class Manager</option>
                            <option value="master_trainer">Master Trainer</option>
                        </select>
                    </div>

                    {/* Nama: dropdown untuk CM, input untuk MT */}
                    <div>
                        <label className="text-sm font-semibold text-gray-700 mb-1.5 block">
                            Nama Lengkap *
                            {role === 'class_manager' && (
                                <span className="text-blue-600 font-normal ml-1 text-xs">(otomatis dari data staff)</span>
                            )}
                        </label>

                        {role === 'class_manager' ? (
                            <div className="relative">
                                {loadingCm ? (
                                    <div className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm text-gray-400 flex items-center gap-2">
                                        <Loader size={14} className="animate-spin" /> Memuat daftar Class Manager...
                                    </div>
                                ) : (
                                    <select
                                        value={name}
                                        onChange={e => setName(e.target.value)}
                                        className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-300 appearance-none"
                                    >
                                        <option value="">-- Pilih nama Class Manager --</option>
                                        {cmList.map(n => (
                                            <option key={n} value={n}>{n}</option>
                                        ))}
                                        {cmList.length === 0 && (
                                            <option value="" disabled>Tidak ada data CM di sistem</option>
                                        )}
                                    </select>
                                )}
                                {/* Jika nama tidak ada di list, izinkan ketik manual */}
                                {!loadingCm && (
                                    <p className="text-xs text-gray-400 mt-1">
                                        Nama tidak ada di list?{' '}
                                        <button
                                            type="button"
                                            className="text-violet-600 font-semibold hover:underline"
                                            onClick={() => {
                                                const custom = window.prompt('Ketik nama manual:');
                                                if (custom?.trim()) setName(custom.trim());
                                            }}
                                        >
                                            Ketik manual
                                        </button>
                                    </p>
                                )}
                            </div>
                        ) : (
                            <div>
                                <input
                                    value={name}
                                    onChange={e => setName(e.target.value)}
                                    placeholder="contoh: Budi Setiawan"
                                    className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-300"
                                />
                                <p className="text-xs text-gray-400 mt-1">Master Trainer diketik manual karena tidak tersinkronisasi dengan users_staff.</p>
                            </div>
                        )}
                    </div>

                    {/* Kode Kelas */}
                    <div>
                        <label className="text-sm font-semibold text-gray-700 mb-1.5 block">
                            Kode Kelas yang Dikelola
                            <span className="text-gray-400 font-normal ml-1 text-xs">(bisa ketik manual, pisahkan dengan koma)</span>
                        </label>
                        <textarea
                            value={classes}
                            onChange={e => setClasses(e.target.value)}
                            placeholder="contoh: BLG81, BLG82, WPB05"
                            rows={2}
                            className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-300 resize-none"
                        />
                        
                        {/* Auto Select from DB */}
                        <div className="mt-2">
                            <label className="text-xs font-semibold text-violet-600 mb-1 block">Atau pilih dari database:</label>
                            <select 
                                className="w-full border border-violet-200 bg-violet-50 text-violet-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-300 transition-colors"
                                onChange={(e) => {
                                    const val = e.target.value;
                                    if(!val) return;
                                    let current = classes.split(',').map(s => s.trim()).filter(Boolean);
                                    if (!current.includes(val)) {
                                        setClasses([...current, val].join(', '));
                                    }
                                    e.target.value = ''; // reset dropdown
                                }}
                            >
                                <option value="">+ Tambahkan Kelas...</option>
                                {availableClasses.map(c => (
                                    <option key={c} value={c}>{c}</option>
                                ))}
                            </select>
                        </div>

                        <p className="text-xs text-gray-400 mt-2">
                            Data diambil dari jadwal Bootcamp dan WPB. Jika kelas tidak ada, ketik manual di atas.
                        </p>
                    </div>
                </div>
                <div className="p-5 border-t border-gray-100 flex justify-end gap-3">
                    <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-xl transition-colors">Batal</button>
                    <button
                        onClick={handleSave}
                        disabled={loading}
                        className="px-5 py-2 bg-violet-600 text-white text-sm font-bold rounded-xl hover:bg-violet-700 transition-colors disabled:opacity-60"
                    >
                        {loading ? 'Menyimpan...' : 'Simpan'}
                    </button>
                </div>
            </div>
        </div>
    );
}

// ─── Tab: Direktori Staff ────────────────────────────────────────
function TabStaff() {
    const [staff, setStaff] = useState([]);
    const [loading, setLoading] = useState(true);
    const [modalOpen, setModalOpen] = useState(false);
    const [editTarget, setEditTarget] = useState(null);
    const [filterRole, setFilterRole] = useState('all');
    const [importing, setImporting] = useState(false);

    const loadStaff = async () => {
        try {
            const snap = await getDocs(collection(feedbackDb, 'staff_directory'));
            setStaff(snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.name?.localeCompare(b.name)));
        } catch (e) { }
        setLoading(false);
    };

    const handleBatchImport = async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        setImporting(true);
        const reader = new FileReader();
        reader.onload = async (evt) => {
            try {
                const wb = xlsxRead(evt.target.result, { type: 'array' });
                const sheet = wb.Sheets[wb.SheetNames[0]];
                const rows = xlsxUtils.sheet_to_json(sheet);

                if (rows.length === 0) throw new Error("File kosong atau format salah.");

                const batch = writeBatch(feedbackDb);
                let count = 0;

                for (const row of rows) {
                    const name = row.Nama || row.name || row.Name;
                    const role = (row.Peran || row.role || row.Role || '').toLowerCase().replace(' ', '_');
                    const classesRaw = row.Kelas || row.classes || row.Classes || '';
                    const linked_classes = String(classesRaw).split(',').map(s => s.trim().toUpperCase()).filter(Boolean);

                    if (!name || !role) continue;

                    const newRef = doc(collection(feedbackDb, 'staff_directory'));
                    batch.set(newRef, {
                        name: String(name).trim(),
                        role: role.includes('manager') ? 'class_manager' : 'master_trainer',
                        linked_classes,
                        active: true,
                        created_at: serverTimestamp()
                    });
                    count++;
                }

                if (count > 0) {
                    await batch.commit();
                    await loadStaff();
                    Swal.fire('Berhasil!', `${count} staf berhasil diimport.`, 'success');
                } else {
                    Swal.fire('Info', 'Tidak ada data valid untuk diimport.', 'info');
                }
            } catch (err) {
                console.error(err);
                Swal.fire('Error', 'Gagal memproses file Excel. Pastikan format kolom benar (Nama, Peran, Kelas).', 'error');
            } finally {
                setImporting(false);
                e.target.value = '';
            }
        };
        reader.readAsArrayBuffer(file);
    };

    useEffect(() => { loadStaff(); }, []);

    const handleSave = async (data) => {
        if (editTarget) {
            await updateDoc(doc(feedbackDb, 'staff_directory', editTarget.id), { ...data, updated_at: serverTimestamp() });
        } else {
            await addDoc(collection(feedbackDb, 'staff_directory'), { ...data, created_at: serverTimestamp() });
        }
        setEditTarget(null);
        await loadStaff();
        Swal.fire({ icon: 'success', title: 'Tersimpan!', timer: 1500, showConfirmButton: false });
    };

    const handleDelete = async (item) => {
        const res = await Swal.fire({
            icon: 'warning',
            title: `Hapus ${item.name}?`,
            text: 'Data ini akan dihapus permanen dari direktori.',
            showCancelButton: true,
            confirmButtonText: 'Ya, Hapus',
            cancelButtonText: 'Batal',
            confirmButtonColor: '#dc2626',
        });
        if (res.isConfirmed) {
            await deleteDoc(doc(feedbackDb, 'staff_directory', item.id));
            await loadStaff();
        }
    };



    const filtered = staff.filter(s => filterRole === 'all' || s.role === filterRole);

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex gap-2">
                    {['all', 'class_manager', 'master_trainer'].map(r => (
                        <button
                            key={r}
                            onClick={() => setFilterRole(r)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                                filterRole === r ? 'bg-violet-50 text-violet-700 border border-violet-200' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                            }`}
                        >
                            {r === 'all' ? 'Semua' : r === 'class_manager' ? 'Class Manager' : 'Master Trainer'}
                        </button>
                    ))}
                </div>
                <div className="flex gap-2">
                    <input type="file" id="import-staff" accept=".xlsx,.xls" className="hidden" onChange={handleBatchImport} disabled={importing} />
                    <button
                        onClick={() => document.getElementById('import-staff').click()}
                        disabled={importing}
                        className="flex items-center gap-2 px-4 py-2 bg-gray-100 text-gray-700 text-sm font-bold rounded-xl hover:bg-gray-200 transition-colors border border-gray-200"
                    >
                        <FileSpreadsheet size={16} className="text-emerald-600" /> 
                        {importing ? 'Mengimport...' : 'Import Excel'}
                    </button>
                    <button
                        onClick={() => { setEditTarget(null); setModalOpen(true); }}
                        className="flex items-center gap-2 px-4 py-2 bg-violet-600 text-white text-sm font-bold rounded-xl hover:bg-violet-700 transition-colors"
                    >
                        <Plus size={16} /> Tambah Staf
                    </button>
                </div>
            </div>

            {loading ? (
                <div className="space-y-2">
                    {[1,2,3,4].map(i => <div key={i} className="h-14 bg-gray-100 rounded-xl animate-pulse" />)}
                </div>
            ) : filtered.length === 0 ? (
                <div className="bg-gray-50 rounded-2xl p-12 flex flex-col items-center text-gray-400">
                    <Users size={36} className="mb-3 opacity-40" />
                    <p className="text-sm">Belum ada data staff</p>
                </div>
            ) : (
                <div className="bg-white rounded-2xl shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 overflow-hidden">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="bg-gray-50 text-left">
                                <th className="px-4 py-3 font-bold text-gray-600 text-xs uppercase tracking-wide">Nama</th>
                                <th className="px-4 py-3 font-bold text-gray-600 text-xs uppercase tracking-wide">Peran</th>
                                <th className="px-4 py-3 font-bold text-gray-600 text-xs uppercase tracking-wide">Kelas Terhubung</th>
                                <th className="px-4 py-3 font-bold text-gray-600 text-xs uppercase tracking-wide w-24 text-right">Aksi</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                            {filtered.map(s => (
                                <tr key={s.id} className="hover:bg-gray-50/50 transition-colors">
                                    <td className="px-4 py-3 font-semibold text-gray-800">{s.name}</td>
                                    <td className="px-4 py-3">
                                        <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                                            s.role === 'class_manager'
                                                ? 'bg-blue-100 text-blue-700'
                                                : 'bg-amber-100 text-amber-700'
                                        }`}>
                                            {s.role === 'class_manager' ? 'Class Manager' : 'Master Trainer'}
                                        </span>
                                    </td>
                                    <td className="px-4 py-3">
                                        <div className="flex flex-wrap gap-1">
                                            {(s.linked_classes || []).slice(0, 4).map(k => (
                                                <span key={k} className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-md font-mono">{k}</span>
                                            ))}
                                            {(s.linked_classes || []).length > 4 && (
                                                <span className="text-xs text-gray-400">+{(s.linked_classes || []).length - 4} lagi</span>
                                            )}
                                            {(!s.linked_classes?.length) && <span className="text-xs text-gray-400">—</span>}
                                        </div>
                                    </td>
                                    <td className="px-4 py-3 text-right">
                                        <div className="flex items-center justify-end gap-1">
                                            <button onClick={() => { setEditTarget(s); setModalOpen(true); }} className="p-1.5 hover:bg-blue-50 text-blue-600 rounded-lg transition-colors" title="Edit"><Edit2 size={14} /></button>
                                            <button onClick={() => handleDelete(s)} className="p-1.5 hover:bg-red-50 text-red-500 rounded-lg transition-colors" title="Hapus"><Trash2 size={14} /></button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}



            {modalOpen && (
                <StaffModal
                    initial={editTarget}
                    onClose={() => { setModalOpen(false); setEditTarget(null); }}
                    onSave={handleSave}
                />
            )}
        </div>
    );
}

// Tab Import dihapus karena sudah tidak diperlukan


// ─── Main ───────────────────────────────────────────────────────
export default function FeedbackManagement() {
    const [activeTab, setActiveTab] = useState('staff');

    return (
        <div className="space-y-6">
            {/* Header Minimalist */}
            <div className="flex items-center gap-4 mb-2">
                <div className="w-12 h-12 rounded-full bg-gray-50 border border-gray-200 text-gray-700 flex items-center justify-center shrink-0">
                    <Database size={24} />
                </div>
                <div>
                    <h1 className="text-2xl font-black text-gray-900 tracking-tight">Daftar Tugas Class Manager dan Master Trainer</h1>
                    <p className="text-gray-500 text-sm mt-0.5">Kelola direktori staf pengajar dan pembagian kelas tanggung jawab mereka.</p>
                </div>
            </div>

            {/* Tabs dihapus karena hanya sisa 1 */}
            <div className="mt-4">
                <TabStaff />
            </div>
        </div>
    );
}
