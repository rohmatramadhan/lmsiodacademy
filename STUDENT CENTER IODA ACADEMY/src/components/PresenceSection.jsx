import React, { useState, useEffect } from 'react';
import { collection, query, where, getDocs, doc, updateDoc, arrayUnion, setDoc, getDoc, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Clock, CalendarCheck, CheckCircle2, XCircle, AlertCircle, Loader2 } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { motion, AnimatePresence } from 'framer-motion';

export default function PresenceSection() {
    const { user } = useAuth();
    
    const [schedules, setSchedules] = useState([]);
    const [presenceDocs, setPresenceDocs] = useState([]);
    const [loading, setLoading] = useState(true);
    const [submittingSesi, setSubmittingSesi] = useState(null);
    const [error, setError] = useState(null);
    const [successSesi, setSuccessSesi] = useState(null);

    // Live Timer for UI Countdown (Update every second)
    const [currentTime, setCurrentTime] = useState(new Date());

    useEffect(() => {
        const timer = setInterval(() => setCurrentTime(new Date()), 1000);
        return () => clearInterval(timer);
    }, []);

    const isVL = (user?.Program || '').toUpperCase().includes('VIDEO') || user?._collection === 'users_vl';

    useEffect(() => {
        if (!user || isVL) return; // VL doesn't have live sessions/attendance
        let unsub = () => {};
        const loadWrapper = async () => {
             unsub = await fetchData();
        };
        loadWrapper();
        
        return () => {
            if (unsub) unsub();
        };
    }, [user]);

    const fetchData = async () => {
        setLoading(true);
        setError(null);
        let unsub = () => {};
        try {
            const programStr = (user?.Program || '').toLowerCase();
            const colNameJadwal = programStr.includes('wpb') ? 'Jadwal_WPB' : 'Jadwal_Bootcamp';
            const colNamePresensi = programStr.includes('wpb') ? 'presensi_wpb' : 'presensi_bootcamp';

            const classCodeParam = user.classCode || user.Kode_Kelas || "";

            // 1. Fetch Schedule for this class
            const qJadwal = query(collection(db, colNameJadwal), where("Kode_Kelas", "==", classCodeParam));
            const snapJadwal = await getDocs(qJadwal);
            
            let sessionsData = [];
            if (!snapJadwal.empty) {
                // Assuming only 1 matching document for a Kode_Kelas
                const scheduleDoc = snapJadwal.docs[0].data();
                sessionsData = scheduleDoc.sessions || [];
            }
            
            setSchedules(sessionsData.sort((a, b) => Number(a.sesi_ke) - Number(b.sesi_ke)));

            // 2. Fetch & Listen to opened Presence document for this class (1 Doc per Class)
            const docId = `${user.Kode_Basis}_${classCodeParam}`;
            const presensiRef = doc(db, colNamePresensi, docId);
            
            unsub = onSnapshot(presensiRef, (snapPresensi) => {
                let presences = [];
                if (snapPresensi.exists()) {
                    const data = snapPresensi.data();
                    if (data.sessions) {
                        presences = Object.values(data.sessions);
                    }
                }
                setPresenceDocs(presences);
            }, (error) => {
                console.error("Presensi Snapshot error:", error);
            });
            
        } catch (err) {
            console.error(err);
            setError("Gagal memuat jadwal kelas.");
        } finally {
            setLoading(false);
        }
        return unsub;
    };

    const handleHadir = async (sesi) => {
        setSubmittingSesi(sesi.sesi_ke);
        setError(null);
        try {
            const programStr = (user?.Program || '').toLowerCase();
            const colNamePresensi = programStr.includes('wpb') ? 'presensi_wpb' : 'presensi_bootcamp';
            
            const classCodeParam = user.classCode || user.Kode_Kelas;
            const docId = `${user.Kode_Basis}_${classCodeParam}`;
            const presensiRef = doc(db, colNamePresensi, docId);

            const attendanceEntry = {
                Kode_Redeem: user.Kode_Redeem,
                email: user.email || user.Kode_Redeem,
                nama: user.name || user.Nama_Peserta || "",
                waktu_absen: new Date().toISOString(),
                status: "Hadir",
                catatan: ""
            };

            // Gunakan nested object path update yang dibaca benar oleh merge Firestore
            await setDoc(presensiRef, {
                Kode_Basis: user.Kode_Basis || "",
                Kode_Kelas: classCodeParam || "",
                Program: user.Program || "",
                sessions: {
                    [sesi.sesi_ke]: {
                        sesi_ke: sesi.sesi_ke,
                        label: sesi.label,
                        tanggal: sesi.tanggal,
                        attendees: arrayUnion(attendanceEntry)
                    }
                }
            }, { merge: true });

            // Refresh schedules as fallback, tapi presensi sudah dihandle real-time onSnapshot
            setSuccessSesi(sesi.sesi_ke);
            setTimeout(() => setSuccessSesi(null), 1500);
        } catch (err) {
            console.error(err);
            setError("Gagal absen: " + err.message);
        } finally {
            setSubmittingSesi(null);
        }
    };

    if (isVL) return null; // Hide for Video Learning

    if (loading) {
        return (
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 flex justify-center items-center h-32">
                <Loader2 className="animate-spin text-[#652f8e]" size={24}/>
            </div>
        );
    }

    // Fungsi canggih untuk mengubah WIB ke Local Timezone Device User (WITA/WIT dll)
    const getLocalTimeRange = (tanggalStr, jamMulai, jamSelesai) => {
        try {
            // Karena jadwal Firestore formatnya WIB, kita hardcode ISO offset +07:00
            const startIso = `${tanggalStr}T${jamMulai}:00+07:00`;
            const endIso = `${tanggalStr}T${jamSelesai}:00+07:00`;
            
            const startDate = new Date(startIso);
            const endDate = new Date(endIso);
            
            const formatter = new Intl.DateTimeFormat('id-ID', {
                hour: '2-digit', minute: '2-digit', timeZoneName: 'short'
            });

            // Convert format 19.00 menjadi 19:00
            const startLocal = formatter.format(startDate).replace(/\./g, ':');
            const endLocalParts = formatter.format(endDate).replace(/\./g, ':').split(' ');
            
            return `${startLocal.split(' ')[0]} - ${endLocalParts[0]} ${endLocalParts[1] || ''}`.trim();
        } catch(e) {
            return `${jamMulai} - ${jamSelesai} WIB`;
        }
    };

    return (
        <>
        <AnimatePresence>
        {successSesi !== null && (
            <motion.div
                key="toast-overlay"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm pointer-events-none"
            >
                <motion.div
                    initial={{ opacity: 0, scale: 0.85, y: 20 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.85, y: 20 }}
                    transition={{ type: 'spring', stiffness: 300, damping: 22 }}
                    className="pointer-events-auto bg-white shadow-2xl rounded-2xl px-8 py-6 flex flex-col items-center gap-3 border border-green-100"
                >
                    <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center">
                        <CheckCircle2 className="text-green-500" size={36}/>
                    </div>
                    <h3 className="text-xl font-bold text-[#2e1a47]">Presensi Berhasil</h3>
                    <p className="text-sm text-gray-500">Kehadiran Sesi {successSesi} telah dicatat.</p>
                </motion.div>
            </motion.div>
        )}
        </AnimatePresence>
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
            <div className="bg-[#fcf8ff] px-6 py-4 border-b border-gray-100 flex items-center gap-3">
                <CalendarCheck className="text-[#652f8e]" size={24}/>
                <div>
                    <h2 className="text-lg font-bold text-[#2e1a47]">Presensi</h2>
                </div>
            </div>

            {error && (
                <div className="mx-6 mt-4 p-3 bg-red-50 text-red-700 text-sm rounded-lg flex items-center gap-2">
                    <AlertCircle size={16}/> {error}
                </div>
            )}

            <div className="p-6">
                {schedules.length === 0 ? (
                    <div className="text-center py-6 text-gray-400 text-sm border-2 border-dashed border-gray-100 rounded-xl">
                        Jadwal kelas belum tersedia.
                    </div>
                ) : (
                    <div className="space-y-3">
                        {schedules.map((sesi, idx) => {
                            // Find matching presence document (to see if it's opened by admin)
                            const pDoc = presenceDocs.find(p => String(p.sesi_ke) === String(sesi.sesi_ke));
                            
                            // Check if current user is already in attendees array
                            const hasAttended = pDoc?.attendees?.some(a => a.Kode_Redeem === user.Kode_Redeem);

                            // Memvalidasi zona waktu WIB
                            const now = currentTime;
                            const wibOpts = { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false };
                            const parts = new Intl.DateTimeFormat('en-GB', wibOpts).formatToParts(now);
                            const wib = {};
                            parts.forEach(p => wib[p.type] = p.value);
                            
                            // Ekstraksi array output Intl [DD, MM, YYYY] -> Format YYYY-MM-DD
                            const currentYMD = `${wib.year}-${wib.month}-${wib.day}`;
                            const currentHM = `${wib.hour}:${wib.minute}`;

                            // Check Hari
                            const isToday = sesi.tanggal === currentYMD;
                            
                            // Check Jam
                            const start = sesi.jam_mulai || "00:00";
                            const end = sesi.jam_selesai || "23:59";
                            const isTimeValid = currentHM >= start && currentHM <= end;

                            // Logika Override Admin (Prioritas Tertinggi)
                            let override = pDoc?.manual_override;
                            
                            // Validasi Expiry Buka Paksa 1 Jam (Selaras dengan Admin)
                            if (override === 'OPEN' && pDoc?.expires_at) {
                                const expiryTime = new Date(pDoc.expires_at).getTime();
                                if (now.getTime() > expiryTime) {
                                    override = null;
                                }
                            }
                            const autoOpen = isToday && isTimeValid;
                            const isOpened = override === 'OPEN' ? true : override === 'CLOSE' ? false : autoOpen;

                            // Countdown Text Builder
                            let countdownText = "";
                            if (isOpened) {
                                if (override === 'OPEN' && pDoc?.expires_at) {
                                    const diff = new Date(pDoc.expires_at).getTime() - now.getTime();
                                    const minutes = Math.floor(diff / 60000);
                                    const seconds = Math.floor((diff % 60000) / 1000);
                                    if (minutes >= 0 && seconds >= 0) {
                                        countdownText = `Ditutup dalam ${minutes}:${seconds < 10 ? '0':''}${seconds}`;
                                    }
                                } else if (autoOpen) {
                                    // Hitung sisa waktu mundur secara absolut dari Real WIB time
                                    const endIso = `${sesi.tanggal}T${sesi.jam_selesai}:00+07:00`;
                                    const endGlobalDate = new Date(endIso);
                                    const diff = endGlobalDate.getTime() - now.getTime();
                                    
                                    if (diff > 0) {
                                        const h = Math.floor(diff / (1000 * 60 * 60));
                                        const m = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
                                        const s = Math.floor((diff % (1000 * 60)) / 1000);
                                        countdownText = `Tersisa ${h > 0 ? h + ':' : ''}${m < 10 && h > 0 ? '0'+m : m}:${s < 10 ? '0'+s : s}`;
                                    }
                                }
                            }

                            return (
                                <div key={idx} className="flex flex-col sm:flex-row sm:items-center justify-between p-4 bg-gray-50 border border-gray-200 rounded-xl hover:border-purple-200 transition-colors gap-4">
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 mb-1">
                                            <span className="text-xs font-bold text-[#652f8e] bg-purple-100 px-2 py-0.5 rounded">
                                                Pertemuan {sesi.sesi_ke}
                                            </span>
                                            {sesi.label && sesi.label.toLowerCase() !== `sesi ${sesi.sesi_ke}` && sesi.label.toLowerCase() !== `pertemuan ${sesi.sesi_ke}` && (
                                                <span className="font-bold text-gray-800 text-sm truncate">
                                                    {sesi.label.replace(/Sesi/i, 'Pertemuan')}
                                                </span>
                                            )}
                                        </div>
                                        <div className="text-xs text-gray-500 flex items-center gap-1.5 mt-1.5">
                                            <Clock size={12}/> 
                                            {new Date(sesi.tanggal).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} • {getLocalTimeRange(sesi.tanggal, start, end)}
                                        </div>
                                    </div>

                                    <div className="sm:text-right shrink-0">
                                        {hasAttended ? (
                                            <div className="inline-flex items-center gap-1.5 text-sm font-bold text-green-700 bg-green-100 px-3 py-1.5 rounded-lg border border-green-200">
                                                <CheckCircle2 size={16}/> Hadir
                                            </div>
                                        ) : isOpened ? (
                                            <div className="flex flex-col items-center sm:items-end gap-1.5 w-full sm:w-auto">
                                                <button 
                                                    onClick={() => handleHadir(sesi)}
                                                    disabled={submittingSesi === sesi.sesi_ke}
                                                    className="inline-flex items-center justify-center gap-2 text-sm font-bold w-full sm:w-auto text-white bg-gradient-to-r from-[#652f8e] to-[#8b45b8] hover:from-[#502570] hover:to-[#7a3ca5] px-5 py-2 rounded-lg shadow-sm transition-all disabled:opacity-50"
                                                >
                                                    {submittingSesi === sesi.sesi_ke ? (
                                                        <Loader2 size={16} className="animate-spin"/> 
                                                    ) : (
                                                        <CalendarCheck size={16}/>
                                                    )}
                                                    Hadir Sekarang
                                                </button>
                                                {countdownText && (
                                                    <span className="text-[10px] font-medium text-orange-600 bg-orange-50 px-2.5 py-1 rounded-md border border-orange-100/50 flex items-center gap-1 shadow-sm">
                                                        <Clock size={10} className="animate-pulse"/> {countdownText}
                                                    </span>
                                                )}
                                            </div>
                                        ) : (
                                            <div className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 bg-gray-200 px-3 py-1.5 rounded-lg border border-gray-300 opacity-80">
                                                <XCircle size={16}/> Belum Buka
                                            </div>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
        </>
    );
}
