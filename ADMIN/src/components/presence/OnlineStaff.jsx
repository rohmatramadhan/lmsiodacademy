import React, { useState, useEffect } from 'react';
import { salesDb } from '../../lib/firebase';
import { collection, query, onSnapshot, orderBy } from 'firebase/firestore';
import { motion, AnimatePresence } from 'framer-motion';

/**
 * Komponen untuk menampilkan daftar Staff yang sedang online.
 * Mendengarkan data dari salesDb secara real-time.
 */
export default function OnlineStaff({ isCollapsed }) {
    const [onlineUsers, setOnlineUsers] = useState([]);

    useEffect(() => {
        const q = query(collection(salesDb, 'system_presence'), orderBy('last_seen', 'desc'));
        
        const unsubscribe = onSnapshot(q, (snapshot) => {
            const now = Date.now();
            const fiveMinutesAgo = now - (5 * 60 * 1000); // Batas 5 menit

            const active = snapshot.docs
                .map(doc => ({ id: doc.id, ...doc.data() }))
                .filter(u => {
                    // Jika last_seen masih null (sedang sync), anggap aktif
                    if (!u.last_seen) return true; 
                    
                    const lastSeenMs = u.last_seen.toMillis ? u.last_seen.toMillis() : Date.now();
                    return lastSeenMs > fiveMinutesAgo;
                });

            setOnlineUsers(active);
        });

        return () => unsubscribe();
    }, []);

    // Jangan return null, biarkan skeleton/container muncul agar user tidak bingung
    // if (onlineUsers.length === 0) return null; 

    return (
        <div className={`mt-2 mb-3 px-2 ${isCollapsed ? 'flex justify-center' : ''}`}>
            {!isCollapsed && (
                <div className="flex items-center justify-between mb-3 px-1">
                    <span className="text-[10px] font-black text-gray-400 uppercase tracking-[0.15em] flex items-center gap-2">
                        <span className="relative flex h-2 w-2">
                            <span className={`${onlineUsers.length > 0 ? 'animate-ping' : ''} absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75`}></span>
                            <span className={`relative inline-flex rounded-full h-2 w-2 ${onlineUsers.length > 0 ? 'bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.5)]' : 'bg-gray-300'}`}></span>
                        </span>
                        Online Staff ({onlineUsers.length})
                    </span>
                </div>
            )}

            <div className={`flex flex-wrap gap-1.5 ${isCollapsed ? 'flex-col items-center' : ''}`}>
                {onlineUsers.length === 0 && !isCollapsed && (
                    <p className="text-[9px] text-gray-300 italic">Menunggu sinyal...</p>
                )}
                <AnimatePresence>
                    {onlineUsers.map((u) => (
                        <motion.div
                            key={u.id}
                            initial={{ scale: 0, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0, opacity: 0 }}
                            className={`relative group ${isCollapsed ? 'w-8 h-8' : 'w-7 h-7'}`}
                        >
                            <div 
                                className={`w-full h-full rounded-xl flex items-center justify-center border-2 border-white shadow-sm font-black text-[11px] uppercase text-white cursor-help transition-all duration-300 hover:scale-110 hover:rotate-3 shadow-[0px_4px_12px_rgba(0,0,0,0.08)] ${
                                    u.role === 'admin' ? 'bg-[#2e1a47]' : 'bg-blue-500'
                                }`}
                                title={`${u.name} (${u.role})`}
                            >
                                {u.name.charAt(0)}
                            </div>
                            
                            {/* Simple dynamic green dot */}
                            <div className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-green-500 border-2 border-white rounded-full shadow-sm"></div>

                            {/* Tooltip on hover (non-collapsed only for cleaner look) */}
                            {!isCollapsed && (
                                <div className="absolute bottom-full left-0 mb-3 hidden group-hover:block z-50 pointer-events-none">
                                    <div className="bg-gray-900/90 backdrop-blur-md text-white text-[10px] px-3 py-2 rounded-xl whitespace-nowrap shadow-[0px_8px_24px_rgba(0,0,0,0.2)] border border-white/10">
                                        <p className="font-black tracking-tight leading-tight">{u.name}</p>
                                        <p className="opacity-60 font-bold uppercase tracking-widest text-[8px] mt-0.5">{u.role?.replace('_', ' ')}</p>
                                    </div>
                                    <div className="w-2.5 h-2.5 bg-gray-900/90 backdrop-blur-md rotate-45 ml-2.5 -mt-1.5 border-r border-b border-white/10"></div>
                                </div>
                            )}
                        </motion.div>
                    ))}
                </AnimatePresence>
            </div>
        </div>
    );
}
