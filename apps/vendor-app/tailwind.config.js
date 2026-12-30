/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        rwBlue: '#2525D9',
        rwBlueDark: '#1B1BAE',
        rwPink: '#F00062',
        rwOrange: '#FFA52B',
        rwVendor: '#FF6B00',
        rwBg: '#F7F8FC',
        rwNavy: '#0F172A',
        rwSlate: '#334155',
      },
      fontFamily: {
        sans: ['Inter', 'Noto Sans Telugu', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['Manrope', 'Noto Sans Telugu', 'Inter', 'sans-serif'],
      },
      boxShadow: {
        rwCard: '0 4px 20px -4px rgba(15, 23, 42, 0.06), 0 1px 3px rgba(15, 23, 42, 0.04)',
        rwFloat: '0 12px 32px -8px rgba(37, 37, 217, 0.22)',
        rwGlow: '0 0 0 4px rgba(37, 37, 217, 0.12)',
      },
    },
  },
  plugins: [],
};
