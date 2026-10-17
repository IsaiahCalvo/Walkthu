import {fileURLToPath} from "node:url";
import {defineConfig} from "vitest/config";
export default defineConfig({test:{environment:"node",include:[fileURLToPath(new URL("./*.test.ts",import.meta.url))],maxWorkers:1,minWorkers:1,testTimeout:10000,restoreMocks:true}});
