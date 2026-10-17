import {fileURLToPath} from "node:url";
import {defineConfig} from "vitest/config";
export default defineConfig({test:{environment:"jsdom",include:[fileURLToPath(new URL("../ui/NativeBasaltIndoorSession.test.tsx",import.meta.url)),fileURLToPath(new URL("../witness-v2/NativeBasaltWitnessIndoorSession.test.tsx",import.meta.url))],testNamePattern:"ready without processor",maxWorkers:1,testTimeout:10000,restoreMocks:true}});
