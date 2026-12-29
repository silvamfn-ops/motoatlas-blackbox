/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        obsidian: '#0A0E14',
        cockpit: '#111822',
        cyanHud: '#00E5FF',
        tacticalRed: '#FF2A4B',
        gpsGreen: '#00E676',
        brushedGold: '#CDAD6D'
      }
    },
  },
  plugins: [],
}
