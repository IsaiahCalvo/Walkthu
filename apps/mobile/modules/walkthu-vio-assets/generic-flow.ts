// SPDX-License-Identifier: MIT
import {Platform} from 'react-native';
import {requireOptionalNativeModule} from 'expo-modules-core';
export type GenericFlowAssetAvailability=Readonly<{status:'available'|'unavailable'|'failed';reason:string;owner:string;origin:string|null;manifestSha256:string|null;algorithmConfigText:string|null;assetsVerified:boolean;runtimeProtocol:'walkthu-generic-original-flow-native-worker-assets/v1';frontendSha256:string|null;backendSha256:string|null;backendHostSha256:string|null;softwareQualificationReceiptSha256:string|null;numericalParity:'failed';geometricVerification:null;nativeQualified:false;metricPose:null}>;
export type GenericFlowAssetFactory=Readonly<{inspect():Promise<GenericFlowAssetAvailability>;start(owner:string):Promise<GenericFlowAssetAvailability>;stop(owner:string):Promise<unknown>}>;
export function getGenericFlowAssetFactory():GenericFlowAssetFactory|null {
 if(Platform.OS!=='android')return null;
 return requireOptionalNativeModule<GenericFlowAssetFactory>('WalkthuGenericFlowAssets');
}
/** Exact new packaged code capability, never current camera model/hardware proof. */
export async function probeGenericFlowAssetCapability():Promise<GenericFlowAssetAvailability>{
 const unavailable=(reason:string):GenericFlowAssetAvailability=>({status:'unavailable',reason,owner:'inspect-only',origin:null,manifestSha256:null,algorithmConfigText:null,assetsVerified:false,runtimeProtocol:'walkthu-generic-original-flow-native-worker-assets/v1',frontendSha256:null,backendSha256:null,backendHostSha256:null,softwareQualificationReceiptSha256:null,numericalParity:'failed',geometricVerification:null,nativeQualified:false,metricPose:null});
 try{const v=await getGenericFlowAssetFactory()?.inspect();
  if(!v||v.status!=='available'||v.assetsVerified!==true||v.runtimeProtocol!=='walkthu-generic-original-flow-native-worker-assets/v1'||v.frontendSha256!=='fd7751a110df17204dc2b1e346b93679c679a2f0770aa9417bf12df2d1f74bd9'||v.backendSha256!=='321a2dda7d3accfa06e06e4c02e5b400b9edf57ef6d264cb9db70f2ba5e54516'||v.backendHostSha256!=='dc47a7674c5568e907a3eac73933000a588c2afdf8c52434e7a1b1f80e3102b8'||v.softwareQualificationReceiptSha256!=='594bfb099ab3881fbc09fbf5300bd3fcb70e39cbe050c04d17ea07e61e9fe3c3'||typeof v.manifestSha256!=='string'||! /^[0-9a-f]{64}$/.test(v.manifestSha256)||v.numericalParity!=='failed'||v.geometricVerification!==null||v.nativeQualified!==false||v.metricPose!==null)return unavailable('generic-flow-assets-not-verified');return v;
 }catch{return unavailable('generic-flow-native-assets-unavailable');}
}
