/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        parkit: {
          sky: "#2563EB",
          royal: "#1D4ED8",
          green: "#047857",
          white: "#FFFFFF",
          bg: "#F8FAFC",
          dark: "#0F172A",
          darker: "#0F172A",
          card: "#FFFFFF",
          border: "#E2E8F0",
          muted: "#475569",
        }
      },
      fontFamily: {
        sans: ['Plus Jakarta Sans', 'Inter', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        'premium': '0 1px 2px 0 rgba(15, 23, 42, 0.04)',
        'premium-lg': '0 4px 12px -2px rgba(15, 23, 42, 0.06)',
      }
    },
  },
  plugins: [],
}
