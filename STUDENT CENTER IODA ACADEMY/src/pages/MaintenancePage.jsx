import React from 'react';
import { motion } from 'framer-motion';

export default function MaintenancePage({ message }) {
    return (
        <div className="min-h-screen bg-white relative overflow-hidden flex items-center justify-center p-6">
            {/* Gradient accent - top right */}
            <div
                className="absolute top-0 right-0 w-96 h-96 rounded-full blur-3xl opacity-30"
                style={{ background: 'radial-gradient(circle, #652f8e 0%, transparent 70%)' }}
            />

            {/* Gradient accent - bottom left */}
            <div
                className="absolute bottom-0 left-0 w-96 h-96 rounded-full blur-3xl opacity-30"
                style={{ background: 'radial-gradient(circle, #ffc107 0%, transparent 70%)' }}
            />

            <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5 }}
                className="max-w-lg w-full text-center relative z-10"
            >
                {/* Animated Gear Icon */}
                <div className="relative w-32 h-32 mx-auto mb-8">
                    <motion.svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        className="w-full h-full text-[#652f8e]"
                        animate={{ rotate: 360 }}
                        transition={{ duration: 8, repeat: Infinity, ease: "linear" }}
                    >
                        <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M10.343 3.94c.09-.542.56-.94 1.11-.94h1.093c.55 0 1.02.398 1.11.94l.149.894c.07.424.384.764.78.93.398.166.86.116 1.199-.16l.71-.566a1.125 1.125 0 011.587.116l.773.773c.39.39.442 1.002.116 1.587l-.566.71c-.276.339-.326.801-.16 1.2.165.395.505.709.93.779l.893.15c.543.09.94.56.94 1.109v1.094c0 .55-.397 1.02-.94 1.11l-.893.149c-.425.07-.765.384-.93.78-.166.398-.117.86.16 1.199l.566.71c.326.585.274 1.197-.116 1.587l-.773.773a1.125 1.125 0 01-1.587.116l-.71-.566a1.127 1.127 0 00-1.2-.16c-.395.166-.709.506-.779.93l-.15.894c-.09.542-.56.94-1.109.94h-1.094c-.55 0-1.02-.398-1.11-.94l-.148-.894c-.071-.424-.385-.764-.781-.93-.398-.166-.86-.116-1.199.16l-.71.566a1.125 1.125 0 01-1.587-.116l-.773-.773a1.125 1.125 0 01-.116-1.587l.566-.71c.276-.339.326-.801.16-1.199-.166-.396-.506-.71-.93-.78l-.894-.15c-.542-.09-.94-.56-.94-1.109v-1.094c0-.55.398-1.02.94-1.11l.894-.149c.424-.07.764-.384.93-.78.166-.398.116-.86-.16-1.199l-.566-.71a1.125 1.125 0 01.116-1.587l.773-.773a1.125 1.125 0 011.587-.116l.71.566c.339.276.801.326 1.2.16.395-.166.709-.506.779-.93l.15-.894z"
                        />
                        <circle cx="12" cy="12" r="3" />
                    </motion.svg>

                    {/* Secondary gear */}
                    <motion.svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        className="w-16 h-16 text-[#ffc107] absolute -bottom-2 -right-2"
                        animate={{ rotate: -360 }}
                        transition={{ duration: 6, repeat: Infinity, ease: "linear" }}
                    >
                        <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M10.343 3.94c.09-.542.56-.94 1.11-.94h1.093c.55 0 1.02.398 1.11.94l.149.894c.07.424.384.764.78.93.398.166.86.116 1.199-.16l.71-.566a1.125 1.125 0 011.587.116l.773.773c.39.39.442 1.002.116 1.587l-.566.71c-.276.339-.326.801-.16 1.2.165.395.505.709.93.779l.893.15c.543.09.94.56.94 1.109v1.094c0 .55-.397 1.02-.94 1.11l-.893.149c-.425.07-.765.384-.93.78-.166.398-.117.86.16 1.199l.566.71c.326.585.274 1.197-.116 1.587l-.773.773a1.125 1.125 0 01-1.587.116l-.71-.566a1.127 1.127 0 00-1.2-.16c-.395.166-.709.506-.779.93l-.15.894c-.09.542-.56.94-1.109.94h-1.094c-.55 0-1.02-.398-1.11-.94l-.148-.894c-.071-.424-.385-.764-.781-.93-.398-.166-.86-.116-1.199.16l-.71.566a1.125 1.125 0 01-1.587-.116l-.773-.773a1.125 1.125 0 01-.116-1.587l.566-.71c.276-.339.326-.801.16-1.199-.166-.396-.506-.71-.93-.78l-.894-.15c-.542-.09-.94-.56-.94-1.109v-1.094c0-.55.398-1.02.94-1.11l.894-.149c.424-.07.764-.384.93-.78.166-.398.116-.86-.16-1.199l-.566-.71a1.125 1.125 0 01.116-1.587l.773-.773a1.125 1.125 0 011.587-.116l.71.566c.339.276.801.326 1.2.16.395-.166.709-.506.779-.93l.15-.894z"
                        />
                        <circle cx="12" cy="12" r="3" />
                    </motion.svg>
                </div>

                {/* Title */}
                <h1 className="text-3xl md:text-4xl font-bold text-gray-800 mb-4">
                    Sedang Maintenance
                </h1>

                {/* Message - no box, just text */}
                <div className="text-gray-600 text-lg leading-relaxed mb-6 px-4">
                    <p>Sistem sedang dalam maintenance.</p>
                    <p>Silakan coba beberapa saat lagi.</p>
                </div>

                {/* Info */}
                <p className="text-gray-400 text-sm">
                    Terima kasih atas kesabarannya. Sistem akan kembali online segera.
                </p>

                {/* Animated dots */}
                <div className="flex justify-center gap-2 mt-6">
                    {[0, 1, 2].map((i) => (
                        <motion.div
                            key={i}
                            className="w-3 h-3 bg-[#652f8e] rounded-full"
                            animate={{ y: [0, -10, 0] }}
                            transition={{
                                duration: 0.6,
                                repeat: Infinity,
                                delay: i * 0.15
                            }}
                        />
                    ))}
                </div>
            </motion.div>
        </div>
    );
}
