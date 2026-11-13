import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Bundled pdfjs-dist worker (Plan 02-01 — minified vendor file, not source).
    "public/**",
    // Code copied as-is from Survey; re-copy rather than edit.
    "src/vendor/**",
  ]),
]);

export default eslintConfig;
