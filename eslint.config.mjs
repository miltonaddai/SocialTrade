import js from "@eslint/js";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import globals from "globals";
import tseslint from "typescript-eslint";

const WEB = "apps/web/**/*.{ts,tsx,js,mjs}";
const scopeTo = (configs, files) => configs.map((c) => ({ ...c, files }));

export default [
  {
    ignores: ["**/node_modules/**", "**/.next/**", "**/next-env.d.ts", "**/drizzle/meta/**", "**/coverage/**"],
  },
  {
    files: ["packages/**/*.ts", "*.mjs"],
    ...js.configs.recommended,
    languageOptions: { globals: { ...globals.node } },
  },
  ...scopeTo(tseslint.configs.recommended, ["packages/**/*.ts"]),
  ...scopeTo(nextVitals, [WEB]),
  ...scopeTo(nextTs, [WEB]),
  {
    files: [WEB],
    settings: { next: { rootDir: "apps/web/" } },
  },
  {
    files: ["**/*.{ts,tsx}"],
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
];
