// SPDX-License-Identifier: MIT
import type {NativeSourceEvent} from "./native-provider-protocol";
import {nativeV2ViewerEvidence} from "../../../../../mobile/modules/walkthu-native-basalt/witness-v2/viewer-contract";
import {getPackagedNativeWitnessV2Admission} from "../../../../../mobile/modules/walkthu-native-basalt/witness-v2/build";
/** Separately branded native CABI2 source. A build without genuine Android runtime
 * admission remains unavailable; no GNU/WASI/source-diagnostic fallback exists. */
export function nativeBasaltV2ViewerEvidence(event:NativeSourceEvent,diagnostic:Record<string,unknown>|null,sessionEpoch:string){
 return nativeV2ViewerEvidence(event,diagnostic,sessionEpoch,getPackagedNativeWitnessV2Admission());
}
