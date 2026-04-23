import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useOutletContext } from 'react-router-dom';
import { collection, query, where, getDocs, doc, setDoc, getDoc, deleteDoc, updateDoc, serverTimestamp, deleteField } from 'firebase/firestore';
import { db } from '../../../lib/firebase';
import { HelpCircle, Plus, Loader2, Trash2, Edit3, Upload, X, PlayCircle, GripVertical, Save, Wand2, Sparkles } from 'lucide-react';
import Swal from 'sweetalert2';
import { assessmentCollectionService } from '../../../services/assessmentCollectionService';
import { runSeedMigration } from '../../../utils/seedAssessmentCollection';
import { fixPrepostDuplicates } from '../../../utils/fixPrepostDuplicates';

function TipeBadge({ typeAssessment, displayType }) {
    // Prioritize new type_assessment field, fallback to old displayType
    const t = (typeAssessment || displayType || '').toLowerCase();
    let label, bg, color;

    if (t === 'prepost' || t.includes('prepost_bank')) {
        label = 'PREPOST'; bg = '#e0e7ff'; color = '#4338ca'; // indigo
    } else if (t.includes('pretest') || t === 'pre') {
        label = 'PRE-TEST'; bg = '#cffafe'; color = '#0e7490'; // cyan
    } else if (t.includes('posttest') || t === 'post') {
        label = 'POST-TEST'; bg = '#ffedd5'; color = '#c2410c'; // orange
    } else if (t === 'kuis' || t.includes('module_pack') || t.includes('kuis')) {
        label = 'KUIS'; bg = '#f0fdf4'; color = '#15803d'; // green
    } else {
        label = t.toUpperCase() || 'UMUM'; bg = '#f8f9fc'; color = '#6b7280';
    }

    return <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ background: bg, color }}>{label}</span>;
}

