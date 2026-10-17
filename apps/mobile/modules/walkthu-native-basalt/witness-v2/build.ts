// SPDX-License-Identifier: MIT
import type {NativeWitnessV2Admission} from "./protocol";
export type PackagedNativeWitnessV2Build=Readonly<{protocol:"walkthu-packaged-native-basalt-witness/v2";artifact:NativeWitnessV2Admission;
 algorithmConfigText:string;processingImplementationSha256:string;manifestSha256:string}>;
/** Build-owned exact admission only, never inferred from a caller or diagnostic.
 * The NDK artifact exists; actual Android runtime witness is not yet available. */
export function getPackagedNativeWitnessV2Build():PackagedNativeWitnessV2Build|null{return null;}
export function getPackagedNativeWitnessV2Admission():NativeWitnessV2Admission|null{return getPackagedNativeWitnessV2Build()?.artifact??null;}
