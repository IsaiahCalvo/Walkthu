// SPDX-License-Identifier: MIT
import {Platform} from "react-native";
import {requireOptionalNativeModule} from "expo-modules-core";
import {bindNativeBasaltPort,NATIVE_BASALT_PROTOCOL,type NativeOwnedModule} from "../owned-port";
import {NATIVE_BATCH_V2,NATIVE_BATCH_V2_FACADE_SHA256,NATIVE_BATCH_V2_LIBRARY} from "./context";
import type {NativeWitnessV2Port} from "./session";
export const NATIVE_WITNESS_V2_MODULE="WalkthuNativeBasaltWitnessV2" as const;
type Module=NativeOwnedModule&Readonly<{batchRuntimeContract():string;jniFacadeSha256():string;libraryBasename():string}>;
export {getPackagedNativeWitnessV2Admission} from "./build";
/** No Service reservation/load or fallback to ABI1. Explicit native module identity only. */
export function getOptionalNativeWitnessV2():NativeWitnessV2Port|null{
 if(Platform.OS!=="android")return null;
 try{const native=requireOptionalNativeModule<Module>(NATIVE_WITNESS_V2_MODULE);
  if(!native||native.protocol()!==NATIVE_BASALT_PROTOCOL||native.batchRuntimeContract()!==NATIVE_BATCH_V2||native.jniFacadeSha256()!==NATIVE_BATCH_V2_FACADE_SHA256||native.libraryBasename()!==NATIVE_BATCH_V2_LIBRARY)return null;
  return bindNativeBasaltPort(native);
 }catch{return null;}
}
