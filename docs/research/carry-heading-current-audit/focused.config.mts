import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

const repository = fileURLToPath(new URL("../../../", import.meta.url));
const panel = repository + "apps/web/src/components/viewer/indoor-tracking/indoor-tracking-panel.tsx";
const baseline = process.env.CARRY_HEADING_BASELINE_PANEL;

export default defineConfig({
  root: repository + "apps/web",
  cacheDir: "/tmp/walkthu-carry-heading-auxiliary-test-cache-v1",
  plugins: baseline ? [{
    name: "explicit-pinned-old-panel-regression",
    enforce: "pre",
    transform(_code, id) {
      return id.split("?")[0] === panel ? { code: readFileSync(baseline, "utf8"), map: null } : null;
    },
  }] : [],
  resolve: { alias: { "@": repository + "apps/web/src", "@walkthrough/shared": repository + "packages/shared/src/index.ts" } },
  test: {
    environment: "node", environmentOptions: { jsdom: { url: "http://localhost" } },
    setupFiles: [repository + "apps/web/src/test/web-storage.ts"],
    include: ["src/components/viewer/indoor-tracking/indoor-tracking-panel.test.tsx"],
    maxWorkers: 1, fileParallelism: false, pool: "forks", testTimeout: 10000, hookTimeout: 10000, watch: false,
  },
});
