import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { certCurriculumService } from '../../../services/certCurriculumService';
import { ArrowLeft, Edit3, Loader2, FileText, Award } from 'lucide-react';

export default function SertifikatPreview() {
    const { kodeBasis } = useParams();
    const navigate = useNavigate();
    const [certData, setCertData] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        (async () => {
            const searchParams = new URLSearchParams(window.location.search);
            const versionId = searchParams.get('v');

            let data;
            if (versionId) {
                data = await certCurriculumService.getVersion(kodeBasis, versionId);
            } else {
                data = await certCurriculumService.getActiveVersion(kodeBasis);
            }

            // Normalize: getActiveVersion/getVersion returns a version object {items,...}, wrap as {items}
            setCertData(data ? { items: data.items || [], label: data.label } : null);
            setLoading(false);
        })();
    }, [kodeBasis]);

    if (loading) {
        return (
            <div className="flex items-center justify-center min-h-[60vh] text-gray-400 gap-2">
                <Loader2 size={24} className="animate-spin text-[#652f8e]" /> Memuat preview...
            </div>
        );
    }

    if (!certData) {
        return (
            <div className="max-w-2xl mx-auto text-center py-16">
                <Award size={48} className="mx-auto mb-3 text-gray-200" />
                <h3 className="font-bold text-gray-400">Belum ada kurikulum untuk {kodeBasis}</h3>
                <button onClick={() => navigate(-1)} className="mt-4 text-sm text-[#652f8e] font-semibold hover:underline">← Kembali</button>
            </div>
        );
    }

    const items = certData.items || [];

    // Build CAPAIAN_LIST text (Sertifikat Penyelesaian)
    const capaianLines = items.map((comp, i) => {
        const lines = [`${i + 1}. ${comp.nama_kompetensi || '-'}`];
        (comp.topiks || []).forEach(t => {
            if (t.topik) {
                lines.push(`    •  ${t.topik}`);
                if (t.sub_topik) {
                    t.sub_topik.split(/;\s*/).filter(s => s.trim()).forEach(sub => {
                        lines.push(`         ↳ ${sub.trim()}`);
                    });
                }
            }
        });
        return lines.join('\n');
    }).join('\n\n');

    // Build competency table data (Sertifikat Kompetensi)
    const hasLinkedQuizzes = items.some(c => (c.linked_quizzes || []).length > 0);

    return (
        <div className="max-w-3xl mx-auto space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <button onClick={() => navigate(-1)} className="p-2 rounded-xl border border-gray-200 text-gray-500 hover:bg-gray-50">
                        <ArrowLeft size={18} />
                    </button>
                    <div>
                        <h1 className="text-xl font-bold text-[#2e1a47]">
                            Preview Kurikulum — {kodeBasis}
                            {certData?.label && <span className="ml-2 text-sm font-normal text-purple-500 bg-purple-50 px-2 py-0.5 rounded-full">Versi: {certData.label}</span>}
                        </h1>
                        <p className="text-xs text-gray-400 mt-0.5">Tampilan ini mencerminkan output yang akan tercetak di PDF sertifikat.</p>
                    </div>
                </div>
                <button onClick={() => navigate(`/class-management/${kodeBasis}/sertifikat/edit`)} className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold text-white bg-[#652f8e] hover:bg-[#502570]">
                    <Edit3 size={15} /> Edit
                </button>
            </div>

            {/* Sertifikat Penyelesaian Preview */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] overflow-hidden">
                <div className="bg-gradient-to-r from-[#2e1a47] to-[#652f8e] px-6 py-4 flex items-center gap-2">
                    <FileText size={18} className="text-white" />
                    <h2 className="text-white font-bold text-sm">🏆 Sertifikat Penyelesaian — Lampiran Capaian</h2>
                </div>
                <div className="p-6">
                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-3">
                        Isi Placeholder <code className="bg-gray-100 px-1 rounded">{'{{CAPAIAN_LIST}}'}</code>
                    </p>
                    {items.length === 0 ? (
                        <p className="text-sm text-gray-400 italic">Belum ada kompetensi.</p>
                    ) : (
                        <div className="bg-gray-50 rounded-xl p-4 text-xs text-gray-700 leading-relaxed border border-gray-100 space-y-3 font-mono">
                            {items.map((comp, i) => (
                                <div key={i}>
                                    <div className="font-bold text-gray-800 mb-1">{i + 1}. {comp.nama_kompetensi || '-'}</div>
                                    <div className="space-y-1">
                                        {(comp.topiks || []).map((t, ti) => t.topik && (
                                            <div key={ti} className="pl-4">
                                                <div className="flex items-start gap-1">
                                                    <span className="shrink-0">•</span>
                                                    <span>{t.topik}</span>
                                                </div>
                                                {t.sub_topik && (
                                                    <div className="pl-4 mt-0.5 space-y-0.5">
                                                        {t.sub_topik.split(/;\s*/).filter(s => s.trim()).map((sub, si) => (
                                                            <div key={si} className="flex items-start gap-1 text-gray-500">
                                                                <span className="shrink-0">↳</span>
                                                                <span>{sub.trim()}</span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* Sertifikat Kompetensi Preview */}
            {hasLinkedQuizzes && (
                <div className="bg-white rounded-2xl border border-gray-100 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] overflow-hidden">
                    <div className="bg-gradient-to-r from-[#1a3a47] to-[#2f8e65] px-6 py-4 flex items-center gap-2">
                        <Award size={18} className="text-white" />
                        <h2 className="text-white font-bold text-sm">📜 Sertifikat Kompetensi — Tabel Nilai</h2>
                    </div>
                    <div className="p-6">
                        <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-3">
                            Placeholder: <code className="bg-gray-100 px-1 rounded">COMP_NAMA_N</code>, <code className="bg-gray-100 px-1 rounded">COMP_KNOW_N</code>, <code className="bg-gray-100 px-1 rounded">COMP_SKILL_N</code>
                        </p>
                        <div className="overflow-x-auto">
                            <table className="w-full text-xs border border-gray-200 rounded-xl overflow-hidden">
                                <thead>
                                    <tr className="bg-gray-50">
                                        <th className="text-left px-4 py-2.5 font-bold text-gray-600 border-b border-gray-200">Kompetensi</th>
                                        <th className="px-4 py-2.5 font-bold text-gray-600 border-b border-gray-200 text-center">Knowledge</th>
                                        <th className="px-4 py-2.5 font-bold text-gray-600 border-b border-gray-200 text-center">Skill</th>
                                        <th className="px-4 py-2.5 font-bold text-gray-600 border-b border-gray-200 text-center">Status</th>
                                        <th className="px-4 py-2.5 font-bold text-gray-600 border-b border-gray-200">Linked Quizzes</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {items.map((comp, i) => (
                                        <tr key={i} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
                                            <td className="px-4 py-2.5 font-medium text-[#2e1a47]">{comp.nama_kompetensi || '-'}</td>
                                            <td className="px-4 py-2.5 text-center text-gray-400 font-mono">{'{{COMP_KNOW_' + (i + 1) + '}}'}</td>
                                            <td className="px-4 py-2.5 text-center text-gray-400 font-mono">{'{{COMP_SKILL_' + (i + 1) + '}}'}</td>
                                            <td className="px-4 py-2.5 text-center text-gray-400 font-mono">{'{{COMP_STATUS_' + (i + 1) + '}}'}</td>
                                            <td className="px-4 py-2.5">
                                                <div className="flex flex-wrap gap-1">
                                                    {(comp.linked_quizzes || []).map((q, qi) => (
                                                        <span key={qi} className="text-[10px] bg-purple-100 text-purple-700 px-1.5 py-0.5 rounded font-semibold">
                                                            {q.id_kompetensi}_{q.tipe}
                                                        </span>
                                                    ))}
                                                    {(comp.linked_quizzes || []).length === 0 && (
                                                        <span className="text-[10px] text-gray-400 italic">Belum ada</span>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                    {/* Avg row */}
                                    <tr className="bg-gray-50 font-bold">
                                        <td className="px-4 py-2.5 text-[#2e1a47]">Rata-rata</td>
                                        <td className="px-4 py-2.5 text-center text-gray-400 font-mono">{'{{AVG_KNOW}}'}</td>
                                        <td className="px-4 py-2.5 text-center text-gray-400 font-mono">{'{{AVG_SKILL}}'}</td>
                                        <td className="px-4 py-2.5 text-center text-gray-400 font-mono">{'{{AVG_STATUS}}'}</td>
                                        <td className="px-4 py-2.5 text-gray-400 text-xs">Dihitung otomatis dari nilai siswa</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                        <p className="text-xs text-gray-400 mt-3 flex items-center gap-1">
                            Posttest: <code className="bg-gray-100 px-1 rounded font-mono">{'{{POST_TEST}}'}</code> —
                            Status: <code className="bg-gray-100 px-1 rounded font-mono">{'{{FINAL_STATUS}}'}</code>
                        </p>
                    </div>
                </div>
            )}

            {/* Topiks detail */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] p-6 space-y-4">
                <h3 className="font-bold text-sm text-[#2e1a47]">Detail Kompetensi & Topiks</h3>
                {items.map((comp, i) => (
                    <div key={i} className="border border-gray-100 rounded-xl p-4">
                        <div className="flex items-center gap-2 mb-2">
                            <span className="text-xs font-bold text-white bg-[#652f8e] w-5 h-5 rounded-full flex items-center justify-center shrink-0">{i + 1}</span>
                            <span className="font-bold text-sm text-[#2e1a47]">{comp.nama_kompetensi || '(kosong)'}</span>
                        </div>
                        <ul className="pl-7 space-y-1">
                            {(comp.topiks || []).map((t, ti) => (
                                <li key={ti} className="text-xs text-gray-700">
                                    <span className="font-medium">• {t.topik || <em className="text-gray-400">kosong</em>}</span>
                                    {t.sub_topik && (
                                        <ul className="pl-4 mt-0.5 space-y-0.5">
                                            {t.sub_topik.split(/;\s*/).filter(s => s.trim()).map((sub, si) => (
                                                <li key={si} className="text-gray-400 flex items-start gap-1">
                                                    <span className="text-gray-300 shrink-0">↳</span>
                                                    <span>{sub.trim()}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </div>
                ))}
            </div>
        </div>
    );
}
