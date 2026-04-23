import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams, useOutletContext } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { projectService } from '../../services/projectService'; // Use Service
import { getEmbedUrl } from '../../utils/helpers';
import {
    Play, Folder, FolderOpen, ChevronDown, FileText, Download, X,
    AlertCircle, Layers, CheckCircle, ChevronLeft, ChevronRight
} from 'lucide-react';

export default function ProjectNonPaidView() {
    const { user } = useAuth();
    const [searchParams, setSearchParams] = useSearchParams();

    // Context from Dashboard (Mobile Menu State)
    const context = useOutletContext();
    const mobileMenuOpen = context?.mobileMateriMenuOpen || false; // Reusing sidebar state
    const setMobileMenuOpen = context?.setMobileMateriMenuOpen || (() => { });

    // Data State
    const [projects, setProjects] = useState([]);
    const [loading, setLoading] = useState(true);

    // UI State
    // Using simple grouping by Competency
    const [expandedGroups, setExpandedGroups] = useState({});

    // 1. Fetch Projects (Use Unified Service V2)
    useEffect(() => {
        const fetchProjects = async () => {
            // Basic Validation
            if (!user?.basis) {
                setLoading(false);
                return;
            }

            setLoading(true);
            try {
                // Use SERVICE instead of manual fetch
                const data = await projectService.getProjects(user);

                // Map Service Data Structure to View Logic
                // (Service returns: judul, level, urutan, link_project, has_competency, myStatus, AND spread raw fields)
                // View expects: title, kompetensi, level, order, url, description
                const fetchedProjects = data.map(p => ({
                    id: p.id,
                    ...p, // Spread remaining fields

                    // Normalization
                    title: p.judul || 'Untitled Project',
                    kompetensi: p.kompetensi || 'General',
                    level: p.level || 'Normal',
                    order: Number(p.urutan || 999),
                    url: p.link_project || p.link || p.url || '',
                    description: p.Deskripsi || p.description || '' // Handle case variations
                }));

                setProjects(fetchedProjects);

            } catch (error) {
                console.error("Error fetching viewer projects:", error);
            } finally {
                setLoading(false);
            }
        };

        fetchProjects();
    }, [user]);

    // 2. Grouping
    const groupedProjects = useMemo(() => {
        const groups = {};
        projects.forEach(p => {
            const k = p.kompetensi || 'Lainnya';
            if (!groups[k]) groups[k] = [];
            groups[k].push(p);
        });
        return Object.keys(groups).map(key => ({
            name: key,
            items: groups[key]
        }));
    }, [projects]);


    // 3. Selection State from URL
    const activeProjectId = searchParams.get('projectId');

    // Auto-select first if none selected
    useEffect(() => {
        if (projects.length > 0 && !activeProjectId) {
            setSearchParams({ projectId: projects[0].id }, { replace: true });
        }
    }, [projects, activeProjectId, setSearchParams]);

    // Derived Selected Project
    const selectedProject = useMemo(() => {
        return projects.find(p => p.id === activeProjectId) || null;
    }, [projects, activeProjectId]);

    // Auto expand group of selected project
    useEffect(() => {
        if (selectedProject) {
            setExpandedGroups(prev => ({
                ...prev,
                [selectedProject.kompetensi]: true
            }));
        }
    }, [selectedProject]);


    // HANDLERS
    const handleSelect = (project) => {
        setSearchParams({ projectId: project.id });
        if (window.innerWidth < 768) setMobileMenuOpen(false);
    };

    const toggleGroup = (groupName) => {
        setExpandedGroups(prev => ({ ...prev, [groupName]: !prev[groupName] }));
    };

    // 4. Navigation Logic (Next/Prev)
    const { prevProject, nextProject } = useMemo(() => {
        if (!selectedProject || projects.length === 0) return { prevProject: null, nextProject: null };

        const currentIndex = projects.findIndex(p => p.id === selectedProject.id);
        if (currentIndex === -1) return { prevProject: null, nextProject: null };

        return {
            prevProject: currentIndex > 0 ? projects[currentIndex - 1] : null,
            nextProject: currentIndex < projects.length - 1 ? projects[currentIndex + 1] : null
        };
    }, [selectedProject, projects]);

    if (loading) return <div className="p-12 text-center text-gray-400">Loading viewer...</div>;

    if (projects.length === 0) return (
        <div className="max-w-4xl mx-auto mt-8 px-4">
            <div className="text-center py-20 bg-white rounded-3xl border-2 border-dashed border-gray-200">
                <h3 className="text-lg font-bold text-gray-400">Belum ada project tersedia.</h3>
            </div>
        </div>
    );

    return (
        <div className="flex flex-col lg:flex-row h-[calc(100vh-176px)] lg:h-[calc(100vh-80px)] overflow-hidden bg-white">

            {/* SIDEBAR (30%) */}
            <div className={`
                fixed inset-0 z-[70] lg:static lg:bg-transparent lg:z-0 lg:w-[30%] shrink-0 border-r border-gray-100 flex flex-col
                ${mobileMenuOpen ? 'block' : 'hidden lg:flex'}
            `}>
                {/* Backdrop mobile */}
                <div
                    className="absolute inset-0 bg-black/50 backdrop-blur-sm lg:hidden"
                    onClick={() => setMobileMenuOpen(false)}
                />
                <div className={`
                    absolute z-10 left-0 top-0 bottom-0 w-80 bg-white shadow-2xl overflow-hidden lg:shadow-none lg:static lg:w-full lg:h-full flex flex-col transition-transform duration-300
                    ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
                `}>
                    {/* Sidebar Header */}
                    <div className="p-5 border-b border-gray-100 flex items-center justify-between bg-white">
                        <div>
                            <h2 className="text-lg font-extrabold text-[#2e1a47] flex items-center gap-2">
                                <Layers className="text-[#652f8e]" size={20} />
                                Daftar Project
                            </h2>
                            <p className="text-xs text-gray-400 mt-0.5 font-medium">{projects.length} project tersedia</p>
                        </div>
                        <button onClick={() => setMobileMenuOpen(false)} className="lg:hidden p-2 text-gray-400 hover:text-red-500 bg-gray-50 rounded-lg">
                            <X size={20} />
                        </button>
                    </div>

                    {/* List */}
                    <div className="flex-1 overflow-y-auto custom-scrollbar bg-white pb-20 lg:pb-0">
                        {groupedProjects.map((group) => {
                            const isExpanded = expandedGroups[group.name];
                            return (
                                <div key={group.name} className="border-b border-gray-50 last:border-0">
                                    <button
                                        onClick={() => toggleGroup(group.name)}
                                        className="w-full flex items-center justify-between p-4 hover:bg-gray-50 transition-colors sticky top-0 bg-white z-10"
                                    >
                                        <span className="font-bold text-[#652f8e] text-sm text-left line-clamp-1">{group.name}</span>
                                        <div className={`transition-transform duration-300 ${isExpanded ? 'rotate-180' : ''}`}>
                                            <ChevronDown size={16} className="text-gray-400" />
                                        </div>
                                    </button>

                                    {isExpanded && (
                                        <div className="bg-[#fdfaff]">
                                            {group.items.map((proj) => {
                                                const isActive = selectedProject?.id === proj.id;
                                                return (
                                                    <div
                                                        key={proj.id}
                                                        onClick={() => handleSelect(proj)}
                                                        className={`
                                                            px-4 py-3 cursor-pointer transition-all border-l-4 group flex items-start gap-3
                                                            ${isActive ? 'bg-purple-50 border-[#652f8e]' : 'bg-transparent border-transparent hover:bg-gray-50'}
                                                        `}
                                                    >
                                                        <FileText size={16} className={`mt-0.5 ${isActive ? 'text-[#652f8e]' : 'text-gray-300'}`} />
                                                        <div className="flex-1 min-w-0">
                                                            <p className={`text-sm font-medium leading-snug ${isActive ? 'text-gray-900 font-bold' : 'text-gray-600 group-hover:text-gray-900'}`}>
                                                                {proj.title}
                                                            </p>
                                                        </div>
                                                    </div>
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
                {selectedProject ? (
                    <div className="w-full h-full flex flex-col gap-4">
                        {/* Title Header */}
                        <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-sm flex flex-col md:flex-row justify-between items-start md:items-center gap-2">
                            <div>
                                <h1 className="text-[14px] font-bold text-[#2e1a47] flex items-center gap-2">
                                    {selectedProject.title}
                                </h1>
                                <span className="text-[11px] text-gray-500">{selectedProject.kompetensi}</span>
                            </div>
                            {selectedProject.level && (
                                <span className={`
                                    px-3 py-1 rounded-full text-xs font-bold border
                                    ${selectedProject.level === 'Mudah' ? 'bg-green-100 text-green-700 border-green-200' :
                                        selectedProject.level === 'Sedang' ? 'bg-yellow-100 text-yellow-700 border-yellow-200' :
                                            'bg-red-100 text-red-700 border-red-200'}
                                `}>
                                    {selectedProject.level}
                                </span>
                            )}
                        </div>

                        {/* Viewer */}
                        <div className="flex-1 bg-black rounded-xl overflow-hidden shadow-lg relative min-h-[400px]">
                            {selectedProject.url ? (
                                <iframe
                                    src={getEmbedUrl(selectedProject.url)}
                                    className="absolute inset-0 w-full h-full"
                                    frameBorder="0"
                                    allowFullScreen
                                    title={selectedProject.title}
                                ></iframe>
                            ) : (
                                <div className="absolute inset-0 flex items-center justify-center text-gray-500 bg-gray-100">
                                    <div className="text-center">
                                        <AlertCircle size={40} className="mx-auto mb-2 opacity-50" />
                                        <p>Link instruksi tidak tersedia.</p>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Description (Optional) */}
                        {selectedProject.description && (
                            <div className="bg-white p-6 rounded-xl border border-gray-100 text-gray-600 text-[11px] leading-relaxed">
                                <h3 className="font-bold text-gray-900 mb-2 text-[12px]">Deskripsi Project</h3>
                                {selectedProject.description}
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="h-full flex items-center justify-center text-gray-400">
                        <p>Pilih project untuk melihat instruksi</p>
                    </div>
                )}
            </div>

            {/* Mobile Navigation Controls (Fixed Bottom) */}
            <div className={`lg:hidden fixed bottom-[100px] left-0 right-0 z-[60] flex items-center justify-center gap-3 pointer-events-none`}>
                {/* PREV BUTTON */}
                <button
                    onClick={() => prevProject && handleSelect(prevProject)}
                    disabled={!prevProject}
                    className={`
                        pointer-events-auto shadow-md bg-white/90 backdrop-blur-sm text-[#652f8e] px-4 py-2 rounded-xl font-bold flex items-center gap-1.5 border border-purple-100 transition-all active:scale-95 text-xs
                        ${!prevProject ? 'opacity-0 translate-y-10' : 'opacity-100 translate-y-0'}
                    `}
                >
                    <ChevronLeft size={16} />
                    <span>Kembali</span>
                </button>

                {/* NEXT BUTTON */}
                <button
                    onClick={() => nextProject && handleSelect(nextProject)}
                    disabled={!nextProject}
                    className={`
                        pointer-events-auto shadow-md bg-[#652f8e]/90 backdrop-blur-sm text-white px-4 py-2 rounded-xl font-bold flex items-center gap-1.5 border border-purple-800 transition-all active:scale-95 text-xs
                        ${!nextProject ? 'opacity-0 translate-y-10' : 'opacity-100 translate-y-0'}
                    `}
                >
                    <span>Berikutnya</span>
                    <ChevronRight size={16} />
                </button>
            </div>

        </div>
    );
}
