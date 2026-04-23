/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: '#652f8e', // Ungu Gelap (Header)
        secondary: '#2e1a47', // Ungu Lebih Gelap
        btnPurple: '#a58bc2', // Ungu Tombol (Lighter)
        accent: '#ffc107', // Kuning
        bgLight: '#fdfaff',
      },
    },
  },
  plugins: [],
}
