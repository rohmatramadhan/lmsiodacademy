import React, { useState, useEffect } from 'react';
import { collection, getDocs, doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { BookOpen, Plus, Search, Loader2, Edit3, LayoutGrid, List as ListIcon, X, Filter, Target, Calendar, HelpCircle, Briefcase } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import Swal from 'sweetalert2';

export default function ClassDashboard() {
    const navigate = useNavigate();
    const [classes, setClasses] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [filterProgram, setFilterProgram] = useState('ALL');
    const [viewMode, setViewMode] = useState('grid'); // 'list' or 'grid'

    const [modal, setModal] = useState({ isOpen: false, type: 'add', data: { id: '', displayName: '', program: 'OTHERS' } });
    const [isSaving, setIsSaving] = useState(false);

    const fetchClasses = async () => {
        setLoading(true);
        try {
            const masterSnap = await getDocs(collection(db, "data_kelas"));
            const classMap = {};

            masterSnap.docs.forEach(doc => {
                const data = doc.data();
                const rawProgram = data.Jenis_Program || doc.id;
                let programType = 'OTHERS';
                if (rawProgram) {
                    const p = rawProgram.toString().toUpperCase();
                    if (p.includes('BOOTCAMP')) programType = 'BOOTCAMP';
                    else if (p.includes('WPB')) programType = 'WPB';
                    else if (p.includes('VIDEO') || p.includes('VL')) programType = 'VIDEO_LEARNING';
                }

                if (data.daftar_kelas && Array.isArray(data.daftar_kelas)) {
                    data.daftar_kelas.forEach(item => {
                        if (item.Kode_Basis) {
                            const key = item.Kode_Basis.trim();
                            if (!classMap[key]) classMap[key] = { name: item.Nama_Kelas || item.Kode_Basis, program: programType };
                        }
                    });
                }
            });

            try {
                const overrideSnap = await getDocs(collection(db, "class_name_overrides"));
                overrideSnap.docs.forEach(d => {
                    const customName = d.data().display_name;
                    if (customName && classMap[d.id]) classMap[d.id].name = customName;
                    else if (customName) classMap[d.id] = { name: customName, program: 'OTHERS' };
                });
            } catch (e) {
                console.warn("No overrides found");
            }

            const [curSnap, projectSnap, assessmentSnap, materialsSnap] = await Promise.all([
                getDocs(collection(db, "curriculum_v2")),
                getDocs(collection(db, "projects_v2")),
                getDocs(collection(db, "assessment")),
                getDocs(collection(db, "materials_v2"))
            ]);

            const statsMap = {};
            
            // Count Projects
            projectSnap.docs.forEach(d => {
                const data = d.data();
                statsMap[d.id] = { ...statsMap[d.id], projects: (data.projects_list || []).length };
            });

            // Check Quizzes & Kompetensi
            assessmentSnap.docs.forEach(d => {
                const data = d.data();
                const roadmap = data.roadmap || [];
                const kuisCount = roadmap.filter(r => (r.quizRef || (r.mapValue?.fields?.quizRef?.stringValue))).length;
                statsMap[d.id] = { 
                    ...statsMap[d.id], 
                    hasKuis: kuisCount > 0,
                    kuisCount: kuisCount,
                    kompetensi: data.jumlah_kompetensi || 0
                };
            });

            // Count Sessions (Modules)
            materialsSnap.docs.forEach(d => {
                const data = d.data();
                statsMap[d.id] = { ...statsMap[d.id], sesi: (data.modules || []).length };
            });

            const classList = materialsSnap.docs.map(d => {
                const basisId = d.id;
                const info = classMap[basisId.trim()];
                const stats = statsMap[basisId] || {};
                return { 
                    id: basisId, 
                    displayName: info?.name || basisId, 
                    program: info?.program || 'OTHERS',
                    stats: {
                        sesi: stats.sesi || 0,
                        kompetensi: stats.kompetensi || 0,
                        hasKuis: stats.hasKuis || false,
                        kuisCount: stats.kuisCount || 0,
                        projects: stats.projects || 0
                    }
                };
            });

            classList.sort((a, b) => a.displayName.localeCompare(b.displayName));
            setClasses(classList);
        } catch (err) {
            Swal.fire('Error', 'Gagal memuat data kelas', 'error');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { fetchClasses(); }, []);

    const handleSaveClass = async (e) => {
        e.preventDefault();
        const { id, displayName } = modal.data;
        const cleanId = id.trim();
        const cleanName = displayName.trim();

        if (!cleanId || !cleanName) { Swal.fire('Warning', 'Kode Basis dan Nama Kelas wajib diisi', 'warning'); return; }

        setIsSaving(true);
        try {
            if (modal.type === 'add') {
                if (classes.find(c => c.id.toLowerCase() === cleanId.toLowerCase())) {
                    Swal.fire('Error', 'Kode Basis sudah ada!', 'error');
                    setIsSaving(false); return;
                }
                await Promise.all([
                    setDoc(doc(db, 'class_name_overrides', cleanId), { display_name: cleanName, basis_id: cleanId, updated_at: serverTimestamp() }),
                    setDoc(doc(db, 'materials_v2', cleanId), { modules: [] }),
                    setDoc(doc(db, 'curriculum_v2', cleanId), { items: [] }),
                    setDoc(doc(db, 'projects_v2', cleanId), { projects_list: [] })
                ]);
                Swal.fire('Berhasil', 'Kelas baru berhasil ditambahkan.', 'success');
            } else {
                await setDoc(doc(db, 'class_name_overrides', cleanId), { display_name: cleanName, basis_id: cleanId, updated_at: serverTimestamp() });
                Swal.fire('Berhasil', 'Nama kelas berhasil diperbarui.', 'success');
            }
            setModal({ isOpen: false, type: 'add', data: { id: '', displayName: '', program: 'OTHERS' } });
            fetchClasses();
        } catch (err) { Swal.fire('Error', 'Gagal menyimpan data kelas', 'error'); }
        finally { setIsSaving(false); }
    };

    const filteredClasses = classes.filter(c => {
        const matchesSearch = c.displayName.toLowerCase().includes(searchTerm.toLowerCase()) || c.id.toLowerCase().includes(searchTerm.toLowerCase());
        const matchesProgram = filterProgram === 'ALL' || c.program === filterProgram;
        return matchesSearch && matchesProgram;
    });

    const getProgramBadgeColor = (program) => {
        switch (program) {
            case 'BOOTCAMP': return 'bg-[#dcfce7] text-[#16a34a]';
            case 'WPB': return 'bg-[#dbeafe] text-[#2563eb]';
            case 'VIDEO_LEARNING': return 'bg-[#fef3c7] text-[#d97706]';
            default: return 'bg-[#f3f4f6] text-[#6b7280]';
        }
    };

    if (loading) return <div className="flex items-center justify-center h-52"><Loader2 className="animate-spin" size={32} style={{ color: '#652f8e' }} /></div>;

    return (
        <div style={{ background: '#f8f9fc', minHeight: '100vh' }}>
            {/* ── HEADER ── */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
                <div>
                    <h1 className="text-2xl font-extrabold text-gray-900">Class Management</h1>
                    <p className="text-sm text-gray-500 mt-1">Kelola kurikulum, materi, assessment, dan project kelas Anda.</p>
                </div>
                <button onClick={() => setModal({ isOpen: true, type: 'add', data: { id: '', displayName: '', program: 'OTHERS' } })}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-2xl text-sm font-bold text-white shadow-sm transition-colors"
                    style={{ background: '#652f8e' }}>
                    <Plus size={16} /> Tambah Kelas Baru
                </button>
            </div>

            {/* ── TOOLBAR ── */}
            <div className="flex flex-col md:flex-row gap-4 justify-between items-center mb-6">
                <div className="flex items-center w-full md:w-96 bg-white border border-gray-200 rounded-2xl px-4 py-2.5 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 focus-within:ring-2 focus-within:ring-purple-100 focus-within:border-[#652f8e] transition-all">
                    <Search size={18} className="text-gray-400 mr-2" />
                    <input type="text" placeholder="Cari nama kelas atau kode..."
                        className="w-full bg-transparent outline-none text-sm text-gray-700"
                        value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
                </div>
                
                <div className="flex items-center gap-3 w-full md:w-auto">
                    <div className="relative flex-1 md:flex-none">
                        <select
                            value={filterProgram}
                            onChange={(e) => setFilterProgram(e.target.value)}
                            className="w-full md:w-auto appearance-none bg-white border border-gray-200 rounded-2xl pl-10 pr-10 py-2.5 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 text-sm font-semibold text-gray-700 outline-none focus:border-[#652f8e] focus:ring-2 focus:ring-purple-100 transition-all cursor-pointer"
                        >
                            <option value="ALL">Semua Program</option>
                            <option value="BOOTCAMP">Bootcamp</option>
                            <option value="WPB">WPB</option>
                            <option value="VIDEO_LEARNING">Video Learning</option>
                            <option value="OTHERS">Lainnya</option>
                        </select>
                        <Filter size={14} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
                    </div>

                    <div className="flex items-center bg-white border border-gray-200 rounded-2xl p-1 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 shrink-0">
                        <button onClick={() => setViewMode('list')}
                            className={`p-2 rounded-lg transition-colors ${viewMode === 'list' ? 'bg-[#f5f3ff] text-[#652f8e]' : 'text-gray-400 hover:text-gray-600'}`}>
                            <ListIcon size={16} />
                        </button>
                        <button onClick={() => setViewMode('grid')}
                            className={`p-2 rounded-lg transition-colors ${viewMode === 'grid' ? 'bg-[#f5f3ff] text-[#652f8e]' : 'text-gray-400 hover:text-gray-600'}`}>
                            <LayoutGrid size={16} />
                        </button>
                    </div>
                </div>
            </div>

            {/* ── CONTENT ── */}
            {filteredClasses.length === 0 ? (
                <div className="bg-white rounded-2xl border border-gray-100 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] p-16 text-center">
                    <div className="w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-4" style={{ background: '#f5f3ff' }}>
                        <BookOpen size={28} style={{ color: '#652f8e' }} />
                    </div>
                    <h3 className="font-bold text-gray-800 mb-1">Tidak Ada Kelas</h3>
                    <p className="text-sm text-gray-400">Sesuaikan filter pencarian atau buat kelas baru.</p>
                </div>
            ) : viewMode === 'grid' ? (
                /* GRID VIEW */
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                    {filteredClasses.map((cls) => (
                        <div key={cls.id} onClick={() => navigate(`/class-management/${cls.id}`)}
                            className="bg-white rounded-2xl p-6 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] hover:shadow-[0px_16px_48px_rgba(0,0,0,0.08)] hover:scale-[1.02] transition-all duration-300 cursor-pointer flex flex-col h-full relative overflow-hidden group border border-gray-100">
                            <div className="absolute top-0 right-0 w-32 h-32 bg-[#f5f3ff] rounded-bl-full -mr-8 -mt-8 transition-transform group-hover:scale-110"></div>
                            
                            <div className="flex justify-between items-start mb-6 relative z-10">
                                <div className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 bg-[#f5f3ff] text-[#652f8e]">
                                    <BookOpen size={24} />
                                </div>
                                <div className="flex items-center gap-2">
                                    <button onClick={(e) => { e.stopPropagation(); setModal({ isOpen: true, type: 'edit', data: { ...cls } }); }}
                                        className="p-1.5 text-gray-400 hover:text-[#ffc107] hover:bg-amber-50 rounded-lg transition-colors opacity-0 group-hover:opacity-100" title="Edit">
                                        <Edit3 size={16} />
                                    </button>
                                    <span className={`text-[0.6875rem] font-bold px-2.5 py-1 rounded-md uppercase tracking-wider ${getProgramBadgeColor(cls.program)}`}>
                                        {cls.program.replace('_', ' ')}
                                    </span>
                                </div>
                            </div>
                            
                            <h4 className="text-[1.125rem] font-bold text-gray-900 mb-2 leading-tight group-hover:text-[#652f8e] transition-colors line-clamp-2">{cls.displayName}</h4>
                            
                            {/* Stats Grid */}
                            <div className="grid grid-cols-2 gap-y-3 gap-x-2 my-5">
                                <div className="flex items-center gap-2 text-[0.75rem] text-gray-500 font-medium">
                                    <div className="w-7 h-7 rounded-lg bg-orange-50 text-orange-500 flex items-center justify-center shrink-0">
                                        <Calendar size={14} />
                                    </div>
                                    <span>{cls.stats.sesi} Sesi</span>
                                </div>
                                <div className="flex items-center gap-2 text-[0.75rem] text-gray-500 font-medium">
                                    <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-500 flex items-center justify-center shrink-0">
                                        <Target size={14} />
                                    </div>
                                    <span className="truncate">{cls.stats.kompetensi} Komp.</span>
                                </div>
                                <div className="flex items-center gap-2 text-[0.75rem] text-gray-500 font-medium">
                                    <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${cls.stats.hasKuis ? 'bg-purple-50 text-purple-500' : 'bg-gray-50 text-gray-400'}`}>
                                        <HelpCircle size={14} />
                                    </div>
                                    <span>{cls.stats.hasKuis ? `${cls.stats.kuisCount} Kuis` : 'No Kuis'}</span>
                                </div>
                                <div className="flex items-center gap-2 text-[0.75rem] text-gray-500 font-medium">
                                    <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${cls.stats.projects > 0 ? 'bg-indigo-50 text-indigo-500' : 'bg-gray-50 text-gray-400'}`}>
                                        <Briefcase size={14} />
                                    </div>
                                    <span>{cls.stats.projects} Project</span>
                                </div>
                            </div>
                            
                            <div className="mt-auto pt-4 border-t border-gray-100 flex justify-between items-center text-[0.875rem] text-gray-500">
                                <div className="flex items-center gap-2">
                                    <span className="bg-gray-100 text-gray-600 text-[0.6875rem] uppercase tracking-wider font-bold px-2.5 py-1 rounded-md">{cls.id}</span>
                                </div>
                                <div className="flex items-center gap-1 text-[#652f8e] font-semibold group-hover:text-[#502570] transition-colors">
                                    Kelola Kelas
                                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            ) : (
                /* LIST VIEW */
                <div className="bg-white rounded-2xl border border-gray-100 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] overflow-hidden">
                    <div className="divide-y divide-gray-100">
                        {filteredClasses.map((cls) => (
                            <div key={cls.id} onClick={() => navigate(`/class-management/${cls.id}`)}
                                className="flex items-center justify-between px-6 py-4 hover:bg-[#f5f3ff]/50 transition-colors cursor-pointer group">
                                <div className="flex items-center gap-5">
                                    <div className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 bg-[#f5f3ff] text-[#652f8e]">
                                        <BookOpen size={20} />
                                    </div>
                                    <div>
                                        <h4 className="text-[1rem] font-bold text-gray-900 group-hover:text-[#652f8e] transition-colors mb-0.5">{cls.displayName}</h4>
                                        <div className="flex items-center gap-3">
                                            <span className="bg-gray-100 text-gray-600 text-[0.6875rem] uppercase tracking-wider font-bold px-2 py-0.5 rounded-md">{cls.id}</span>
                                            <span className={`text-[0.6875rem] font-bold px-2 py-0.5 rounded-md uppercase tracking-wider ${getProgramBadgeColor(cls.program)}`}>
                                                {cls.program.replace('_', ' ')}
                                            </span>
                                            <div className="flex items-center gap-3 ml-4 border-l border-gray-200 pl-4 text-gray-400">
                                                <div className="flex items-center gap-1 text-[0.75rem]">
                                                    <Calendar size={12} /> {cls.stats.sesi}
                                                </div>
                                                <div className="flex items-center gap-1 text-[0.75rem]">
                                                    <Target size={12} /> {cls.stats.kompetensi}
                                                </div>
                                                <div className={`flex items-center gap-1 text-[0.75rem] ${cls.stats.hasKuis ? 'text-purple-500' : ''}`}>
                                                    <HelpCircle size={12} /> {cls.stats.kuisCount}
                                                </div>
                                                <div className={`flex items-center gap-1 text-[0.75rem] ${cls.stats.projects > 0 ? 'text-indigo-500' : ''}`}>
                                                    <Briefcase size={12} /> {cls.stats.projects}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                                <div className="flex items-center gap-3 opacity-0 group-hover:opacity-100 transition-opacity">
                                    <button onClick={(e) => { e.stopPropagation(); setModal({ isOpen: true, type: 'edit', data: { ...cls } }); }}
                                        className="p-2 text-gray-400 hover:text-[#ffc107] hover:bg-amber-50 rounded-lg transition-colors">
                                        <Edit3 size={18} />
                                    </button>
                                    <div className="flex items-center gap-1 text-[#652f8e] font-semibold hover:text-[#502570] transition-colors ml-2 bg-[#f5f3ff] px-3 py-1.5 rounded-lg">
                                        Kelola
                                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* ── MODAL ── */}
            {modal.isOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
                    <div className="bg-white rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden">
                        <div className="flex justify-between items-center px-6 py-5 border-b border-gray-100">
                            <h3 className="font-bold text-gray-900">{modal.type === 'add' ? 'Tambah Kelas Baru' : 'Edit Nama Kelas'}</h3>
                            <button onClick={() => setModal({ isOpen: false, type: 'add', data: { id: '', displayName: '', program: 'OTHERS' } })} className="text-gray-400 hover:text-red-500 transition-colors"><X size={20} /></button>
                        </div>
                        <form onSubmit={handleSaveClass} className="p-6 space-y-4">
                            <div>
                                <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1.5">Kode Basis *</label>
                                <input type="text" required disabled={modal.type === 'edit'} value={modal.data.id} onChange={e => setModal(p => ({ ...p, data: { ...p.data, id: e.target.value } }))}
                                    placeholder="Contoh: BWM001" className="w-full px-3 py-2.5 border border-gray-200 rounded-2xl text-sm outline-none focus:border-[#652f8e] focus:ring-2 focus:ring-purple-100 disabled:bg-gray-100 disabled:text-gray-400" />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1.5">Nama Kelas *</label>
                                <input type="text" required value={modal.data.displayName} onChange={e => setModal(p => ({ ...p, data: { ...p.data, displayName: e.target.value } }))}
                                    placeholder="Contoh: Bootcamp Web Mastery 001" className="w-full px-3 py-2.5 border border-gray-200 rounded-2xl text-sm outline-none focus:border-[#652f8e] focus:ring-2 focus:ring-purple-100" />
                            </div>
                            <div className="flex justify-end gap-3 pt-2">
                                <button type="button" onClick={() => setModal({ isOpen: false, type: 'add', data: { id: '', displayName: '', program: 'OTHERS' } })}
                                    className="px-4 py-2.5 text-sm font-semibold text-gray-600 hover:bg-gray-100 rounded-2xl transition-colors">Batal</button>
                                <button type="submit" disabled={isSaving} className="flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-white rounded-2xl transition-colors shadow-sm" style={{ background: '#652f8e' }}>
                                    {isSaving && <Loader2 size={14} className="animate-spin" />} Simpan
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
