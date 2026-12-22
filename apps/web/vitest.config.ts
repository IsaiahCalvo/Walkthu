import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
import { oneDismissRulesPlugin } from "./scripts/vite-one-dismiss-rules.mjs";

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  // As vite.config.ts.
  plugins: [oneDismissRulesPlugin(r("."))],
  resolve: {
    alias: {
      "@": r("./src"),
      "next/navigation": r("./src/lib/web-runtime/navigation.tsx"),
      "next/link": r("./src/lib/web-runtime/link.tsx"),
      "next/dynamic": r("./src/lib/web-runtime/dynamic.tsx"),
      "next/headers": r("./src/lib/web-runtime/headers.ts"),
      "next/server": r("./src/lib/web-runtime/server.ts"),
      "next/cache": r("./src/lib/web-runtime/cache.ts"),
      next: r("./src/lib/web-runtime/types.ts"),
      "server-only": r("./src/test/server-only.ts"),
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
