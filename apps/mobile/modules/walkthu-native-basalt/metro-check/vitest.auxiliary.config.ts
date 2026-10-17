import {fileURLToPath} from "node:url";
import {defineConfig} from "vitest/config";
export default defineConfig({test:{environment:"jsdom",include:[fileURLToPath(new URL("../../../src/features/capture/native-basalt-witness-auxiliary.test.ts",import.meta.url)),fileURLToPath(new URL("../../../src/features/capture/NativeTrackingProvider.test.ts",import.meta.url)),fileURLToPath(new URL("../../../src/features/capture/native-basalt-witness-owned-port.test.ts",import.meta.url))],testNamePattern:"^auxiliary |^forwards auxiliary only",maxWorkers:1,testTimeout:10000,restoreMocks:true}});
