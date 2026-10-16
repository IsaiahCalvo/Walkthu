// SPDX-License-Identifier: MIT
import type {OriginalFlowAssetAvailability} from "../../../modules/walkthu-vio-assets/original-flow";
import {ARTIFACTS} from "../../../../../experiments/original-flow-native-runtime/pins.mjs";
export function hasOriginalFlowAssetCapability(value:OriginalFlowAssetAvailability):boolean {
 return value.status==="available"&&value.assetsVerified===true&&value.runtimeProtocol==="walkthu-original-flow-native-worker-assets/v1"&&value.frontendSha256===ARTIFACTS.frontend.sha256&&value.backendSha256===ARTIFACTS.backend.sha256;
}
