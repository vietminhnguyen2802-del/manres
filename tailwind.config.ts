import type { Config } from "tailwindcss";
export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Spec palette; primary-strong keeps white text at WCAG AA (4.6:1).
        primary: { DEFAULT: "#E85D26", strong: "#CF4618", deep: "#A8380F", soft: "#E85D261F" },
        secondary: { DEFAULT: "#F5A623", soft: "#F5A6231F" },
        bg: "#171717", surface: { DEFAULT: "#242424", 2: "#2C2C2C", 3: "#353535" },
        line: "rgba(255,255,255,0.08)", muted: "#A3A3A3", success: "#22C55E", danger: "#EF4444", warn: "#F59E0B",
      },
      fontFamily: {
        sans: ['"Be Vietnam Pro"', "system-ui", "Segoe UI", "Roboto", "sans-serif"],
        display: ['"Playfair Display"', "Georgia", "serif"],
      },
      boxShadow: {
        card: "0 1px 0 rgba(255,255,255,0.04) inset, 0 10px 30px -12px rgba(0,0,0,0.6)",
        glow: "0 10px 30px -8px rgba(232,93,38,0.55)",
        sheet: "0 -20px 60px -10px rgba(0,0,0,0.7)",
      },
      borderRadius: { "4xl": "2rem" },
      keyframes: {
        shimmer: { "100%": { transform: "translateX(100%)" } },
        kenburns: { "0%": { transform: "scale(1.04)" }, "100%": { transform: "scale(1.14) translate(-1%, -1%)" } },
        bump: { "0%,100%": { transform: "scale(1)" }, "40%": { transform: "scale(1.35)" } },
        rise: { from: { opacity: "0", transform: "translateY(8px)" }, to: { opacity: "1", transform: "none" } },
        fade: { from: { opacity: "0" }, to: { opacity: "1" } },
      },
      animation: {
        shimmer: "shimmer 1.4s infinite", kenburns: "kenburns 22s ease-out infinite alternate",
        bump: "bump .4s cubic-bezier(0.22,1,0.36,1)", rise: "rise .32s cubic-bezier(0.22,1,0.36,1) both", fade: "fade .22s ease-out both",
      },
    },
  },
  plugins: [],
} satisfies Config;
