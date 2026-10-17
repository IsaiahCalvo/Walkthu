// SPDX-License-Identifier: MIT
import {getOptionalNativeBasalt,NATIVE_BASALT_PROTOCOL} from "../index";
import {hash,inspectNativeAdmission} from "../native-context";
import {getPackagedNativeBasaltBuild} from "./packaged-native-build";
export type NativeBasaltCapability=Readonly<{status:"available"|"unavailable";positionAvailable:false}>;
/** Inspection reserves no native owner and neither binds the Service nor loads ELF. */
export async function probeNativeBasaltCapability():Promise<NativeBasaltCapability>{
 try{
  const build=getPackagedNativeBasaltBuild();
  if(!build)return {status:"unavailable",positionAvailable:false};
  hash(build.manifestSha256);hash(build.processingImplementationSha256);
  if(build.protocol!=="walkthu-packaged-android-native-basalt/v1"||build.algorithmConfigText.length>65536)throw Error("packaged-native-manifest-invalid");
  const port=getOptionalNativeBasalt();
  if(!port)return {status:"unavailable",positionAvailable:false};
  const inspected=await port.inspect();
  if(inspected.protocol!==NATIVE_BASALT_PROTOCOL)throw Error("native-owner-protocol");
  inspectNativeAdmission(inspected,build.artifact);
  return {status:"available",positionAvailable:false};
 }catch{return {status:"unavailable",positionAvailable:false};}
}
