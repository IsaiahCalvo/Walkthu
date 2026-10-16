// SPDX-License-Identifier: MIT
import {defineConfig} from 'vitest/config';
import {fileURLToPath} from 'node:url';
export default defineConfig({resolve:{alias:{'@walkthrough/shared':fileURLToPath(new URL('../../packages/shared/src/index.ts',import.meta.url))}},test:{environment:'node',include:['experiments/native-auxiliary-adapter/adapter.test.ts'],maxWorkers:1,fileParallelism:false,testTimeout:5000,hookTimeout:10000,restoreMocks:true}});
