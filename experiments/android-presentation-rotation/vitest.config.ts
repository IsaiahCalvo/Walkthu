import {defineConfig} from 'vitest/config';
export default defineConfig({test:{environment:'node',maxWorkers:1,include:[
 'apps/mobile/src/features/capture/indoor-capture-controller.test.ts',
 'experiments/android-presentation-rotation/profile.test.ts',
 'packages/shared/src/indoor/android-camera-calibration-prior.test.ts',
]}});
