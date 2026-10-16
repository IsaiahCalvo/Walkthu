import {defineConfig} from "vitest/config";
export default defineConfig({test:{environment:"node",include:["experiments/original-flow-mount-audit/*.test.ts"],maxWorkers:1,fileParallelism:false,testTimeout:5000,hookTimeout:10000}});
