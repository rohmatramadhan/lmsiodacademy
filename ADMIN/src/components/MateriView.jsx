import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../hooks/useAuth';
import { db } from '../lib/firebase';
import { doc, getDoc } from 'firebase/firestore'; // Changed import
import { useSearchParams, useOutletContext } from 'react-router-dom';
import { getEmbedUrl } from '../utils/helpers';
import {
    Play, Folder, FolderOpen, ChevronDown, ChevronRight, ChevronLeft,
    FileText, Download, Menu, X, CheckCircle2, Circle
} from 'lucide-react';

export default function MateriView() {
    const { user } = useAuth();
    const [searchParams, setSearchParams] = useSearchParams();

    // Context from Dashboard (Mobile Menu State)
    const context = useOutletContext();
    const mobileMenuOpen = context?.mobileMateriMenuOpen || false;
    const setMobileMenuOpen = context?.setMobileMateriMenuOpen || (() => { });

    // Data State
    const [videos, setVideos] = useState([]);
    const [loading, setLoading] = useState(true);

    // UI State
    const [expandedModules, setExpandedModules] = useState({});

    // 1. Fetch Materials (V2 OPTIMIZED)
    useEffect(() => {
        const fetchMaterials = async () => {
            if (!user?.basis) return;

            setLoading(true);
            try {
                // Determine Docs to Fetch
                // Priority: User Basis > Class Code > ALL
                const targetDocs = [...new Set([user.basis, user.classCode, 'ALL'].filter(Boolean))];

                const promises = targetDocs.map(docId => getDoc(doc(db, 'materials_v2', docId)));
                const snapshots = await Promise.all(promises);

                let allItems = [];

                snapshots.forEach(docSnap => {
                    if (docSnap.exists()) {
                        const data = docSnap.data();
                        const basisId = docSnap.id;

                        // Parse V2 Structure (Nested Modules)
                        if (data.modules && Array.isArray(data.modules)) {
                            data.modules.forEach(mod => {
                                const moduleName = mod.name || 'Materi Tambahan';
                                if (mod.items && Array.isArray(mod.items)) {
                                    mod.items.forEach((item, idx) => {
                                        // Flatten for UI Consumption
                                        allItems.push({
                                            id: `${basisId}_${moduleName}_${idx}`, // Synthetic Key
                                            module: moduleName,
                                            title: item.Judul || item.title || 'Tanpa Judul',
                                            url: item.URL || item.url || '',
                                            type: (item.Tipe || item.type || 'document').toLowerCase(),
                                            category: item.Kategori || item.category || 'Material',
                                            order: item.Urutan !== undefined ? Number(item.Urutan) : (item.order !== undefined ? Number(item.order) : 999),
                                            priority: item.Priority !== undefined ? Number(item.Priority) : (item.priority !== undefined ? Number(item.priority) : 99),
                                            basisOrigin: basisId
                                        });
                                    });
                                }
                            });
                        }
                    }
                });

                // Sorting
                // Note: Data from DB is already pre-sorted by module and order in V2 Sync.
                // But since we merge multiple docs (Basis + ALL), we might need to re-sort.
                allItems.sort((a, b) => {
                    // 1. Module Name (Natural)
                    const modComparison = a.module.localeCompare(b.module, undefined, { numeric: true, sensitivity: 'base' });
                    if (modComparison !== 0) return modComparison;

                    // 2. Priority
                    if (a.priority !== b.priority) return a.priority - b.priority;

                    // 3. Order
                    if (a.order !== b.order) return a.order - b.order;

                    return 0;
                });

                setVideos(allItems);
            } catch (error) {
                console.error("Error fetching materials:", error);
            } finally {
                setLoading(false);
            }
        };

        fetchMaterials();
    }, [user]);

    // 2. Group Materials (Helper for UI)
    const getCategoryDisplay = (cat) => {
        const c = (cat || '').toUpperCase();
        if (c === 'REKAMAN') return 'REKAMAN';
        if (c === 'PPT') return 'MATERI PRESENTASI';
        return 'MATERI TAMBAHAN';
    };

    const videoGroups = useMemo(() => {
        const groupMap = {};
        videos.forEach(item => {
            const modName = item.module || 'Materi Tambahan';
            if (!groupMap[modName]) groupMap[modName] = [];
            groupMap[modName].push(item);
        });

        // Ensure keys are sorted naturally (Sesi 1, Sesi 2...)
        return Object.keys(groupMap)
            .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
            .map(key => {
                const items = groupMap[key];

                // Cari item dengan category 'PPT' untuk dijadikan nama Group Label (jika ada)
                const pptItem = items.find(item => (item.category || '').toUpperCase() === 'PPT');
                let label = key;
                if (pptItem && pptItem.title && pptItem.title !== 'Tanpa Judul') {
                    label = pptItem.title;
                }

                return { id: key, label, videos: items };
            });
    }, [videos]);

    // 3. Derived State from URL
    const activeVideoId = searchParams.get('video');

    // Find active video object
    const selectedVideo = useMemo(() => {
        if (!videos.length) return null;
        // Search by ID
        return videos.find(v => v.id === activeVideoId) || videos[0];
    }, [videos, activeVideoId]);

    // 4. Sync URL & Expansion
    useEffect(() => {
        if (videos.length > 0 && !activeVideoId) {
            const first = videos[0];
            setSearchParams({ module: first.module, video: first.id }, { replace: true });
        }
    }, [videos, activeVideoId, setSearchParams]);

    useEffect(() => {
        if (selectedVideo?.module) {
            setExpandedModules(prev => ({
                ...prev,
                [selectedVideo.module]: true
            }));
        }
    }, [selectedVideo]);

    const handleVideoSelect = (video) => {
        setSearchParams({ module: video.module, video: video.id });
        if (window.innerWidth < 768) setMobileMenuOpen(false);
    };

    const toggleModule = (modName) => {
        setExpandedModules(prev => ({ ...prev, [modName]: !prev[modName] }));
    };

    const handleDownload = (e, url) => {
        e.stopPropagation();
        window.open(url, '_blank');
    };

    // 5. Navigation Logic
    const { prevVideo, nextVideo } = useMemo(() => {
        if (!selectedVideo || videos.length === 0) return { prevVideo: null, nextVideo: null };
        const currentIndex = videos.findIndex(v => v.id === selectedVideo.id);
        if (currentIndex === -1) return { prevVideo: null, nextVideo: null };
        return {
            prevVideo: currentIndex > 0 ? videos[currentIndex - 1] : null,
            nextVideo: currentIndex < videos.length - 1 ? videos[currentIndex + 1] : null
        };
    }, [selectedVideo, videos]);

    const isMentorOrAdmin = ['mentor', 'admin'].includes(user?.role?.toLowerCase());
    const bottomPosition = isMentorOrAdmin ? 'bottom-6' : 'bottom-[100px]';

    if (loading) return <div className="p-12 text-center text-gray-400 font-medium">Sedang memuat materi...</div>;

    if (videos.length === 0) return (
        <div className="text-center py-20 bg-white rounded-3xl border-2 border-dashed border-gray-200 m-4">
            <h3 className="text-lg font-bold text-gray-400">Belum ada materi tersedia</h3>
        </div>
    );

    return (
        <div className="flex flex-col lg:flex-row h-[calc(100vh-176px)] lg:h-[calc(100vh-80px)] overflow-hidden bg-white">

            {/* SIDEBAR (30%) */}
            <div className={`
                fixed inset-0 z-50 bg-black/50 backdrop-blur-sm lg:static lg:bg-transparent lg:z-0 lg:w-[30%] shrink-0 transition-opacity duration-300 border-r border-gray-100 flex flex-col
                ${mobileMenuOpen ? 'opacity-100 visible' : 'opacity-0 invisible lg:opacity-100 lg:visible'}
            `}>
                <div className={`
                    absolute left-0 top-0 bottom-0 w-80 bg-white shadow-2xl lg:shadow-none lg:static lg:w-full lg:h-full flex flex-col transition-transform duration-300
                    ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
                `}>
                    <div className="p-5 border-b border-gray-100 flex items-center justify-between bg-white">
                        <div>
                            <h2 className="text-lg font-extrabold text-[#2e1a47] flex items-center gap-2">
                                <FolderOpen className="text-[#652f8e]" size={20} />
                                Daftar Materi
                            </h2>
                            <p className="text-xs text-gray-400 mt-0.5 font-medium">{videos.length} materi tersedia</p>
                        </div>
                        <button onClick={() => setMobileMenuOpen(false)} className="lg:hidden p-2 text-gray-400 hover:text-red-500 bg-gray-50 rounded-lg">
                            <X size={20} />
                        </button>
                    </div>

                    <div className="flex-1 overflow-y-auto custom-scrollbar bg-white">
                        {videoGroups.map((group) => {
                            const isExpanded = expandedModules[group.id];
                            return (
                                <div key={group.id} className="border-b border-gray-50 last:border-0">
                                    <button
                                        onClick={() => toggleModule(group.id)}
                                        className="w-full flex items-center justify-between p-4 hover:bg-gray-50 transition-colors sticky top-0 bg-white z-10"
                                    >
                                        <span className="font-bold text-[#652f8e] text-sm text-left line-clamp-1">{group.label}</span>
                                        <div className={`transition-transform duration-300 ${isExpanded ? 'rotate-180' : ''}`}>
                                            <ChevronDown size={16} className="text-gray-400" />
                                        </div>
                                    </button>

                                    {isExpanded && (
                                        <div className="bg-[#fdfaff] pb-2">
                                            {group.videos.map((vid, userIdx) => {
                                                const isActive = selectedVideo?.id === vid.id;
                                                const currentCat = getCategoryDisplay(vid.category);
                                                const prevVid = userIdx > 0 ? group.videos[userIdx - 1] : null;
                                                const prevCat = prevVid ? getCategoryDisplay(prevVid.category) : null;
                                                const showHeader = currentCat !== prevCat;

                                                return (
                                                    <React.Fragment key={vid.id}>
                                                        {showHeader && (
                                                            <div className="px-4 py-2 mt-2 mb-1">
                                                                <span className="text-[10px] font-extrabold text-gray-400 tracking-wider uppercase border-b border-gray-100 block pb-1">
                                                                    {currentCat}
                                                                </span>
                                                            </div>
                                                        )}
                                                        <div
                                                            onClick={() => handleVideoSelect(vid)}
                                                            className={`
                                                                relative px-4 py-3 cursor-pointer transition-all border-l-4 group flex justify-between items-start gap-3
                                                                ${isActive
                                                                    ? 'bg-yellow-50 border-[#ffc107]'
                                                                    : 'bg-transparent border-transparent hover:bg-gray-50 hover:border-gray-200'
                                                                }
                                                            `}
                                                        >
                                                            <div className="flex gap-3 items-start flex-1">
                                                                <div className="mt-0.5 shrink-0">
                                                                    {vid.type === 'video' ? (
                                                                        isActive ? (
                                                                            <div className="bg-[#ffc107] p-1 rounded-full">
                                                                                <Play size={10} className="text-white fill-current ml-0.5" />
                                                                            </div>
                                                                        ) : (
                                                                            <Play size={16} className="text-gray-300" />
                                                                        )
                                                                    ) : (
                                                                        <FileText size={16} className={isActive ? 'text-[#ffc107]' : 'text-gray-300'} />
                                                                    )}
                                                                </div>
                                                                <div className="flex-1 min-w-0">
                                                                    <p className={`text-sm font-medium leading-snug ${isActive ? 'text-gray-900 font-bold' : 'text-gray-600 group-hover:text-gray-900'}`}>
                                                                        {vid.title}
                                                                    </p>
                                                                </div>
                                                            </div>

                                                            {vid.type === 'document' && (
                                                                <button
                                                                    onClick={(e) => handleDownload(e, vid.url)}
                                                                    className={`
                                                                        shrink-0 p-1.5 rounded-lg transition-all
                                                                        ${isActive
                                                                            ? 'bg-[#652f8e] text-white shadow-sm hover:bg-[#502570]'
                                                                            : 'bg-gray-100 text-gray-600 hover:bg-[#652f8e] hover:text-white'
                                                                        }
                                                                    `}
                                                                    title="Download PDF"
                                                                >
                                                                    <Download size={14} strokeWidth={2.5} />
                                                                </button>
                                                            )}
                                                        </div>
                                                    </React.Fragment>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* MAIN CONTENT (70%) */}
            <div className="flex-1 lg:w-[70%] bg-gray-50 h-full overflow-y-auto p-4 md:p-8 flex flex-col items-center justify-center custom-scrollbar">
                {selectedVideo ? (
                    <div className={`w-full max-w-5xl ${selectedVideo.type === 'document' ? 'h-full md:h-auto md:aspect-video' : 'aspect-video'} transition-all duration-300`}>
                        <div className="bg-black rounded-xl overflow-hidden shadow-lg w-full h-full relative">
                            <iframe
                                src={getEmbedUrl(selectedVideo.url)}
                                className="absolute inset-0 w-full h-full"
                                frameBorder="0"
                                allowFullScreen
                                title={selectedVideo.title}
                            ></iframe>
                        </div>
                    </div>
                ) : (
                    <div className="h-full flex items-center justify-center text-gray-400">
                        <p>Pilih materi untuk mulai belajar</p>
                    </div>
                )}
            </div>

            {/* Mobile Controls */}
            <div className={`lg:hidden fixed ${bottomPosition} left-0 right-0 z-[60] flex items-center justify-center gap-3 pointer-events-none`}>
                <button
                    onClick={() => prevVideo && handleVideoSelect(prevVideo)}
                    disabled={!prevVideo}
                    className={`
                        pointer-events-auto shadow-md bg-white/90 backdrop-blur-sm text-[#652f8e] px-4 py-2 rounded-xl font-bold flex items-center gap-1.5 border border-purple-100 transition-all active:scale-95 text-xs
                        ${!prevVideo ? 'opacity-0 translate-y-10' : 'opacity-100 translate-y-0'}
                    `}
                >
                    <ChevronLeft size={16} />
                    <span>Kembali</span>
                </button>

                <button
                    onClick={() => nextVideo && handleVideoSelect(nextVideo)}
                    disabled={!nextVideo}
                    className={`
                        pointer-events-auto shadow-md bg-[#652f8e]/90 backdrop-blur-sm text-white px-4 py-2 rounded-xl font-bold flex items-center gap-1.5 border border-purple-800 transition-all active:scale-95 text-xs
                        ${!nextVideo ? 'opacity-0 translate-y-10' : 'opacity-100 translate-y-0'}
                    `}
                >
                    <span>Berikutnya</span>
                    <ChevronRight size={16} />
                </button>
            </div>
        </div>
    );
}
