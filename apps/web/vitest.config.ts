import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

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
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
  },
});
