import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const phone = root + "packages/shared/src/indoor/phone-lab.ts";
const baseline = process.env.WALKTHU_SIGNAL_BASELINE_PHONE;
export default defineConfig({
  root, envDir: false,
  cacheDir: "/dev/shm/walkthu-accessible-signal-vitest-cache-20261018-a",
  plugins: baseline ? [{ name: "explicit-old-phone-lab-missing-exact-input", enforce: "pre",
    transform(_code, id) { return id.split("?")[0] === phone ? { code: readFileSync(baseline, "utf8"), map: null } : null; },
  }] : [],
  test: { environment: "node", include: ["packages/shared/src/indoor/phone-lab-activity-time-bin.test.ts"],
    reporters: ["default", "json"], outputFile: process.env.WALKTHU_SIGNAL_REPORT,
    maxWorkers: 1, fileParallelism: false, pool: "forks", watch: false,
    testTimeout: 10000, hookTimeout: 10000 },
});
