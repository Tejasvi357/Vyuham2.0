/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'Noto Sans Tamil', 'system-ui', 'sans-serif'],
        serif: ['Georgia', 'Instrument Serif', 'Times New Roman', 'serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'monospace'],
      },
      colors: {
        rbiNavy: '#1D3754',
        rbiGold: '#D6B26B',
        rbiPaper: '#FAF9F6',
        rbiSidebar: '#F7F5F0',
        rbiBorder: '#E7E3DA',
      },
    },
  },
  plugins: [],
}
