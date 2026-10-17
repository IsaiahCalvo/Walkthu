import {fileURLToPath} from "node:url";
import {defineConfig} from "vitest/config";
export default defineConfig({test:{environment:"jsdom",include:[fileURLToPath(new URL("./hook-cleanup.test.tsx",import.meta.url))],maxWorkers:1,testTimeout:10000,restoreMocks:true}});
