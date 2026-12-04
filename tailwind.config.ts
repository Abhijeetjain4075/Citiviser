import type { Config } from "tailwindcss";

const config: Config = {
  // No `darkMode` key: the app ships a light-only design (viewport colorScheme
  // is light) and zero `dark:` utilities exist, so a dark variant would be a
  // config that lies about a theme nobody implements.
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
      // Micro-label type: one token for the dense badges, overlines and meta
      // rows instead of 100+ ad-hoc `text-[10px]`/`text-[11px]` literals.
      fontSize: {
        micro: ["0.6875rem", { lineHeight: "1rem", letterSpacing: "0.02em" }],
      },
      // One ordered layering scale. Every fixed/floating surface draws from it
      // so a modal can never end up underneath the assistant button again.
      zIndex: {
        nav:     "50",
        filter:  "40",
        fab:     "60",
        modal:   "70",
        banner:  "80",
        toast:   "90",
        skip:    "100",
      },
      colors: {
        // Page canvas. Matches the hero's bottom fade so route backgrounds and
        // section backgrounds stop disagreeing by a few RGB points.
        canvas: "#f8fafc",
        navy:  { DEFAULT: "#0d2137", light: "#0e2d4a" },
        blue:  { DEFAULT: "#0A4D92", light: "#1565a8", xl: "#2179c4", soft: "#eff6ff" },
        ember: { DEFAULT: "#c2410c", light: "#9a3412" },
      },
      // One container width and two surface radii, so pages stop each declaring
      // their own `max-w-*`/`rounded-[n]` value for the same visual role.
      maxWidth: {
        page: "80rem",
      },
      borderRadius: {
        card: "1.5rem",
        panel: "2rem",
      },
      boxShadow: {
        card:       "0 2px 12px rgba(13,33,55,.07)",
        "card-hover": "0 16px 40px rgba(13,33,55,.12)",
        blue:       "0 4px 16px rgba(10,77,146,.25)",
        "blue-lg":  "0 8px 28px rgba(10,77,146,.35)",
        ember:      "0 4px 16px rgba(194,65,12,.28)",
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

