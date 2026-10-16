import { configDefaults, defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const postgresIntegration = ["src/**/*-postgres.test.ts"];

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./src/test/server-only.ts", import.meta.url)),
    },
  },
  test: {
    // Node 20+ provides File / Blob / TextEncoder / TextDecoder natively.
    // The upload-flow tests mock @/app/actions, so XMLHttpRequest is never
    // invoked — node env is sufficient. If a future test needs a real DOM,
    // switch the per-file environment via the `// @vitest-environment jsdom`
    // pragma rather than flipping the global.
    environment: "node",
    environmentOptions: {
      jsdom: {
        url: "http://localhost",
      },
    },
    setupFiles: ["./src/test/web-storage.ts"],
    projects: [
      // Child-only includes avoid Vite concatenating a broad parent include into DB.
      { extends: true, test: { name: "unit", include: ["src/**/*.test.ts", "src/**/*.test.tsx"], exclude: [...configDefaults.exclude, ...postgresIntegration],
        testTimeout: 5_000, hookTimeout: 10_000, sequence: { groupOrder: 1 } } },
      { extends: true, test: { name: "postgres-integration", include: postgresIntegration,
        // Functional DB contracts include fresh WASM startup/migrations; their
        // bounded fixture allowance does not change SQL or explicit case limits.
        testTimeout: 30_000, hookTimeout: 30_000, fileParallelism: false, sequence: { groupOrder: 2 } } },
    ],
  },
});
