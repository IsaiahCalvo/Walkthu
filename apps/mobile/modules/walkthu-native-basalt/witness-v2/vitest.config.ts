import {fileURLToPath} from "node:url";
import {defineConfig} from "vitest/config";
export default defineConfig({test:{environment:"node",include:[fileURLToPath(new URL("./witness.test.ts",import.meta.url)),fileURLToPath(new URL("./viewer.test.ts",import.meta.url))],maxWorkers:1,testTimeout:10000,restoreMocks:true}});
