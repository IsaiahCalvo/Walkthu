import {fileURLToPath} from "node:url";
import {defineConfig} from "vitest/config";
export default defineConfig({esbuild:{jsx:"automatic"},test:{environment:"jsdom",include:[fileURLToPath(new URL("./*.test.tsx",import.meta.url))],maxWorkers:1,minWorkers:1,testTimeout:10000,restoreMocks:true}});
