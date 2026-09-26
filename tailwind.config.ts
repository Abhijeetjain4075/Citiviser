import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    container: {
      center: true,
      padding: { DEFAULT: "1.25rem", sm: "1.5rem", lg: "2rem" },
      screens: { "2xl": "1280px" },
    },
    extend: {
      fontFamily: {
        sans:    ["var(--font-jakarta)", "Plus Jakarta Sans", "sans-serif"],
        display: ["var(--font-sora)", "Sora", "sans-serif"],
      },
      colors: {
        navy:  { DEFAULT: "#0d2137", light: "#0e2d4a" },
        blue:  { DEFAULT: "#0A4D92", light: "#1565a8", xl: "#2179c4", soft: "#eff6ff" },
        ember: { DEFAULT: "#f26b21", light: "#ff8533" },
      },
      boxShadow: {
        card:       "0 2px 12px rgba(13,33,55,.07)",
        "card-hover": "0 16px 40px rgba(13,33,55,.12)",
        blue:       "0 4px 16px rgba(10,77,146,.25)",
        "blue-lg":  "0 8px 28px rgba(10,77,146,.35)",
        ember:      "0 4px 16px rgba(242,107,33,.28)",
      },
      keyframes: {
        "fade-up": {
          from: { opacity: "0", transform: "translateY(16px)" },
          to:   { opacity: "1", transform: "translateY(0)" },
        },
        "fade-in": {
          from: { opacity: "0" },
          to:   { opacity: "1" },
        },
        shimmer: {
          "0%":   { backgroundPosition: "-600% 0" },
          "100%": { backgroundPosition: "600% 0" },
        },
      },
      animation: {
        "fade-up": "fade-up 0.4s ease both",
        "fade-in": "fade-in 0.25s ease both",
        shimmer:   "shimmer 1.6s ease infinite",
      },
    },
  },
  plugins: [],
};
export default config;

