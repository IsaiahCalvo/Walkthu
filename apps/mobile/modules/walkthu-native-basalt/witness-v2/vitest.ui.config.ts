import {fileURLToPath} from "node:url";
import {defineConfig} from "vitest/config";
export default defineConfig({test:{environment:"jsdom",include:[fileURLToPath(new URL("./NativeBasaltWitnessIndoorSession.test.tsx",import.meta.url)),fileURLToPath(new URL("../../../src/features/capture/NativeTrackingProvider.test.ts",import.meta.url))],maxWorkers:1,testTimeout:10000,restoreMocks:true}});
