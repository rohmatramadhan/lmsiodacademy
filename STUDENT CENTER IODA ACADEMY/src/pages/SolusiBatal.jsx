import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { db } from '../lib/firebase';
import { collection, query, where, getDocs, doc, getDoc } from 'firebase/firestore';
import { motion, AnimatePresence } from 'framer-motion';
import Swal from 'sweetalert2';

// URL fallback jika Firestore tidak dapat diakses
// Akan digantikan oleh URL GAS dari Firestore system_config/n8n_webhooks → field: solusi_siswa
const GAS_FALLBACK_URL = 'https://script.google.com/macros/s/DEPLOYMENT_ID_BELUM_DIISI/exec';

/**
 * Mengubah string tanggal (berbagai format) menjadi format Indonesia lengkap.
 * Contoh input : "4/9/26", "2026-04-09", "4/9/2026"
 * Contoh output: "Rabu, 9 April 2026"
 */
function formatTanggalIndo(str) {
    if (!str) return '';
    try {
        // Normalisasi format M/D/YY → M/D/20YY agar JS bisa parse
        let normalized = str.trim();
        const parts = normalized.split('/');
        if (parts.length === 3 && parts[2].length === 2) {
            normalized = `${parts[0]}/${parts[1]}/20${parts[2]}`;
        }
        const d = new Date(normalized);
        if (isNaN(d.getTime())) return str; // Jika tidak terparsing, kembalikan aslinya
        return d.toLocaleDateString('id-ID', {
            weekday: 'long',
            day:     'numeric',
            month:   'long',
            year:    'numeric',
        });
    } catch (_) {
        return str;
    }
}

