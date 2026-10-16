// SPDX-License-Identifier: MIT
import {defineConfig} from 'vitest/config';
import {fileURLToPath} from 'node:url';
export default defineConfig({resolve:{alias:{'@walkthrough/shared':fileURLToPath(new URL('../../packages/shared/src/index.ts',import.meta.url)),'@':fileURLToPath(new URL('../../apps/web/src',import.meta.url))}},test:{environment:'node',include:[
'experiments/native-auxiliary-adapter/adapter.test.ts',
'experiments/native-auxiliary-adapter/transport.test.ts',
'apps/web/src/components/viewer/indoor-tracking/native-auxiliary-decoder.test.ts',
'apps/web/src/components/viewer/indoor-tracking/native-provider-panel.test.tsx',
'apps/mobile/src/features/capture/native-auxiliary-*.test.ts',
'apps/mobile/src/features/capture/OriginalFlowIndoorSession.test.ts',
'apps/mobile/src/features/capture/IndoorCaptureSession.metadata.test.ts',
'apps/mobile/src/features/capture/NativeTrackingProvider.test.ts',
'apps/mobile/src/features/capture/NativeViewerHost.test.ts',
'apps/mobile/src/features/capture/NativeViewerHostBridge.test.ts',
'apps/web/src/components/viewer/indoor-tracking/native-provider.test.ts'
],maxWorkers:1,fileParallelism:false,testTimeout:5000,hookTimeout:10000,restoreMocks:true}});
