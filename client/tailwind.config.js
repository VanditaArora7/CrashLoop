/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        darkBg: '#09090b',
        glassBg: 'rgba(20, 20, 25, 0.75)',
        glassBorder: 'rgba(255, 255, 255, 0.08)',
        statusActive: '#10b981', // green-500
        statusDegraded: '#f59e0b', // amber-500
        statusFailed: '#ef4444', // red-500
        statusCBOpen: '#f97316', // orange-500
        statusCBHalf: '#eab308', // yellow-500
      },
      fontFamily: {
        sans: ['Outfit', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
      },
      boxShadow: {
        glass: '0 8px 32px 0 rgba(0, 0, 0, 0.5)',
        glowActive: '0 0 15px rgba(16, 185, 129, 0.4)',
        glowDegraded: '0 0 15px rgba(245, 158, 11, 0.4)',
        glowFailed: '0 0 15px rgba(239, 68, 68, 0.5)',
        glowCBOpen: '0 0 15px rgba(249, 115, 22, 0.5)',
      }
    },
  },
  plugins: [],
}