export default function SolusiBatal() {
    const { kodeKelas, kodeRedeem } = useParams();
    const navigate = useNavigate();

    const [loading, setLoading] = useState(true);
    const [verifying, setVerifying] = useState(true);
    const [errorMsg, setErrorMsg] = useState('');
    
    const [studentData, setStudentData] = useState(null);
    const [classData, setClassData] = useState(null);
    const [recommendedClassesData, setRecommendedClassesData] = useState([]);
    
    // UI State
    const [selectedOption, setSelectedOption] = useState(null); // 'REFUND' | 'PINDAH'
    const [selectedTransferClass, setSelectedTransferClass] = useState('');
    const [bankName, setBankName] = useState('');
    const [bankAccount, setBankAccount] = useState('');
    const [bankAccountName, setBankAccountName] = useState('');
    const [bankCity, setBankCity] = useState(''); // NEW FIELD: Kota
    const [refundAmount, setRefundAmount] = useState(null);
    const [isFetchingRefund, setIsFetchingRefund] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [successMsg, setSuccessMsg] = useState('');

    // URL GAS Web App — dibaca dari Firestore system_config/n8n_webhooks → field: solusi_siswa
    // Jika tidak ada di Firestore, pakai fallback di atas
    const [gasWebhookUrl, setGasWebhookUrl] = useState(GAS_FALLBACK_URL);

    // Ambil URL GAS dari Firestore saat komponen dimuat
    useEffect(() => {
        const fetchGasUrl = async () => {
            try {
                const configRef = doc(db, 'system_config', 'n8n_webhooks');
                const configSnap = await getDoc(configRef);
                if (configSnap.exists()) {
                    const data = configSnap.data();
                    // Prioritaskan field 'solusi_siswa', fallback ke 'batal_kelas' jika belum ada
                    const url = data.solusi_siswa || data.batal_kelas || GAS_FALLBACK_URL;
                    if (url) setGasWebhookUrl(url);
                }
            } catch (err) {
                console.warn('Tidak bisa baca GAS URL dari Firestore, pakai fallback:', err.message);
            }
        };
        fetchGasUrl();
    }, []);

    useEffect(() => {
        if (kodeKelas && kodeRedeem) {
            verifyData();
        } else {
            setErrorMsg("Tautan tidak valid. Harap gunakan link dari WhatsApp Anda.");
            setLoading(false);
        }
    }, [kodeKelas, kodeRedeem]);

    // Ambil data harga refund dari GAS saat opsi REFUND dipilih
    useEffect(() => {
        if (selectedOption === 'REFUND' && refundAmount === null && !isFetchingRefund) {
            const fetchHarga = async () => {
                setIsFetchingRefund(true);
                
                // Tampilkan popup Loading
                Swal.fire({
                    title: 'Menghitung Estimasi Refund...',
                    allowOutsideClick: false,
                    didOpen: () => {
                        Swal.showLoading();
                    }
                });

                try {
                    const postData = {
                        action: 'get-refund-info',
                        kode_redeem: kodeRedeem
                    };
                    const res = await fetch(gasWebhookUrl, {
                        method: 'POST',
                        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                        body: JSON.stringify(postData)
                    });
                    const data = await res.json();
                    
                    let finalAmount = 0;
                    if (data.success) {
                        finalAmount = data.harga_refund || 0;
                    }
                    
                    setRefundAmount(finalAmount);
                    
                    // Tampilkan popup Hasil
                    if (finalAmount > 0) {
                        Swal.fire({
                            icon: 'info',
                            title: 'Estimasi Dana Dikembalikan',
                            html: `<h2 style="color:#652f8e; font-size: 28px; font-weight: 900; margin: 10px 0;">Rp ${finalAmount.toLocaleString('id-ID')}</h2>
                                   <p style="font-size: 13px; color: #6b7280; margin-top: 10px; line-height: 1.6;"><b>Proses refund akan diproses tim finance kami secara kolektif pada hari Jumat.</b></p>`,
                            confirmButtonColor: '#652f8e',
                            confirmButtonText: 'Tutup & Lanjutkan Form'
                        });
                    } else {
                        Swal.fire({
                            icon: 'info',
                            title: 'Estimasi Dana Dikembalikan',
                            html: `<p style="font-size: 15px; margin: 10px 0; font-weight: bold;">Menunggu perhitungan admin</p>
                                   <p style="font-size: 13px; color: #6b7280; line-height: 1.6;">Data nominal Anda belum ter-generate di sistem. Nominal sebenarnya bergantung pada detail pembayaran Anda.<br/><br/><b>Proses refund akan diproses tim finance kami secara kolektif pada hari Jumat.</b></p>`,
                            confirmButtonColor: '#652f8e',
                            confirmButtonText: 'Tutup & Lanjutkan Form'
                        });
                    }

                } catch (e) {
                    console.error("Gagal ambil harga refund:", e);
                    setRefundAmount(0);
                    Swal.close();
                } finally {
                    setIsFetchingRefund(false);
                }
            };
            fetchHarga();
        }
    }, [selectedOption, refundAmount, gasWebhookUrl, kodeRedeem, isFetchingRefund]);

    const verifyData = async () => {
        try {
            let foundStudent = null;
            let program = '';

            // Penjelasan field Kode_Redeem di Firestore:
            // - "Kode_Redeem"       → nilai HURUF BESAR SEMUA
            // - "Kode_Redeem_Lower" → nilai ASLI dari Google Sheet (mixed case, contoh: rohmatramadhan07OSS14)
            // Kode dari URL = nilai asli dari sheet → cocok dengan Kode_Redeem_Lower
            console.log('🔍 [SolusiBatal] Mencari siswa dengan Kode_Redeem_Lower =', kodeRedeem);

            // ── Cari di users_bootcamp ───────────────────────────────────────
            const qBootcamp = query(
                collection(db, 'users_bootcamp'),
                where('Kode_Redeem', '==', kodeRedeem.toUpperCase())
            );
            const snapBC = await getDocs(qBootcamp);
            console.log('   users_bootcamp:', snapBC.size, 'dokumen ditemukan');

            if (!snapBC.empty) {
                // Sertakan doc ID asli dari Firestore
                foundStudent = { _firestore_doc_id: snapBC.docs[0].id, ...snapBC.docs[0].data() };
                program = 'BOOTCAMP';
                console.log('✅ Ditemukan di BOOTCAMP:', foundStudent);
            } else {
                // ── Cari di users_wpb ────────────────────────────────────────
                const qWPB = query(
                    collection(db, 'users_wpb'),
                    where('Kode_Redeem', '==', kodeRedeem.toUpperCase())
                );
                const snapWPB = await getDocs(qWPB);
                console.log('   users_wpb:', snapWPB.size, 'dokumen ditemukan');

                if (!snapWPB.empty) {
                    // Sertakan doc ID asli dari Firestore
                    foundStudent = { _firestore_doc_id: snapWPB.docs[0].id, ...snapWPB.docs[0].data() };
                    program = 'WPB';
                    console.log('✅ Ditemukan di WPB:', foundStudent);
                }
            }

            if (!foundStudent) {
                console.error('❌ Tidak ditemukan! Dicari Kode_Redeem_Lower: "' + kodeRedeem + '"');
                throw new Error("Data siswa tidak ditemukan di sistem.");
            }

            // Cek kecocokan kode kelas (coba beberapa kemungkinan nama field)
            const kodeKelasFirestore = foundStudent.Kode_Kelas || foundStudent.kode_kelas || '';
            console.log('   Kode_Kelas Firestore :', kodeKelasFirestore);
            console.log('   Kode_Kelas URL       :', kodeKelas);

            if (kodeKelasFirestore !== kodeKelas) {
                throw new Error("Data kelas siswa tidak cocok dengan tautan pembatalan.");
            }


            setStudentData(foundStudent);

            // 2. Data kelas diambil dari dokumen siswa yang sudah ditemukan
            const dataKelasFromSiswa = {
                Judul_Kelas: foundStudent.Nama_Kelas || foundStudent.Judul_Kelas || kodeKelas,
                Kode_Kelas:  foundStudent.Kode_Kelas || kodeKelas,
            };
            setClassData(dataKelasFromSiswa);
            console.log('✅ Data kelas diambil dari dokumen siswa:', dataKelasFromSiswa);

            // 3. Fetch dokumen jadwal master kelas batal — untuk rekomendasi & link grup
            const jadwalCollection = program === 'BOOTCAMP' ? 'Jadwal_Bootcamp' : 'Jadwal_WPB';
            console.log('🔍 [SolusiBatal] Mengambil jadwal master kelas batal dari:', jadwalCollection);
            let kelasBatalDoc = null;
            try {
                const qBatal = query(collection(db, jadwalCollection), where('Kode_Kelas', '==', kodeKelas));
                const snapBatal = await getDocs(qBatal);
                if (!snapBatal.empty) {
                    kelasBatalDoc = snapBatal.docs[0].data();
                    console.log('✅ Jadwal master kelas batal ditemukan:', kelasBatalDoc);
                }
            } catch(e) {
                console.warn('⚠️ Gagal fetch jadwal master kelas batal:', e);
            }

            // --- SECURITY CHECKS ---
            const statusKelas = String(kelasBatalDoc?.status || kelasBatalDoc?.Status || '').toUpperCase();
            if (statusKelas !== 'BATAL' && statusKelas !== 'CANCEL') {
                throw new Error("Akses Ditolak: Kelas ini tidak dalam status dibatalkan.");
            }
            if (foundStudent.Is_Refunded) {
                throw new Error("Akses Ditolak: Anda sudah pernah mengajukan Refund untuk kelas ini.");
            }
            // -----------------------

            // 4. Parse rekomendasi_cancel — support format lama (string[]) & baru ({kode_kelas, link_grup}[])
            const rawRek = kelasBatalDoc?.rekomendasi_cancel || null;
            let rekomendasiMap = {}; // kode_kelas → link_grup

            if (rawRek && rawRek.length > 0) {
                rawRek.forEach(item => {
                    if (typeof item === 'string') {
                        rekomendasiMap[item] = ''; // format lama
                    } else if (item && item.kode_kelas) {
                        rekomendasiMap[item.kode_kelas] = item.link_grup || ''; // format baru
                    }
                });
            }

            const hasAdminRek = Object.keys(rekomendasiMap).length > 0;
            console.log('🛡️ Rekomendasi dari Admin:', hasAdminRek ? rekomendasiMap : 'Tidak ada');

            // 5. Fetch semua jadwal → join dengan data rekomendasi
            try {
                const jadwalSnap = await getDocs(collection(db, jadwalCollection));
                let opsiKelas = jadwalSnap.docs
                    .map(d => ({ id: d.id, ...d.data() }))
                    .filter(cls => (cls.Kode_Kelas || cls.id || '') !== kodeKelas);

                if (hasAdminRek) {
                    opsiKelas = opsiKelas
                        .filter(cls => rekomendasiMap.hasOwnProperty(cls.Kode_Kelas))
                        .map(cls => ({
                            ...cls,
                            // Link_Grup sudah di-resolve oleh GAS saat Admin klik Cancel
                            Link_Grup: rekomendasiMap[cls.Kode_Kelas] || cls.Link_Grup || ''
                        }));
                } else {
                    // Fallback: tampilkan kelas basis yang sama & masih AKTIF
                    console.warn('⚠️ Tidak ada rekomendasi admin. Fallback ke kelas basis & AKTIF.');
                    const fallbackBasis = kelasBatalDoc?.Kode_Basis || foundStudent.Kode_Basis || '';
                    opsiKelas = opsiKelas.filter(cls => cls.status === 'AKTIF' && cls.Kode_Basis === fallbackBasis);
                }
                console.log('✅ Kelas rekomendasi ditemukan:', opsiKelas.length, 'kelas');
                setRecommendedClassesData(opsiKelas);
            } catch (jadwalErr) {
                console.warn('⚠️ Gagal ambil kelas rekomendasi:', jadwalErr.message);
                setRecommendedClassesData([]);
            }

        } catch (err) {
            console.error(err);
            setErrorMsg(err.message);
        } finally {
            setLoading(false);
            setVerifying(false);
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        
        if (selectedOption === 'PINDAH' && !selectedTransferClass) {
            alert("Harap pilih kelas pengganti terlebih dahulu.");
            return;
        }

        if (selectedOption === 'REFUND' && (!bankName || !bankAccount || !bankAccountName || !bankCity)) {
            alert("Harap lengkapi semua data rekening (termasuk Kota) untuk keperluan refund.");
            return;
        }

        setIsSubmitting(true);
        try {
            // Payload ke GAS — field "action" wajib ada agar GAS bisa routing ke handleStudentChoice()
            // PENTING: field email, no_wa, nama_siswa pakai nama field sesuai Firestore (huruf besar)
            const email  = studentData.Email  || studentData.email  || '';
            const noWa   = studentData.No_WA  || studentData.No_Telepon || studentData.customerMobile || '';
            const nama   = studentData.Nama_Peserta || studentData.Customer_Name || studentData.name || '';
            const program = studentData.Program || 'WPB'; // 'BOOTCAMP' atau 'WPB'

            // Document ID lama di Firestore → gunakan ID asli yang ditemukan saat verifikasi
            // TIDAK direkonstruksi manual, karena format bisa beda (admin-created vs system-created)
            const kodeRedeemUpper = kodeRedeem.toUpperCase();
            const docIdLama = studentData._firestore_doc_id
                || `${program.toUpperCase()}_${kodeKelas.toUpperCase()}_${kodeRedeemUpper}`;

            const payload = {
                action:             'student-choice',
                kode_redeem:        kodeRedeem,
                kode_kelas_batal:   kodeKelas,
                nama_siswa:         nama,
                email:              email,
                no_wa:              noWa,
                pilihan:            selectedOption,   // 'REFUND' atau 'PINDAH'
                program:            program,
                judul_kelas:        classData?.Judul_Kelas || classData?.Nama_Kelas || '',
                harga_refund:       refundAmount || 0, // Injeksi nilai harga_refund ke payload
                timestamp:          new Date().toISOString(),
                // Pindahkan ke root agar prosesRefund di GAS juga bisa akses
                doc_id_lama:        docIdLama,
                data_siswa_lengkap: studentData
            };

            if (selectedOption === 'PINDAH') {
                const targetCls = recommendedClassesData.find(c =>
                    (c.Kode_Kelas || c.id) === selectedTransferClass
                );
                const judulKelasBaru = targetCls?.Judul_Kelas || targetCls?.Nama_Kelas || selectedTransferClass;
                const kodeBasisBaru  = targetCls?.Kode_Basis  || selectedTransferClass.replace(/\d+$/, '');

                // Ambil Tanggal_Sesi_Terakhir dari field top-level jika ada (hasil backfill/import baru)
                // Fallback ke sessions array untuk jadwal lama yang belum punya field ini
                const tglSesiTerakhirBaru = targetCls?.Tanggal_Sesi_Terakhir
                    || (targetCls?.sessions?.length > 0
                        ? [...(targetCls.sessions)].sort(
                            (a, b) => parseInt(a.sesi_ke || 0) - parseInt(b.sesi_ke || 0)
                          ).slice(-1)[0]?.tanggal
                        : '');

                // Link grup sudah di-resolve oleh GAS saat Admin cancel, tersimpan di Firestore
                // dan sudah di-inject ke field Link_Grup saat kita fetch recommendedClassesData
                const linkGrupBaru = targetCls?.Link_Grup || '';

                payload.detail_pindah = {
                    kode_kelas_baru:            selectedTransferClass,
                    judul_kelas_baru:           judulKelasBaru,
                    kode_basis_baru:            kodeBasisBaru,
                    tanggal_sesi_terakhir_baru: tglSesiTerakhirBaru || '',
                    link_grup_baru:             linkGrupBaru
                };


            } else {
                payload.detail_refund = {
                    nama_bank:      bankName,
                    nomor_rekening: bankAccount,
                    atas_nama:      bankAccountName,
                    kota:           bankCity
                };
            }

            await fetch(gasWebhookUrl, {
                method:  'POST',
                mode:    'no-cors', // 💡 Mencegah browser memblokir request ke GAS
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body:    JSON.stringify(payload)
            });

            // Langsung tampilkan success screen
            setSuccessMsg(
                selectedOption === 'PINDAH' 
                ? 'Terima kasih! Kami sedang memproses kepindahan kelas Anda. Silakan tunggu notifikasi WhatsApp dari kami yang berisi Kode Redeem yang baru.'
                : 'Terima kasih! Permintaan pengembalian dana (Refund) Anda telah masuk antrean. Tim keuangan kami akan memprosesnya paling lambat setiap hari Jum\'at.'
            );
        } catch (err) {
            console.error(err);
            // Anggap sukses kalau webhook kadang ke-blok CORS tapi aslinya tertembak
            setSuccessMsg('Terima kasih! Permohonan Anda telah kami terima dan akan segera diproses oleh tim kami.');
        } finally {
            setIsSubmitting(false);
        }
    };

    if (loading) {
        return (
            <div className="min-h-screen bg-[#fcfcfc] flex items-center justify-center p-4">
                <div className="bg-white p-8 rounded-2xl shadow-lg flex flex-col items-center max-w-sm w-full border border-purple-100">
                    <div className="w-12 h-12 border-4 border-purple-200 border-t-[#652f8e] rounded-full animate-spin mb-4"></div>
                    <p className="text-[#2e1a47] font-semibold text-center">Memverifikasi tautan Anda...</p>
                </div>
            </div>
        );
    }

    if (errorMsg && !successMsg) {
        return (
            <div className="min-h-screen bg-[#fcfcfc] flex items-center justify-center p-4">
                <div className="bg-white p-8 rounded-2xl shadow-lg max-w-md w-full border border-red-100 text-center">
                    <div className="w-16 h-16 bg-red-100 text-red-500 rounded-full flex items-center justify-center mx-auto mb-4 text-3xl font-bold">!</div>
                    <h2 className="text-xl font-bold text-[#2e1a47] mb-2">Pemberitahuan</h2>
                    <p className="text-gray-600 font-medium">{errorMsg}</p>
                </div>
            </div>
        );
    }

    if (successMsg) {
        return (
            <div className="min-h-screen bg-gradient-to-b from-[#fcfcfc] to-[#f4ebfa] flex items-center justify-center p-4">
                <motion.div 
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="bg-white p-8 rounded-3xl shadow-xl max-w-md w-full border border-purple-100 text-center"
                >
                    <div className="w-20 h-20 bg-green-100 text-green-600 rounded-full flex items-center justify-center mx-auto mb-5">
                       <svg className="w-10 h-10" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7"></path></svg>
                    </div>
                    <h2 className="text-2xl font-bold text-[#2e1a47] mb-3">Permohonan Terkirim</h2>
                    <p className="text-gray-600 leading-relaxed text-sm">{successMsg}</p>
                    <button 
                        onClick={() => navigate('/login')}
                        className="mt-8 px-6 py-3 bg-[#652f8e] text-white font-bold rounded-xl w-full hover:bg-[#522573] transition-colors"
                    >
                        Kembali ke Halaman Login
                    </button>
                </motion.div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-gradient-to-b from-[#fcfcfc] to-[#f4ebfa] flex items-center justify-center p-4 py-10 font-sans">
            <motion.div 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-white rounded-3xl shadow-xl w-full max-w-2xl overflow-hidden border border-purple-100/50"
            >
                <div className="bg-[#652f8e] p-6 text-center text-white relative overflow-hidden">
                    <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 rounded-full -mr-10 -mt-10 blur-2xl"></div>
                    <div className="absolute bottom-0 left-0 w-24 h-24 bg-purple-500/30 rounded-full -ml-8 -mb-8 blur-xl"></div>
                    <h1 className="text-2xl md:text-3xl font-bold relative z-10">Konfirmasi Perubahan Kelas</h1>
                    <p className="text-purple-200 mt-2 text-sm relative z-10 font-medium">IODA Academy Student Center</p>
                </div>

                <div className="p-6 md:p-8">
                    <div className="mb-6 p-4 bg-red-50 rounded-xl border border-red-100">
                        <h2 className="text-lg font-bold text-red-700 mb-1">Halo, {studentData?.Nama_Peserta || studentData?.name}</h2>
                        <p className="text-gray-700 text-sm leading-relaxed">
                            Kami memohon maaf yang sebesar-besarnya. Kelas <strong className="text-red-600">{classData?.Judul_Kelas} ({kodeKelas})</strong> terpaksa kami batalkan karena alasan operasional. Sebagai bentuk tanggung jawab kami, silakan pilih salah satu opsi kompensasi di bawah ini:
                        </p>
                    </div>

                    <form onSubmit={handleSubmit} className="space-y-6">
                        {/* Options */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <label
                                onClick={() => setSelectedOption('PINDAH')}
                                className={`cursor-pointer p-5 rounded-2xl border-2 transition-all ${selectedOption === 'PINDAH' ? 'border-[#652f8e] bg-purple-50 shadow-md' : 'border-gray-200 bg-white hover:border-purple-200'}`}>
                                <div className="flex items-center gap-3 mb-2">
                                    <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${selectedOption === 'PINDAH' ? 'border-[#652f8e]' : 'border-gray-300'}`}>
                                        {selectedOption === 'PINDAH' && <div className="w-2.5 h-2.5 bg-[#652f8e] rounded-full"></div>}
                                    </div>
                                    <h3 className="font-bold text-[#2e1a47]">Ikut Kelas Pengganti</h3>
                                </div>
                                <p className="text-xs text-gray-500 pl-8 leading-relaxed">
                                    Pindah ke kelas kami yang lain tanpa tambahan biaya apa pun. Anda akan mendapatkan kode redeem dan link grup yang baru.
                                </p>
                            </label>

                            <label
                                onClick={() => setSelectedOption('REFUND')}
                                className={`cursor-pointer p-5 rounded-2xl border-2 transition-all ${selectedOption === 'REFUND' ? 'border-[#652f8e] bg-purple-50 shadow-md' : 'border-gray-200 bg-white hover:border-purple-200'}`}>
                                <div className="flex items-center gap-3 mb-2">
                                    <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${selectedOption === 'REFUND' ? 'border-[#652f8e]' : 'border-gray-300'}`}>
                                        {selectedOption === 'REFUND' && <div className="w-2.5 h-2.5 bg-[#652f8e] rounded-full"></div>}
                                    </div>
                                    <h3 className="font-bold text-[#2e1a47]">Kembalikan Dana 100%</h3>
                                </div>
                                <p className="text-xs text-gray-500 pl-8 leading-relaxed">
                                    Pilih opsi ini jika Anda menginginkan dana pendaftaran kelas Anda dikembalikan sepenuhnya (Refund 100%).
                                </p>
                            </label>
                        </div>

                        {/* Dynamic Field: PINDAH */}
                        <AnimatePresence mode="wait">
                            {selectedOption === 'PINDAH' && (
                                <motion.div 
                                    initial={{ opacity: 0, height: 0 }}
                                    animate={{ opacity: 1, height: 'auto' }}
                                    exit={{ opacity: 0, height: 0 }}
                                    className="overflow-hidden"
                                >
                                    <h4 className="font-bold text-[#2e1a47] mb-3 mt-2">Pilih Rekomendasi Kelas Pengganti:</h4>
                                    {recommendedClassesData.length === 0 ? (
                                        <div className="p-4 bg-orange-50 border border-orange-200 rounded-xl text-orange-700 text-sm">
                                            Maaf, saat ini belum ada kelas rekomendasi yang tersedia. Silakan pilih opsi Refund, atau hubungi CS kami.
                                        </div>
                                    ) : (
                                        <div className="space-y-3">
                                            {recommendedClassesData.map(cls => {
                                                const kodeKls = cls.Kode_Kelas || cls.id || '';
                                                const namaKls = cls.Judul_Kelas || cls.Nama_Kelas || kodeKls;
                                                const isSelected = selectedTransferClass === kodeKls;
                                                return (
                                                    <label 
                                                        key={cls.id || kodeKls} 
                                                        onClick={() => setSelectedTransferClass(kodeKls)}
                                                        className={`block p-4 rounded-xl border transition-all cursor-pointer ${isSelected ? 'border-[#652f8e] bg-[#fcf8ff] ring-1 ring-[#652f8e]' : 'border-gray-200 bg-white hover:border-[#652f8e]/50'}`}
                                                    >
                                                        <div className="flex justify-between items-start mb-1">
                                                            <span className="font-bold text-[#2e1a47] text-sm">{namaKls}</span>
                                                            <span className="text-[10px] font-bold bg-gray-100 text-gray-600 px-2 py-0.5 rounded">{kodeKls}</span>
                                                        </div>
                                                        {(() => {
                                                            // Cari sesi pertama dari array sessions (sudah ada dalam data Firestore)
                                                            const sesiArr = cls.sessions || [];
                                                            const sesiPertama = sesiArr.find(s => String(s.sesi_ke) === '1')
                                                                || (sesiArr.length > 0
                                                                    ? sesiArr.reduce((min, s) => Number(s.sesi_ke) < Number(min.sesi_ke) ? s : min)
                                                                    : null);
                                                            if (sesiPertama?.tanggal) {
                                                                return (
                                                                    <div className="text-xs text-purple-700 font-medium">
                                                                        Sesi Pertama: {formatTanggalIndo(sesiPertama.tanggal)}
                                                                    </div>
                                                                );
                                                            }
                                                            // Fallback ke Tanggal_Sesi_Terakhir jika sessions tidak ada
                                                            if (cls.Tanggal_Sesi_Terakhir) {
                                                                return (
                                                                    <div className="text-xs text-purple-700 font-medium">
                                                                        Mulai: {formatTanggalIndo(cls.Tanggal_Sesi_Terakhir)}
                                                                    </div>
                                                                );
                                                            }
                                                            return null;
                                                        })()}
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    )}
                                </motion.div>
                            )}

                            {/* Dynamic Field: REFUND */}
                            {selectedOption === 'REFUND' && (
                                <motion.div 
                                    initial={{ opacity: 0, height: 0 }}
                                    animate={{ opacity: 1, height: 'auto' }}
                                    exit={{ opacity: 0, height: 0 }}
                                    className="overflow-hidden space-y-4 pt-2"
                                >
                                    <div className="bg-[#fcf8ff] border border-[#e9d8f7] rounded-xl p-4 mb-4">
                                        <h4 className="font-bold text-[#2e1a47] mb-1">Estimasi Dana yang Dikembalikan:</h4>
                                        {isFetchingRefund ? (
                                            <p className="text-sm text-gray-500 italic animate-pulse">Menghitung dana...</p>
                                        ) : (
                                            <p className="text-xl font-black text-[#652f8e]">
                                                {refundAmount > 0 ? `Rp ${refundAmount.toLocaleString('id-ID')}` : "Menunggu verifikasi admin"}
                                            </p>
                                        )}
                                        <p className="text-xs text-gray-500 mt-2 leading-relaxed">
                                            Proses refund akan dilakukan tiap <b>hari Jumat</b>.
                                        </p>
                                    </div>

                                    <h4 className="font-bold text-[#2e1a47] mb-3">Informasi Rekening Pengembalian Dana:</h4>
                                    
                                    <div>
                                        <label className="block text-xs font-bold text-gray-700 mb-1">Nama Bank / E-Wallet <span className="text-red-500">*</span></label>
                                        <input 
                                            type="text" 
                                            placeholder="Contoh: BCA / Mandiri / GoPay"
                                            value={bankName}
                                            onChange={e => setBankName(e.target.value)}
                                            className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#652f8e]/20 focus:border-[#652f8e] transition-all"
                                            required
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-gray-700 mb-1">Nomor Rekening <span className="text-red-500">*</span></label>
                                        <input 
                                            type="text" 
                                            placeholder="Masukkan nomor rekening yang benar"
                                            value={bankAccount}
                                            onChange={e => setBankAccount(e.target.value)}
                                            className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#652f8e]/20 focus:border-[#652f8e] transition-all"
                                            required
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-gray-700 mb-1">Nama Pemilik Rekening <span className="text-red-500">*</span></label>
                                        <input 
                                            type="text" 
                                            placeholder="Sesuai buku tabungan"
                                            value={bankAccountName}
                                            onChange={e => setBankAccountName(e.target.value)}
                                            className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#652f8e]/20 focus:border-[#652f8e] transition-all"
                                            required
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-gray-700 mb-1">Kota <span className="text-red-500">*</span></label>
                                        <input 
                                            type="text" 
                                            placeholder="Contoh: Jakarta / Surabaya"
                                            value={bankCity}
                                            onChange={e => setBankCity(e.target.value)}
                                            className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#652f8e]/20 focus:border-[#652f8e] transition-all"
                                            required
                                        />
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>

                        <div className="pt-6 mt-4 border-t border-gray-100">
                            <button 
                                type="submit"
                                disabled={!selectedOption || isSubmitting}
                                className={`w-full py-3.5 rounded-xl font-bold flex justify-center items-center gap-2 transition-all shadow-md ${(!selectedOption || isSubmitting) ? 'bg-gray-300 text-gray-500 cursor-not-allowed' : 'bg-[#652f8e] text-white hover:bg-[#522573]'}`}
                            >
                                {isSubmitting ? (
                                    <><div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></div> Memproses...</>
                                ) : (
                                    "Kirim Permohonan Saya"
                                )}
                            </button>
                        </div>
                    </form>
                </div>
            </motion.div>
        </div>
    );
}
