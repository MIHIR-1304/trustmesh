import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        obsidian: {
          bg: "#11120F",
          surface: "#191B16",
          elevated: "#22241E",
          border: "#2E3128",
          borderStrong: "#3F4337",
        },
        acid: {
          DEFAULT: "#C7F36B",
          dim: "#9EC74A",
          glow: "rgba(199, 243, 107, 0.14)",
        },
        ember: {
          DEFAULT: "#FF875B",
          dim: "#D86A42",
          glow: "rgba(255, 135, 91, 0.14)",
        },
        stone: {
          warm: "#D8D0BE",
          muted: "#999A8D",
          dim: "#68695F",
        },
        risk: {
          critical: "#E5534B",
          warning: "#E2A336",
          secure: "#C7F36B",
          info: "#999A8D",
        },
      },
      fontFamily: {
        display: ["var(--font-display)", "Space Grotesk", "system-ui", "sans-serif"],
        sans: ["var(--font-sans)", "IBM Plex Sans", "Inter", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "JetBrains Mono", "monospace"],
      },
    },
  },
  plugins: [],
};
export default config;
