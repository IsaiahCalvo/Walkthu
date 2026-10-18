import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
const repository = fileURLToPath(new URL("../../../../../../../../", import.meta.url));
export default defineConfig({
  root: repository + "apps/web", cacheDir: "/tmp/browser-gauge-vitest-cache-availability-v1",
  resolve: { alias: { "@": repository + "apps/web/src", "@walkthrough/shared": repository + "packages/shared/src/index.ts" } },
  test: { environment: "node", environmentOptions: {jsdom:{url:"http://localhost"}}, setupFiles: [repository+"apps/web/src/test/web-storage.ts"],
    include: ["src/components/viewer/indoor-tracking/browser-gauge/controller.test.ts", "src/components/viewer/indoor-tracking/browser-gauge/panel.test.tsx", "src/components/viewer/indoor-tracking/browser-gauge/capture-contract.test.ts"],
    maxWorkers:1, fileParallelism:false, pool:"forks", testTimeout:10000, hookTimeout:10000, watch:false },
});