function SubTypeBadge({ label }) {
    const isKnowledge = label === 'Knowledge';
    return (
        <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${
            isKnowledge ? 'bg-purple-100 text-purple-700' : 'bg-emerald-100 text-emerald-700'
        }`}>{label}</span>
    );
}

export default function QuizManager() {
    const { kodeBasis } = useParams();
    const navigate = useNavigate();
    const { setHeaderActions } = useOutletContext();
    const [quizzes, setQuizzes] = useState([]);
    const [loading, setLoading] = useState(true);
    // Modal state — step 1: pilih kategori, step 2: isi nama
    const [modal, setModal] = useState({
        isOpen: false,
        step: 1,           // 1 = pilih kategori, 2 = isi nama
        kategori: '',      // 'PREPOST' | 'KUIS'
        nama: '',          // nama kompetensi / kuis
    });
    const [isSaving, setIsSaving] = useState(false);
    const [isSeeding, setIsSeeding] = useState(false);
    const [isFixing, setIsFixing] = useState(false);
    const [programType, setProgramType] = useState('WPB');
    const [rawRoadmap, setRawRoadmap] = useState([]);
    const [isReordering, setIsReordering] = useState(false);
    const [draggedIdx, setDraggedIdx] = useState(null);
    const fileInputRef = useRef(null);

    const fetchQuizzes = async () => {
        setLoading(true);
        try {
            // 1. Fetch Roadmap from Assessment Parent
            const assessmentRef = doc(db, 'assessment', kodeBasis);
            const assessmentSnap = await getDoc(assessmentRef);
            const assessmentData = assessmentSnap.exists() ? assessmentSnap.data() : {};
            const roadmap = assessmentData.roadmap || [];
            setProgramType(assessmentData.programType || 'WPB');
            setRawRoadmap(roadmap);

            // 2. Fetch Quizzes from Sub-collection
            const quizzesSnap = await getDocs(collection(db, 'assessment', kodeBasis, 'quizzes'));
            const quizzesData = quizzesSnap.docs.reduce((acc, d) => {
                acc[d.id] = { id: d.id, ...d.data() };
                return acc;
            }, {});

            // 3. Merge: Prioritize Roadmap for display names
            const mergedQuizzes = [];
            const processedIds = new Set();
            const prepostTracker = {}; // { quizId: { pre: boolean, post: boolean } }
            
            // First, process items in roadmap
            roadmap.forEach(item => {
                const quizId = (item.quizRef || item.id_kompetensi || '').trim().replace(/\s+/g, '_');
                const quizDoc = quizzesData[quizId];
                
                if (quizDoc) {
                    const isPre = item.tipe?.toLowerCase().includes('pretest');
                    const isPost = item.tipe?.toLowerCase().includes('posttest');
                    const isPrepost = isPre || isPost || quizDoc.type_assessment === 'PREPOST';

                    if (isPrepost) {
                        const mode = quizDoc.prepost_mode || 'shared';
                        if (!prepostTracker[quizId]) prepostTracker[quizId] = { pre: false, post: false };

                        if (mode === 'shared') {
                            // Show 1 Pretest and 1 Posttest
                            if (isPre && !prepostTracker[quizId].pre) {
                                mergedQuizzes.push({ ...quizDoc, id: quizId, displayTitle: 'Pretest', displayType: 'Pretest' });
                                prepostTracker[quizId].pre = true;
                            } else if (isPost && !prepostTracker[quizId].post) {
                                mergedQuizzes.push({ ...quizDoc, id: quizId, displayTitle: 'Posttest', displayType: 'Posttest' });
                                prepostTracker[quizId].post = true;
                            }
                        } else {
                            // Separate mode: Only show 1 entry (Pretest) as requested
                            if (!processedIds.has(quizId)) {
                                mergedQuizzes.push({ ...quizDoc, id: quizId, displayTitle: item.nama_kompetensi || 'Pretest', displayType: 'Pretest' });
                                processedIds.add(quizId);
                            }
                        }
                    } else {
                        // Regular KUIS: Only show once
                        if (!processedIds.has(quizId)) {
                            mergedQuizzes.push({
                                ...quizDoc,
                                id: quizId,
                                displayTitle: item.nama_kompetensi || quizId,
                                displayType: item.tipe || quizDoc.tipe || 'UMUM'
                            });
                            processedIds.add(quizId);
                        }
                    }
                }
            });

            // Then, add any leftover quizzes in sub-collection that are NOT in roadmap
            Object.values(quizzesData).forEach(quizDoc => {
                if (!processedIds.has(quizDoc.id) && !prepostTracker[quizDoc.id]) {
                    mergedQuizzes.push({
                        ...quizDoc,
                        displayTitle: quizDoc.id,
                        displayType: quizDoc.tipe || 'UMUM'
                    });
                }
            });

            setQuizzes(mergedQuizzes);
        } catch (error) { 
            console.error("fetchQuizzes error:", error);
            Swal.fire('Error', 'Gagal memuat daftar kuis.', 'error'); 
        }
        finally { setLoading(false); }
    };

    useEffect(() => { fetchQuizzes(); }, [kodeBasis]);

    const handleSeedMigration = async () => {
        Swal.fire({
            title: 'Mulai Migrasi Data?',
            text: 'Ini akan menyalin data dari curriculum_v2 dan questions_v2 ke collection assessment baru. Lanjutkan?',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#652f8e',
            confirmButtonText: 'Ya, Migrasi'
        }).then(async (result) => {
            if (result.isConfirmed) {
                setIsSeeding(true);
                Swal.fire({ title: 'Migrasi Berjalan...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
                const res = await runSeedMigration();
                setIsSeeding(false);
                if (res.success) {
                    Swal.fire('Sukses', `Migrasi selesai.\nBases: ${res.stats.basesProcessed}\nQuizzes: ${res.stats.quizzesMigrated}\nErrors: ${res.stats.errors}`, 'success');
                } else {
                    Swal.fire('Gagal', `Migrasi gagal: ${res.error}`, 'error');
                }
            }
        });
    };    const handleFixPrepost = async () => {
        const { isConfirmed } = await Swal.fire({
            title: 'Fix & Clean Roadmap?',
            html: `Script ini akan melakukan:<br/><br/>
                    ✅ <b>Fix PREPOST</b>: Deduplikasi soal (Shared vs Separate)<br/>
                    ✅ <b>Clean Roadmap</b>: Hapus baris duplikat yang tidak perlu<br/>
                    ✅ <b>Seed Data</b>: Hitung & simpan Jumlah Kompetensi otomatis<br/>
                    ✅ <b>Standardize</b>: Pastikan urutan rapi kembali<br/><br/>
                   <b>Aman dijalankan berkali-kali</b>`,
            icon: 'info',
            showCancelButton: true,
            confirmButtonColor: '#652f8e',
            confirmButtonText: 'Ya, Bersihkan',
            cancelButtonText: 'Batal'
        });

        if (!isConfirmed) return;

        setIsFixing(true);
        const logs = [];

        Swal.fire({
            title: 'Memproses Cleanup...',
            html: '<pre id="fix-log" style="font-size:11px;max-height:280px;overflow-y:auto;text-align:left;background:#f9f9f9;padding:8px;border-radius:8px;white-space:pre-wrap;">Memulai...</pre>',
            allowOutsideClick: false,
            showConfirmButton: false,
        });

        try {
            const addLog = (msg) => {
                logs.push(msg);
                const el = document.getElementById('fix-log');
                if (el) { el.textContent = logs.join('\n'); el.scrollTop = el.scrollHeight; }
            };

            // 1. Jalankan fix duplikat soal (legacy logic)
            addLog("Menganalisis bank soal PREPOST...");
            const resFix = await fixPrepostDuplicates(addLog);
            
            // 2. Jalankan Cleanup Roadmap
            addLog("\nMembersihkan Roadmap (Deduplikasi baris)...");
            const assessmentRef = doc(db, 'assessment', kodeBasis);
            const snap = await getDoc(assessmentRef);
            
            if (snap.exists()) {
                const data = snap.data();
                const roadmap = data.roadmap || [];
                const newRoadmap = [];
                const processed = new Set(); // For regular kuis
                const prepostSeen = {}; // { quizId: { pre: bool, post: bool } }

                roadmap.forEach((item, idx) => {
                    const qId = (item.quizRef || item.id_kompetensi || '').trim().replace(/\s+/g, '_');
                    const tipe = (item.tipe || '').toLowerCase();
                    const key = `${qId}_${tipe}`;

                    if (!processed.has(key)) {
                        newRoadmap.push(item);
                        processed.add(key);
                    } else {
                        addLog(`🗑️ Menghapus duplikat: ${item.nama_kompetensi} (${tipe})`);
                    }
                });

                // --- SEED: Calculate jumlah_kompetensi ---
                let maxKompetensi = 0;
                newRoadmap.forEach(item => {
                    const idKom = item.id_kompetensi || '';
                    if (idKom.toLowerCase().includes('kompetensi')) {
                        const match = idKom.match(/\d+/);
                        if (match) {
                            const num = parseInt(match[0]);
                            if (num > maxKompetensi) maxKompetensi = num;
                        }
                    }
                });

                await updateDoc(assessmentRef, { 
                    roadmap: newRoadmap,
                    jumlah_kompetensi: maxKompetensi 
                });
                addLog(`✅ Roadmap dibersihkan. Sisa ${newRoadmap.length} baris.`);
                addLog(`✅ Seed Selesai: Jumlah Kompetensi diatur ke ${maxKompetensi}.`);
                
                setIsFixing(false);
                Swal.fire({
                    title: '✅ Cleanup Selesai!',
                    html: `Roadmap telah dibersihkan dari duplikasi.<br/><br/><pre style="font-size:10px;max-height:200px;overflow-y:auto;text-align:left;background:#f9f9f9;padding:8px;border-radius:8px;white-space:pre-wrap;">${logs.join('\n')}</pre>`,
                    icon: 'success',
                    confirmButtonColor: '#652f8e'
                }).then(() => fetchQuizzes());
            } else {
                throw new Error("Dokumen assessment tidak ditemukan.");
            }
        } catch (err) {
            console.error(err);
            setIsFixing(false);
            Swal.fire('Gagal', err.message, 'error');
        }
    };

    const handleFileUpload = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        Swal.fire({ title: 'Memproses...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        try {
            const XLSX = await import('xlsx');
            const reader = new FileReader();
            reader.onload = async (evt) => {
                try {
                    const data = XLSX.utils.sheet_to_json(XLSX.read(evt.target.result, { type: 'binary' }).Sheets[XLSX.read(evt.target.result, { type: 'binary' }).SheetNames[0]]);
                    if (!data.length) return Swal.fire('Kosong', 'File tidak ada data.', 'warning');

                    const quizMap = {}, currMap = {};
                    data.forEach(row => {
                        const qId = (row['ID Kuis'] || row['ID_Kompetensi'] || '').toString().trim().toUpperCase();
                        if (!qId) return;
                        const tipe = (row['Tipe Kuis'] || row['Tipe'] || 'UMUM').toUpperCase();
                        const nama = row['Nama Kuis / Topik'] || row['Topik'] || qId;
                        if (!quizMap[qId]) quizMap[qId] = { tipe, soal_list: [] };
                        if (!currMap[qId]) currMap[qId] = { id: qId, title: nama, type: tipe };
                        quizMap[qId].soal_list.push({ Pertanyaan: row['Pertanyaan'] || '', Opsi_A: row['Opsi A'] || row['Opsi_A'] || '', Opsi_B: row['Opsi B'] || row['Opsi_B'] || '', Opsi_C: row['Opsi C'] || row['Opsi_C'] || '', Opsi_D: row['Opsi D'] || row['Opsi_D'] || '', Kunci: (row['Kunci Jawaban'] || row['Kunci'] || 'A').toUpperCase(), Feedback_Benar: row['Feedback Benar'] || '', Feedback_Salah: row['Feedback Salah'] || '' });
                    });

                    for (const [qId, qData] of Object.entries(quizMap)) {
                        const payload = {
                            kode_basis: kodeBasis,
                            tipe: qData.tipe,
                            type_assessment: qData.tipe?.toUpperCase().includes('PREPOST') ? 'PREPOST' : 'Kuis',
                            soal_list: qData.soal_list,
                            last_updated: serverTimestamp()
                        };
                        // Legacy Write
                        await setDoc(doc(db, 'questions_v2', qId), payload, { merge: true });
                        // DUAL_WRITE: remove after cutover
                        await assessmentCollectionService.saveQuiz(kodeBasis, qId, payload);
                    }

                    const currRef = doc(db, 'curriculum_v2', kodeBasis);
                    const currSnap = await getDoc(currRef);
                    let existing = currSnap.exists() ? (currSnap.data().items || []) : [];
                    Object.values(currMap).forEach(ni => { if (!existing.find(ei => ei.id === ni.id)) existing.push(ni); });
                    // Legacy Write
                    await setDoc(currRef, { items: existing }, { merge: true });
                    // DUAL_WRITE: remove after cutover (Note: programType defaults to OTHERS here, should be updated if needed)
                    await assessmentCollectionService.saveRoadmap(kodeBasis, existing, 'OTHERS'); 

                    Swal.fire('Berhasil!', 'Bank soal berhasil di-import.', 'success'); fetchQuizzes();
                } catch { Swal.fire('Error', 'Gagal memproses data.', 'error'); }
            };
            reader.readAsBinaryString(file);
        } catch { Swal.fire('Error', 'Gagal membaca file.', 'error'); }
        finally { e.target.value = ''; }
    };

    const handleDragStart = (idx) => setDraggedIdx(idx);
    const handleDragOver = (e, idx) => {
        e.preventDefault();
        if (draggedIdx === null || draggedIdx === idx) return;
        const newQuizzes = [...quizzes];
        const draggedItem = newQuizzes[draggedIdx];
        newQuizzes.splice(draggedIdx, 1);
        newQuizzes.splice(idx, 0, draggedItem);
        setQuizzes(newQuizzes);
        setDraggedIdx(idx);
        setIsReordering(true);
    };
    const handleDrop = (e) => {
        e.preventDefault();
        setDraggedIdx(null);
    };

    const handleSaveOrder = async () => {
        setIsSaving(true);
        try {
            let newRoadmap = [];
            let currentUrutan = 1;
            
            quizzes.forEach(quiz => {
                const items = rawRoadmap.filter(r => (r.quizRef || r.id_kompetensi || '').trim().replace(/\s+/g, '_') === quiz.id);
                if (items.length > 0) {
                    items.sort((a, b) => (a.urutan || 0) - (b.urutan || 0));
                    items.forEach(item => {
                        newRoadmap.push({ ...item, urutan: currentUrutan++ });
                    });
                }
            });
            
            const quizIds = new Set(quizzes.map(q => q.id));
            const orphanItems = rawRoadmap.filter(r => !quizIds.has((r.quizRef || r.id_kompetensi || '').trim().replace(/\s+/g, '_')));
            orphanItems.sort((a, b) => (a.urutan || 0) - (b.urutan || 0));
            orphanItems.forEach(item => {
                newRoadmap.push({ ...item, urutan: currentUrutan++ });
            });

            // ENFORCE: Posttest always at the end
            const posttests = newRoadmap.filter(r => r.tipe?.toLowerCase().includes('posttest'));
            const others = newRoadmap.filter(r => !r.tipe?.toLowerCase().includes('posttest'));
            const finalRoadmap = [...others, ...posttests];
            
            // Re-renumber urutan after move
            finalRoadmap.forEach((item, idx) => {
                item.urutan = idx + 1;
            });

            // Calculate maxKompetensi
            let maxKompetensi = 0;
            finalRoadmap.forEach(item => {
                const idKom = item.id_kompetensi || '';
                if (idKom.toLowerCase().includes('kompetensi')) {
                    const match = idKom.match(/\d+/);
                    if (match) {
                        const num = parseInt(match[0]);
                        if (num > maxKompetensi) maxKompetensi = num;
                    }
                }
            });

            const assessmentRef = doc(db, 'assessment', kodeBasis);
            await updateDoc(assessmentRef, { 
                roadmap: finalRoadmap,
                jumlah_kompetensi: maxKompetensi
            });
            
            setRawRoadmap(finalRoadmap);
            setIsReordering(false);
            Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Urutan berhasil disimpan!', showConfirmButton: false, timer: 2000 });
            fetchQuizzes(); // Refresh display
        } catch (err) {
            Swal.fire('Error', 'Gagal menyimpan urutan: ' + err.message, 'error');
        } finally {
            setIsSaving(false);
        }
    };

    const handleSaveQuiz = async (e) => {
        e.preventDefault();

        const namaClean = modal.nama.trim();
        if (!namaClean) return Swal.fire('Warning', 'Nama wajib diisi.', 'warning');

        setIsSaving(true);
        try {
            const isPrepost = modal.kategori === 'PREPOST';

            // --- Generate Doc ID ---
            const docId = isPrepost
                ? `${kodeBasis}_PREPOST`
                : `${kodeBasis}_MODUL_${namaClean.replace(/\s+/g, '_')}`;

            // --- Quiz payload ---
            const quizPayload = {
                kode_basis: kodeBasis,
                quizId: docId,
                type_assessment: isPrepost ? 'PREPOST' : 'Kuis',
                last_updated: serverTimestamp(),
                ...(isPrepost
                    ? { soal_list: [], prepost_mode: 'shared' }
                    : programType === 'BOOTCAMP'
                        ? { knowledge: [], skill: [] }
                        : { soal_list: [] }
                )
            };

            await assessmentCollectionService.saveQuiz(kodeBasis, docId, quizPayload);

            // --- Update roadmap di assessment/{kodeBasis} ---
            const assessmentRef = doc(db, 'assessment', kodeBasis);
            const assessmentSnap = await getDoc(assessmentRef);
            const existingData = assessmentSnap.exists() ? assessmentSnap.data() : {};
            let existingRoadmap = existingData.roadmap || [];

            let newEntries = [];
            if (isPrepost) {
                // Tambah 2 entry: Pretest + Posttest (jika belum ada)
                const alreadyHas = existingRoadmap.some(r => r.quizRef === docId);
                if (!alreadyHas) {
                    newEntries = [
                        { id_kompetensi: 'Intro', nama_kompetensi: 'Pretest', tipe: 'Pretest', kkm: 0, urutan: 1, quizRef: docId, max_attempts: 1 },
                        { id_kompetensi: 'Final', nama_kompetensi: 'Posttest', tipe: 'Posttest', kkm: 70, urutan: 999, quizRef: docId, max_attempts: 3 },
                    ];
                }
            } else {
                // Tambah entry Kuis/Kompetensi (jika belum ada)
                const alreadyHas = existingRoadmap.some(r => r.quizRef === docId);
                if (!alreadyHas) {
                    const nomorKomp = existingRoadmap.filter(r => r.tipe === 'Knowledge' || r.tipe === 'Kuis').length + 1;
                    if (programType === 'BOOTCAMP') {
                        newEntries = [
                            { id_kompetensi: `Kompetensi ${nomorKomp}`, nama_kompetensi: namaClean, tipe: 'Knowledge', kkm: 70, urutan: 50, quizRef: docId, max_attempts: 3 },
                            { id_kompetensi: `Kompetensi ${nomorKomp}`, nama_kompetensi: namaClean, tipe: 'Skill',     kkm: 70, urutan: 51, quizRef: docId, max_attempts: 3 },
                        ];
                    } else {
                        newEntries = [
                            { id_kompetensi: `Kuis ${nomorKomp}`, nama_kompetensi: namaClean, tipe: 'Kuis', kkm: 70, urutan: 50, quizRef: docId, max_attempts: 3 },
                        ];
                    }
                }
            }

            if (newEntries.length > 0) {
                let updatedRoadmap = [...existingRoadmap, ...newEntries];
                
                // FORCE: Pretest always at 1, Posttest always at end
                const pretests = updatedRoadmap.filter(r => r.tipe?.toLowerCase().includes('pretest'));
                const posttests = updatedRoadmap.filter(r => r.tipe?.toLowerCase().includes('posttest'));
                const others = updatedRoadmap.filter(r => !r.tipe?.toLowerCase().includes('pretest') && !r.tipe?.toLowerCase().includes('posttest'));
                
                updatedRoadmap = [...pretests, ...others, ...posttests];
                
                // Re-renumber
                updatedRoadmap.forEach((item, idx) => {
                    item.urutan = idx + 1;
                });

                // Calculate maxKompetensi
                let maxKompetensi = 0;
                updatedRoadmap.forEach(item => {
                    const idKom = item.id_kompetensi || '';
                    if (idKom.toLowerCase().includes('kompetensi')) {
                        const match = idKom.match(/\d+/);
                        if (match) {
                            const num = parseInt(match[0]);
                            if (num > maxKompetensi) maxKompetensi = num;
                        }
                    }
                });
                
                await updateDoc(assessmentRef, { 
                    roadmap: updatedRoadmap,
                    jumlah_kompetensi: maxKompetensi
                });
            }

            Swal.fire('Berhasil!', `Kuis "${namaClean}" berhasil dibuat.${newEntries.length > 0 ? '\nRoadmap otomatis diperbarui.' : ''}`, 'success');
            setModal({ isOpen: false, step: 1, kategori: '', nama: '' });
            fetchQuizzes();
        } catch (err) {
            console.error(err);
            Swal.fire('Error', 'Gagal menyimpan: ' + err.message, 'error');
        } finally {
            setIsSaving(false);
        }
    };

    const handleDelete = (quiz) => {
        Swal.fire({ title: 'Hapus Bank Soal?', text: `"${quiz.id}" akan dihapus permanen.`, icon: 'warning', showCancelButton: true, confirmButtonColor: '#dc2626', confirmButtonText: 'Ya', cancelButtonText: 'Batal' })
            .then(async r => { 
                if (r.isConfirmed) { 
                    await assessmentCollectionService.deleteQuiz(kodeBasis, quiz.id);
                    setQuizzes(p => p.filter(q => q.id !== quiz.id)); 
                    Swal.fire('Terhapus!', 'Bank soal berhasil dihapus.', 'success'); 
                } 
            });
    };

    const handleTogglePrepostMode = async (quiz, currentMode) => {
        // Toggle ON (active/purple) = shared, Toggle OFF (gray) = separate
        const newMode = currentMode === 'shared' ? 'separate' : 'shared';
        try {
            const quizRef = doc(db, 'assessment', kodeBasis, 'quizzes', quiz.id);
            await updateDoc(quizRef, { prepost_mode: newMode });

            // Ensure roadmap has both Pretest and Posttest entries
            const assessmentRef = doc(db, 'assessment', kodeBasis);
            const assessmentSnap = await getDoc(assessmentRef);
            let roadmap = assessmentSnap.exists() ? (assessmentSnap.data().roadmap || []) : [];

            // Add Posttest at the last position (if not already there)
            const alreadyHasPosttest = roadmap.some(r =>
                (r.quizRef === quiz.id || r.id_kompetensi === quiz.id) && r.tipe?.toLowerCase().includes('posttest')
            );
            
            if (!alreadyHasPosttest) {
                const lastUrutan = roadmap.reduce((max, r) => Math.max(max, r.urutan || 0), 0);
                roadmap = [
                    ...roadmap,
                    {
                        id_kompetensi: 'Final',
                        nama_kompetensi: 'Posttest',
                        tipe: 'Posttest',
                        kkm: 70,
                        urutan: lastUrutan + 1,
                        quizRef: quiz.id,
                        max_attempts: 3
                    }
                ];
                await updateDoc(assessmentRef, { roadmap });
            }

            setQuizzes(prev => prev.map(q =>
                q.id === quiz.id ? { ...q, prepost_mode: newMode } : q
            ));
            
            Swal.fire({
                toast: true, position: 'top-end', icon: 'success', showConfirmButton: false, timer: 2500,
                title: newMode === 'shared' ? '✅ Mode: 1 Set Soal (Shared)' : '✅ Mode: Soal Terpisah (Separate)'
            });
            
            // Refresh to show duplicated entries if needed
            fetchQuizzes();
        } catch (e) {
            console.error(e);
            Swal.fire('Error', 'Gagal mengubah mode.', 'error');
        }
    };

    const handleSeedTypeUpdate = async () => {
        const { isConfirmed } = await Swal.fire({
            title: 'Global Update type_assessment?',
            html: `Akan memperbarui <b>SELURUH</b> dokumen kuis di <b>SEMUA</b> kelas:<br/><br/>
                   📌 Rename field <code>type</code> → <code>type_assessment</code><br/>
                   📌 Nilai <code>MODULE_PACK</code> → <code>Kuis</code><br/>
                   📌 Nilai <code>PREPOST_BANK</code> → <code>PREPOST</code>`,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#652f8e',
            confirmButtonText: 'Ya, Update Global',
            cancelButtonText: 'Batal'
        });
        if (!isConfirmed) return;

        try {
            Swal.fire({ title: 'Memproses Global Update...', html: 'Mengambil data kelas...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
            
            const assessmentSnap = await getDocs(collection(db, 'assessment'));
            let totalUpdated = 0;
            let classesProcessed = 0;

            for (const classDoc of assessmentSnap.docs) {
                const classId = classDoc.id;
                const quizzesSnap = await getDocs(collection(db, 'assessment', classId, 'quizzes'));
                
                for (const qDoc of quizzesSnap.docs) {
                    const data = qDoc.data();
                    const updates = {};
                    const oldTypeVal = data.type;
                    
                    if (oldTypeVal !== undefined) {
                        let newVal = oldTypeVal;
                        if (oldTypeVal === 'MODULE_PACK') newVal = 'Kuis';
                        else if (oldTypeVal === 'PREPOST_BANK') newVal = 'PREPOST';
                        updates.type_assessment = newVal;
                        updates.type = deleteField();
                    } else if (data.type_assessment === undefined) {
                        const idLower = qDoc.id.toLowerCase();
                        updates.type_assessment = idLower.includes('prepost') ? 'PREPOST' : 'Kuis';
                    }

                    if (Object.keys(updates).length > 0) {
                        await updateDoc(doc(db, 'assessment', classId, 'quizzes', qDoc.id), updates);
                        totalUpdated++;
                    }
                }
                classesProcessed++;
            }

            Swal.fire('Selesai!', `${totalUpdated} dokumen di ${classesProcessed} kelas berhasil diperbarui.`, 'success');
            fetchQuizzes();
        } catch (err) {
            console.error(err);
            Swal.fire('Error', 'Gagal update global: ' + err.message, 'error');
        }
    };

    const handleGlobalRoadmapCleanup = async () => {
        const { isConfirmed } = await Swal.fire({
            title: 'Global Roadmap Cleanup?',
            html: `Akan membersihkan roadmap di <b>SEMUA</b> kelas:<br/><br/>
                   ✅ Deduplikasi baris (berdasarkan quizRef & tipe)<br/>
                   ✅ Seed Jumlah Kompetensi otomatis<br/>
                   ✅ Perbaikan urutan (Standardize)`,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#652f8e',
            confirmButtonText: 'Ya, Bersihkan Global',
            cancelButtonText: 'Batal'
        });
        if (!isConfirmed) return;

        const logs = [];
        Swal.fire({
            title: 'Global Cleanup Berjalan...',
            html: '<pre id="global-fix-log" style="font-size:10px;max-height:280px;overflow-y:auto;text-align:left;background:#f9f9f9;padding:8px;border-radius:8px;white-space:pre-wrap;">Memulai...</pre>',
            allowOutsideClick: false,
            showConfirmButton: false,
        });

        const addLog = (msg) => {
            logs.push(msg);
            const el = document.getElementById('global-fix-log');
            if (el) { el.textContent = logs.join('\n'); el.scrollTop = el.scrollHeight; }
        };

        try {
            const assessmentSnap = await getDocs(collection(db, 'assessment'));
            let totalUpdated = 0;

            for (const classDoc of assessmentSnap.docs) {
                const classId = classDoc.id;
                const data = classDoc.data();
                const roadmap = data.roadmap || [];
                
                if (roadmap.length === 0) continue;

                const newRoadmap = [];
                const seen = new Set();
                let maxKom = 0;

                roadmap.forEach((item) => {
                    // Normalisasi field untuk deteksi duplikat super ketat
                    const qRef = (item.quizRef || '').trim().replace(/\s+/g, '_').toLowerCase();
                    const idKom = (item.id_kompetensi || '').trim().replace(/\s+/g, '_').toLowerCase();
                    const tipe = (item.tipe || '').toLowerCase();
                    const nama = (item.nama_kompetensi || '').trim().toLowerCase();
                    
                    // Buat beberapa kombinasi kunci
                    const keyRef = qRef ? `ref_${qRef}_${tipe}` : null;
                    const keyId = idKom ? `id_${idKom}_${tipe}` : null;
                    const keyNama = nama ? `nama_${nama}_${tipe}` : null;

                    // Jika salah satu kunci sudah pernah dilihat, berarti ini duplikat
                    if ((keyRef && seen.has(keyRef)) || 
                        (keyId && seen.has(keyId)) || 
                        (keyNama && seen.has(keyNama))) {
                        return; // Lewati (Deduplikasi)
                    }

                    newRoadmap.push(item);
                    
                    // Tandai semua kunci sebagai sudah dilihat
                    if (keyRef) seen.add(keyRef);
                    if (keyId) seen.add(keyId);
                    if (keyNama) seen.add(keyNama);

                    // Hitung jumlah kompetensi maksimum
                    if (idKom.includes('kompetensi')) {
                        const match = idKom.match(/\d+/);
                        if (match) {
                            const num = parseInt(match[0]);
                            if (num > maxKom) maxKom = num;
                        }
                    }
                });

                // ENFORCE ORDER: Pretest pertama, Posttest terakhir
                const pretests = newRoadmap.filter(r => r.tipe?.toLowerCase().includes('pretest'));
                const posttests = newRoadmap.filter(r => r.tipe?.toLowerCase().includes('posttest'));
                const others = newRoadmap.filter(r => !r.tipe?.toLowerCase().includes('pretest') && !r.tipe?.toLowerCase().includes('posttest'));
                
                const finalRoadmap = [...pretests, ...others, ...posttests];

                // Hitung ulang angka urutan (Renumbering)
                finalRoadmap.forEach((item, idx) => {
                    item.urutan = idx + 1;
                });

                await updateDoc(doc(db, 'assessment', classId), {
                    roadmap: finalRoadmap,
                    jumlah_kompetensi: maxKom
                });
                
                addLog(`✅ [${classId}] Cleaned: ${roadmap.length} → ${finalRoadmap.length} (Kom: ${maxKom})`);
                totalUpdated++;
            }

            Swal.fire('Selesai!', `Berhasil membersihkan roadmap di ${totalUpdated} kelas.`, 'success');
            fetchQuizzes();
        } catch (err) {
            console.error(err);
            Swal.fire('Error', 'Gagal cleanup global: ' + err.message, 'error');
        }
    };

    useEffect(() => {
        setHeaderActions(
            <div className="flex gap-2">
                {isReordering && (
                    <button onClick={handleSaveOrder} disabled={isSaving} className="flex items-center justify-center w-10 h-10 rounded-2xl border border-emerald-500 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 shadow-sm transition-colors animate-pulse" title="Simpan Urutan">
                        {isSaving ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}
                    </button>
                )}
                <button onClick={handleSeedTypeUpdate} className="flex items-center justify-center w-10 h-10 rounded-2xl border border-violet-200 bg-violet-50 hover:bg-violet-100 text-violet-700 shadow-sm transition-colors" title="Seed: Update type_assessment di semua kuis">
                    <Wand2 size={18} />
                </button>
                <button onClick={handleSeedMigration} disabled={isSeeding} className="flex items-center justify-center w-10 h-10 rounded-2xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-700 shadow-sm transition-colors" title="Migrasi (Temp)">
                    {isSeeding ? <Loader2 size={18} className="animate-spin" /> : <PlayCircle size={18} />} 
                </button>
                <button onClick={handleGlobalRoadmapCleanup} className="flex items-center justify-center w-10 h-10 rounded-2xl border border-pink-200 bg-pink-50 hover:bg-pink-100 text-pink-700 shadow-sm transition-colors" title="Global Cleanup: Bersihkan semua roadmap & Seed Kompetensi">
                    <Sparkles size={18} />
                </button>
                <button onClick={handleFixPrepost} disabled={isFixing} className="flex items-center justify-center w-10 h-10 rounded-2xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 shadow-sm transition-colors" title="Fix PREPOST">
                    {isFixing ? <Loader2 size={18} className="animate-spin" /> : <HelpCircle size={18} />}
                </button>
                <input type="file" accept=".xlsx,.xls,.csv" ref={fileInputRef} onChange={handleFileUpload} className="hidden" />
                <button onClick={() => fileInputRef.current?.click()} className="flex items-center justify-center w-10 h-10 rounded-2xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 transition-colors" title="Import Data">
                    <Upload size={18} />
                </button>
                <button onClick={() => setModal({ isOpen: true, step: 1, kategori: '', nama: '' })} className="flex items-center justify-center w-10 h-10 rounded-2xl text-white shadow-sm transition-colors bg-[#652f8e] hover:bg-[#502570]" title="Buat Kuis Baru">
                    <Plus size={20} />
                </button>
            </div>
        );
        return () => setHeaderActions(null);
    }, [isReordering, isSaving, isSeeding, isFixing, quizzes]);

    if (loading) return <div className="flex justify-center h-52 items-center"><Loader2 className="animate-spin text-[#652f8e]" size={32} /></div>;

    return (
        <div className="space-y-8">
            <div className="w-full">
            </div>

            {quizzes.length === 0 ? (
                <div className="text-center py-16">
                    <div className="w-14 h-14 bg-purple-50 flex items-center justify-center rounded-2xl mx-auto mb-4 text-[#652f8e]"><HelpCircle size={28} /></div>
                    <h3 className="font-bold text-[#2e1a47] mb-1">Belum ada Bank Soal</h3><p className="text-sm text-gray-500">Buat kuis baru atau import dari Excel.</p>
                </div>
            ) : (
                <div className="space-y-3">
                    {quizzes.map((quiz, idx) => {
                        const totalSoal = (quiz.soal_list?.length || 0) + (quiz.knowledge?.length || 0) + (quiz.skill?.length || 0);
                        const isPrepost = (quiz.id?.toLowerCase().includes('prepost') || quiz.type_assessment === 'PREPOST');
                        const isBootcamp = programType === 'BOOTCAMP';
                        const hasKnowledgeAndSkill = isBootcamp && (quiz.knowledge !== undefined || quiz.skill !== undefined);
                        
                        return (
                            <div 
                                key={quiz.id} 
                                draggable
                                onDragStart={() => handleDragStart(idx)}
                                onDragOver={(e) => handleDragOver(e, idx)}
                                onDrop={handleDrop}
                                className={`bg-white rounded-2xl p-4 shadow-[0px_12px_32px_rgba(0,0,0,0.04)] border border-gray-100 flex items-center gap-6 group transition-all duration-300 ${draggedIdx === idx ? 'opacity-50 scale-[0.98] border-[#652f8e]' : 'hover:border-purple-200 hover:shadow-[0px_16px_48px_rgba(0,0,0,0.08)]'}`}
                            >
                                {/* Left: Drag & Order */}
                                <div className="flex items-center gap-4 shrink-0">
                                    <div className="cursor-move text-gray-300 hover:text-gray-500 transition-colors flex items-center shrink-0">
                                        <GripVertical size={20} />
                                    </div>
                                    <div className="w-10 h-10 rounded-2xl bg-gray-50 text-[#652f8e] flex flex-col items-center justify-center shrink-0 border border-gray-100">
                                        <span className="text-[14px] font-black leading-none">{idx + 1}</span>
                                    </div>
                                </div>

                                {/* Center: Title & ID */}
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                                        <TipeBadge typeAssessment={quiz.type_assessment} displayType={quiz.displayType} />
                                        {!isPrepost && hasKnowledgeAndSkill && (
                                            <>
                                                <SubTypeBadge label="Knowledge" />
                                                <SubTypeBadge label="Skill" />
                                            </>
                                        )}
                                        <p className="text-[10px] text-gray-400 font-mono uppercase truncate">ID: {quiz.id}</p>
                                    </div>
                                    <h4 className="text-[1rem] font-bold text-gray-900 group-hover:text-[#652f8e] transition-colors truncate">
                                        {quiz.displayTitle}
                                    </h4>
                                </div>

                                {/* Middle: Prepost Mode or Stats */}
                                <div className="flex items-center gap-10 shrink-0 pr-4">
                                    {isPrepost ? (
                                        <div className="flex items-center gap-3 bg-indigo-50/50 px-3 py-2 rounded-2xl border border-indigo-100/50">
                                            <div>
                                                <p className="text-[10px] font-bold text-indigo-400 uppercase tracking-wider leading-none mb-1">Mode</p>
                                                <p className="text-xs font-bold text-indigo-700 leading-none">
                                                    {quiz.prepost_mode === 'shared' ? 'Shared Set' : 'Separate'}
                                                </p>
                                            </div>
                                            <button
                                                onClick={() => handleTogglePrepostMode(quiz, quiz.prepost_mode)}
                                                className={`relative w-9 h-5 rounded-full transition-colors shrink-0 ${
                                                    quiz.prepost_mode === 'shared' ? 'bg-[#652f8e]' : 'bg-gray-300'
                                                }`}
                                            >
                                                <span className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${
                                                    quiz.prepost_mode === 'shared' ? 'translate-x-4' : 'translate-x-0'
                                                }`} />
                                            </button>
                                        </div>
                                    ) : (
                                        <div className="w-20"></div>
                                    )}

                                    <div className="text-center">
                                        <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider mb-1">Soal</p>
                                        <p className="text-sm font-black text-gray-800">{totalSoal}</p>
                                    </div>
                                    
                                    <div className="text-center hidden sm:block">
                                        <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider mb-1">Status</p>
                                        <div className="flex items-center gap-1.5 justify-center">
                                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                                            <span className="text-xs font-bold text-emerald-600">Aktif</span>
                                        </div>
                                    </div>
                                </div>

                                {/* Right: Actions */}
                                <div className="flex items-center gap-2 shrink-0 ml-auto border-l border-gray-100 pl-6">
                                    <div className="flex gap-1 mr-2">
                                        <button onClick={() => navigate(`/questions/${quiz.id}`)} className="p-2 text-gray-400 hover:text-amber-500 hover:bg-amber-50 rounded-lg transition-colors" title="Edit Detail">
                                            <Edit3 size={18} />
                                        </button>
                                        <button onClick={() => handleDelete(quiz)} className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors" title="Hapus">
                                            <Trash2 size={18} />
                                        </button>
                                    </div>
                                    <button onClick={() => navigate(`/questions/${quiz.id}`)} className="flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-bold text-white bg-[#652f8e] hover:bg-[#502570] shadow-sm transition-all hover:shadow-purple-200">
                                        Kelola Soal
                                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6"/></svg>
                                    </button>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {modal.isOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
                    <div className="bg-white rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden">
                        <div className="flex justify-between items-center px-6 py-5 border-b border-gray-100">
                            <div>
                                <h3 className="font-bold text-xl text-[#2e1a47]">Buat Kuis Baru</h3>
                                <p className="text-xs text-gray-400 mt-0.5">
                                    {modal.step === 1 ? 'Pilih jenis kuis yang ingin dibuat' : 'Isi detail kuis'}
                                </p>
                            </div>
                            <button onClick={() => setModal({ isOpen: false, step: 1, kategori: '', nama: '' })} className="text-gray-400 hover:text-red-500 hover:bg-red-50 p-1.5 rounded-lg transition-colors"><X size={20} /></button>
                        </div>

                        {/* STEP 1: Pilih Kategori */}
                        {modal.step === 1 && (
                            <div className="p-6 space-y-3">
                                <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-4">Mau buat apa?</p>

                                {/* PREPOST */}
                                <button
                                    onClick={() => setModal(p => ({ ...p, step: 2, kategori: 'PREPOST', nama: 'Pre & Post Test' }))}
                                    className="w-full text-left p-4 rounded-2xl border-2 border-gray-100 hover:border-[#652f8e] hover:bg-[#faf5ff] transition-all group"
                                >
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-2xl bg-indigo-100 text-indigo-700 flex items-center justify-center text-lg font-bold shrink-0">📋</div>
                                        <div>
                                            <p className="font-bold text-gray-800 group-hover:text-[#652f8e]">PREPOST</p>
                                            <p className="text-xs text-gray-400 mt-0.5">Pre-Test &amp; Post-Test dalam 1 dokumen</p>
                                        </div>
                                    </div>
                                </button>

                                {/* KUIS */}
                                <button
                                    onClick={() => setModal(p => ({ ...p, step: 2, kategori: 'KUIS', nama: '' }))}
                                    className="w-full text-left p-4 rounded-2xl border-2 border-gray-100 hover:border-[#652f8e] hover:bg-[#faf5ff] transition-all group"
                                >
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-2xl bg-purple-100 text-purple-700 flex items-center justify-center text-lg font-bold shrink-0">ðŸ“</div>
                                        <div>
                                            <p className="font-bold text-gray-800 group-hover:text-[#652f8e]">KUIS / KOMPETENSI</p>
                                            <p className="text-xs text-gray-400 mt-0.5">
                                                {programType === 'BOOTCAMP' ? 'Kompetensi dengan Knowledge + Skill' : 'Kuis materi (WPB)'}
                                            </p>
                                        </div>
                                    </div>
                                </button>
                            </div>
                        )}

                        {/* STEP 2: Isi Nama */}
                        {modal.step === 2 && (
                            <form onSubmit={handleSaveQuiz} className="p-6 space-y-5">
                                {/* Preview kategori */}
                                <div className={`px-3 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 ${
                                    modal.kategori === 'PREPOST' ? 'bg-indigo-100 text-indigo-700' : 'bg-purple-100 text-purple-700'
                                }`}>
                                    {modal.kategori === 'PREPOST' ? 'ðŸ“‹ PREPOST' : 'ðŸ“ KUIS / KOMPETENSI'}
                                    {programType === 'BOOTCAMP' && modal.kategori === 'KUIS' && (
                                        <span className="ml-1 text-purple-500">(Knowledge + Skill)</span>
                                    )}
                                </div>

                                {/* Nama Input */}
                                <div>
                                    <label className="block text-xs font-bold text-gray-500 uppercase mb-2 tracking-wider">
                                        {modal.kategori === 'PREPOST' ? 'Nama (opsional)' : programType === 'BOOTCAMP' ? 'Nama Kompetensi' : 'Nama Kuis'}
                                    </label>
                                    <input
                                        type="text"
                                        required={modal.kategori === 'KUIS'}
                                        placeholder={modal.kategori === 'PREPOST' ? 'Pre & Post Test' : programType === 'BOOTCAMP' ? 'Kompetensi 1: Dasar Food Safety' : 'Kuis Materi 1'}
                                        value={modal.nama}
                                        onChange={e => setModal(p => ({ ...p, nama: e.target.value }))}
                                        className="w-full px-4 py-3 border border-gray-200 rounded-2xl text-sm font-semibold outline-none focus:border-[#652f8e] focus:ring-1 focus:ring-[#652f8e]"
                                        autoFocus
                                    />
                                </div>

                                {/* Preview ID yang akan dibuat */}
                                <div className="bg-gray-50 rounded-2xl p-3 border border-gray-100">
                                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">ID Dokumen (otomatis)</p>
                                    <p className="text-xs font-mono text-gray-700 break-all">
                                        {modal.kategori === 'PREPOST'
                                            ? `${kodeBasis}_PREPOST`
                                            : `${kodeBasis}_MODUL_${(modal.nama || '...').replace(/\s+/g, '_')}`
                                        }
                                    </p>
                                </div>

                                {/* Info sub-tipe */}
                                {modal.kategori === 'PREPOST' && (
                                    <p className="text-[11px] text-indigo-600 bg-indigo-50 px-3 py-2 rounded-lg">
                                        ✅ Akan otomatis menambah 2 entry roadmap: <b>Pretest</b> + <b>Posttest</b>
                                    </p>
                                )}
                                {modal.kategori === 'KUIS' && programType === 'BOOTCAMP' && (
                                    <p className="text-[11px] text-purple-600 bg-purple-50 px-3 py-2 rounded-lg">
                                        ✅ Akan membuat 1 dokumen dengan field <b>knowledge</b> + <b>skill</b><br/>
                                        📌 Tambah soal via tombol <b>Kelola Soal</b>
                                    </p>
                                )}
                                {modal.kategori === 'KUIS' && programType !== 'BOOTCAMP' && (
                                    <p className="text-[11px] text-purple-600 bg-purple-50 px-3 py-2 rounded-lg">
                                        ✅ Akan membuat 1 dokumen kuis + 1 entry roadmap
                                    </p>
                                )}

                                <div className="flex justify-between gap-3 pt-2">
                                    <button type="button" onClick={() => setModal(p => ({ ...p, step: 1 }))} className="px-4 py-2.5 text-sm font-semibold text-gray-600 bg-gray-50 hover:bg-gray-200 rounded-2xl transition-colors">â† Kembali</button>
                                    <button type="submit" disabled={isSaving} className="flex items-center gap-2 px-6 py-2.5 text-sm font-bold text-white rounded-2xl bg-[#652f8e] hover:bg-[#502570] transition-colors shadow-sm">
                                        {isSaving && <Loader2 size={15} className="animate-spin" />} Buat Kuis
                                    </button>
                                </div>
                            </form>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}

