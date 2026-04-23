import React from 'react';
import { Outlet, NavLink, useParams, useNavigate, useLocation } from 'react-router-dom';
import { ArrowLeft, BookOpen, HelpCircle, FolderOpen, ChevronRight, Video, Award } from 'lucide-react';
import { doc, getDoc, collection, getDocs } from 'firebase/firestore';
import { db } from '../../lib/firebase';

export default function ClassDetailLayout() {
    const { kodeBasis } = useParams();
    const navigate = useNavigate();
    const location = useLocation();
    const [classInfo, setClassInfo] = React.useState({ name: '', program: '' });
    const [loading, setLoading] = React.useState(true);

    React.useEffect(() => {
        const fetchClassInfo = async () => {
            try {
                const snap = await getDocs(collection(db, 'data_kelas'));
                
                let found = null;
                snap.docs.forEach(d => {
                    const data = d.data();
                    const list = data.daftar_kelas || [];
                    const match = list.find(item => (item.Kode_Basis || '').trim() === kodeBasis);
                    if (match) {
                        found = {
                            name: match.Judul_Sertif || match.Nama_Kelas || kodeBasis,
                            program: (data.Jenis_Program || '').toUpperCase().includes('BOOTCAMP') ? 'BOOTCAMP' : 
                                     (data.Jenis_Program || '').toUpperCase().includes('WPB') ? 'WPB' : 'VL'
                        };
                    }
                });

                if (found) {
                    setClassInfo(found);
                } else {
                    // Fallback to assessment if not in data_kelas
                    const aSnap = await getDoc(doc(db, 'assessment', kodeBasis));
                    if (aSnap.exists()) {
                        const aData = aSnap.data();
                        setClassInfo({
                            name: aData.className || aData.nama_kelas || kodeBasis,
                            program: aData.programType || 'WPB'
                        });
                    } else {
                        setClassInfo({ name: kodeBasis, program: 'OTHERS' });
                    }
                }
            } catch (err) {
                console.error("Error fetching class info:", err);
            } finally {
                setLoading(false);
            }
        };
        fetchClassInfo();
    }, [kodeBasis]);

    const navLinks = [
        { path: 'materi', label: 'Kurikulum', icon: BookOpen, title: 'Kurikulum Pembelajaran', desc: 'Kelola daftar dokumen dan kurikulum modul.' },
        { path: 'kuis', label: 'Kuis & Bank Soal', icon: HelpCircle, title: 'Manajemen Kuis', desc: 'Kelola dan distribusikan bank soal.' },
        { path: 'project', label: 'Project', icon: FolderOpen, title: 'Review Project', desc: 'Kelola tugas dan proyek siswa.' },
        { path: 'sertifikat', label: 'Sertifikat', icon: Award, title: 'Manajemen Sertifikat', desc: 'Atur desain dan riwayat kurikulum sertifikat.' },
        { path: 'rekaman', label: 'Rekaman Zoom', icon: Video, title: 'Rekaman Zoom', desc: 'Daftar rekaman pertemuan kelas.' },
    ];

    // Find current link info for header
    const activeInfo = navLinks.find(link => location.pathname.includes(link.path)) || navLinks[0];

    const [headerActions, setHeaderActions] = React.useState(null);

    return (
        <div style={{ background: '#f8f9fc', minHeight: '100vh' }} className="p-8">
            {/* ── GLOBAL HEADER ── */}
            <div className="mb-8">
                <div className="flex items-center text-xs text-gray-400 gap-2 font-bold uppercase tracking-[0.2em] mb-1">
                    <button onClick={() => navigate('/class-management')} className="hover:text-[#652f8e] transition-colors">Class Management</button>
                    <ChevronRight size={12} className="text-gray-300" />
                    <span className="text-gray-400">{kodeBasis}</span>
                </div>
                
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                    <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-3 mb-2 flex-wrap">
                            <h1 className="text-3xl font-black text-[#2e1a47] tracking-tight truncate max-w-2xl">
                                {loading ? '...' : classInfo.name}
                            </h1>
                            {!loading && classInfo.program && (
                                <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest shadow-sm ${
                                    classInfo.program === 'BOOTCAMP' ? 'bg-amber-100 text-amber-700 border border-amber-200' :
                                    classInfo.program === 'WPB' ? 'bg-indigo-100 text-indigo-700 border border-indigo-200' :
                                    'bg-purple-100 text-purple-700 border border-purple-200'
                                }`}>
                                    {classInfo.program}
                                </span>
                            )}
                        </div>
                        
                        <div className="flex items-center gap-3">
                            <div className="w-1 h-8 bg-[#652f8e] rounded-full"></div>
                            <div>
                                <h2 className="text-xl font-bold text-gray-800 leading-none">{activeInfo.title}</h2>
                                <p className="text-sm text-gray-500 mt-1">{activeInfo.desc}</p>
                            </div>
                        </div>
                    </div>
                    
                    <button 
                        onClick={() => navigate('/class-management')}
                        className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold text-gray-500 bg-white border border-gray-200 hover:bg-gray-50 transition-all self-start md:self-auto"
                    >
                        <ArrowLeft size={16} /> Kembali
                    </button>
                </div>
            </div>

            {/* ── TAB NAVIGATION & ACTIONS ── */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between border-b border-gray-200 mb-8 gap-4">
                <div className="flex gap-8 px-2 overflow-x-auto scrollbar-none">
                    {navLinks.map(({ path, label, icon: Icon }) => (
                        <NavLink
                            key={path}
                            to={`/class-management/${kodeBasis}/${path}`}
                            className={({ isActive }) =>
                                `flex items-center gap-2 py-3 text-sm transition-colors relative whitespace-nowrap ${
                                    isActive
                                        ? 'text-[#652f8e] font-bold border-b-2 border-[#652f8e]'
                                        : 'text-gray-400 font-medium hover:text-[#652f8e]'
                                }`
                            }
                        >
                            <Icon size={16} />
                            {label}
                        </NavLink>
                    ))}
                </div>

                <div className="flex items-center gap-2 pb-2 lg:pb-0">
                    {headerActions}
                </div>
            </div>

            {/* ── PAGE CONTENT ── */}
            <div className="w-full">
                <Outlet context={{ setHeaderActions, classInfo }} />
            </div>
        </div>
    );
}
