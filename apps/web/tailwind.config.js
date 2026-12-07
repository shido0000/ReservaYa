/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eef7ff',
          100: '#d9edff',
          200: '#bce0ff',
          300: '#8ecdff',
          400: '#59b0fc',
          500: '#3390f6',
          600: '#1d72eb',
          700: '#155bd8',
          800: '#184bae',
          900: '#1a4189',
        },
      },
    },
  },
  plugins: [],
}
