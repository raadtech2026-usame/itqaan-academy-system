/** @type {import('tailwindcss').Config} */
// Brand palette shared with the public ITQAAN Kids Academy website.
// The school's own colour and accent (web/src/lib/brand.ts sets them; the defaults are Itqaan's, in index.css).
const shades = (name, keys) => Object.fromEntries(keys.map((k) => [k, `rgb(var(--${name}-${k}) / <alpha-value>)`]))

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        burgundy: shades('primary', [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]),
        cream: { 50: '#fdfcf9', 100: '#faf7f0', 200: '#f4ede0', 300: '#ebe1ce', 400: '#ddcdb2' },
        sage: {
          50: '#f4f7f5', 100: '#e5ede8', 200: '#cedece', 300: '#adc8b8', 500: '#16936b',
          600: '#3d6f58', 700: '#325a47', 800: '#2a483a', 900: '#233c31',
        },
        amberGold: shades('accent', [50, 100, 200, 300, 400, 500, 600, 700, 800]),
        charcoal: { 700: '#334155', 800: '#1e293b', 900: '#0f172a', 950: '#090d16' },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
        heading: ['Outfit', '"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        arabic: ['Amiri', '"Traditional Arabic"', 'serif'],
      },
      boxShadow: {
        soft: '0 2px 15px -3px rgba(0,0,0,0.05), 0 4px 6px -4px rgba(0,0,0,0.03)',
        card: '0 4px 20px -2px rgba(28,25,23,0.06), 0 2px 6px -2px rgba(28,25,23,0.04)',
        elevated: '0 10px 30px -5px rgba(28,25,23,0.08), 0 4px 10px -3px rgba(28,25,23,0.04)',
      },
      keyframes: {
        'fade-up': { from: { opacity: 0, transform: 'translateY(6px)' }, to: { opacity: 1, transform: 'none' } },
        'scale-in': { from: { opacity: 0, transform: 'scale(.97)' }, to: { opacity: 1, transform: 'none' } },
      },
      animation: {
        'fade-up': 'fade-up .35s ease-out both',
        'scale-in': 'scale-in .18s ease-out both',
      },
    },
  },
  plugins: [],
}
