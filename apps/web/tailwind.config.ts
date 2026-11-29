import type { Config } from "tailwindcss";

export default {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        ink: "#303745",
        muted: "#7d8492",
        line: "#e8eaf0",
        primary: "#665bd1",
      },
    },
  },
  plugins: [],
} satisfies Config;
