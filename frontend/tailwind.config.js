/** @type {import('tailwindcss').Config} */
export default {
    content: [
        "./index.html",
        "./src/**/*.{js,ts,jsx,tsx}",
    ],
    theme: {
        extend: {
            colors: {
                background: '#0f172a', // Slate 900
                surface: '#1e293b', // Slate 800
                primary: '#3b82f6', // Blue 500
                secondary: '#64748b', // Slate 500
                accent: '#f59e0b', // Amber 500
                danger: '#ef4444',
                success: '#22c55e',
            },
            fontFamily: {
                sans: ['Inter', 'system-ui', 'sans-serif'],
            }
        },
    },
    plugins: [],
}
