// MIT. Verified local assets and actual current NativeProfile only; no calibration fallback.
import {installNativeFlowWorker} from './runtime.mjs';
import {ARTIFACTS} from './contract.mjs';
import {createGenericOriginalFlowNativeFactory} from '../factory.mjs';
import {BasaltFrontendClient} from '../../basalt-frontend-pipeline/wasi/client.mjs';
globalThis.WalkthuBasaltFrontendClient=BasaltFrontendClient;
installNativeFlowWorker(self,{artifacts:ARTIFACTS,createFactory:options=>createGenericOriginalFlowNativeFactory({...options,frontendHost:self.WalkthuBasaltFrontendHost})});
