/** @type {import('tailwindcss').Config} */
export default {
    content: [
        "./index.html",
        "./src/**/*.{js,ts,jsx,tsx}",
    ],
    theme: {
        extend: {
            fontFamily: {
                sans: ['Manrope', 'sans-serif'],
            },
            colors: {
                primary: '#FFC107', // Kuning (Warna Utama Baru)
                secondary: '#652f8e', // Ungu (Tone/Aksen)
                textPrimary: '#2e1a47', // Warna Text Gelap (Tetap)
                btnPurple: '#a58bc2',
                accent: '#652f8e', // Disamakan dengan secondary jika tone dimaksudkan sebagai aksen
                bgLight: '#fdfaff',
            },
        },
    },
    plugins: [],
}
