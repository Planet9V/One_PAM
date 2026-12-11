import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        display: ["var(--font-display)", "var(--font-sans)", "system-ui", "sans-serif"],
        serif: ["var(--font-serif)", "Georgia", "serif"],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      fontSize: {
        "display-3": [
          "clamp(1.85rem, 1.4rem + 1.8vw, 3rem)",
          { lineHeight: "1.08", letterSpacing: "-0.025em", fontWeight: "700" },
        ],
      },
      colors: {
        canvas: "var(--bg-canvas)",
        surface: "var(--bg-surface)",
        subtle: "var(--bg-subtle)",
        input: "var(--bg-input)",
        bezel: "var(--bezel-shell)",
        primary: "var(--text-primary)",
        secondary: "var(--text-secondary)",
        muted: "var(--text-muted)",
        hairline: "var(--border-hairline)",
        background: "var(--bg-canvas)",
        foreground: "var(--text-primary)",
        obsidian: "#0B0C0E",
        cardSurface: "#131519",
        cardBorder: "#22252C",
        action: {
          DEFAULT: "var(--action-bg)",
          hover: "var(--action-bg-hover)",
        },
        link: "var(--link)",
        focus: "var(--focus-ring)",
        danger: {
          DEFAULT: "var(--danger)",
          soft: "var(--danger-soft)",
          solid: "var(--danger-solid)",
        },
        success: {
          DEFAULT: "var(--success)",
          soft: "var(--success-soft)",
        },
        warning: {
          DEFAULT: "var(--warning)",
          soft: "var(--warning-soft)",
        },
        info: {
          DEFAULT: "var(--info)",
          soft: "var(--info-soft)",
        },
        dutchOrange: {
          DEFAULT: "#E05A10",
          300: "#FF9D6E",
          400: "#F06418",
          500: "#E05A10",
          600: "#C64405",
          700: "#9C3204",
        },
      },
      boxShadow: {
        card: "var(--shadow-card)",
        plate: "var(--shadow-plate)",
      },
      borderRadius: {
        lg: "0.75rem",
        md: "0.5rem",
        sm: "0.375rem",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
};

export default config;
