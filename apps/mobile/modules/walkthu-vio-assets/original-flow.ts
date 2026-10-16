import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
export type OriginalFlowAssetAvailability = Readonly<{
 status:'available'|'unavailable'|'failed'; reason:string; owner:string;
 origin:string|null; manifestSha256:string|null; algorithmConfigText:string|null;
 assetsVerified:boolean; runtimeProtocol:'walkthu-original-flow-native-worker-assets/v1';
 frontendSha256:string|null; backendSha256:string|null;
 numericalParity:'failed'; geometricVerification:null; nativeQualified:false; metricPose:null;
}>;
export type OriginalFlowAssetFactory = Readonly<{
 inspect():Promise<OriginalFlowAssetAvailability>;
 start(owner:string):Promise<OriginalFlowAssetAvailability>;
 stop(owner:string):Promise<unknown>;
}>;
/** Optional new asset variant only. Import/lookup starts no socket, sensor or permission. */
export function getOriginalFlowAssetFactory():OriginalFlowAssetFactory|null {
 if(Platform.OS!=='android')return null;
 return requireOptionalNativeModule<OriginalFlowAssetFactory>('WalkthuOriginalFlowAssets');
}
/** No camera or socket: native inspect verifies only the new packaged variant. */
export async function probeOriginalFlowAssetCapability():Promise<OriginalFlowAssetAvailability> {
 const unavailable=(reason:string):OriginalFlowAssetAvailability=>({status:'unavailable',reason,owner:'inspect-only',origin:null,manifestSha256:null,algorithmConfigText:null,assetsVerified:false,runtimeProtocol:'walkthu-original-flow-native-worker-assets/v1',frontendSha256:null,backendSha256:null,numericalParity:'failed',geometricVerification:null,nativeQualified:false,metricPose:null});
 try{const value=await getOriginalFlowAssetFactory()?.inspect();
  if(!value)return unavailable('original-flow-native-assets-module-unavailable');
  if(value.status!=='available'||value.assetsVerified!==true||value.runtimeProtocol!=='walkthu-original-flow-native-worker-assets/v1'||value.frontendSha256!=='fd7751a110df17204dc2b1e346b93679c679a2f0770aa9417bf12df2d1f74bd9'||value.backendSha256!=='659bc07edfef93fc786cd1c6314c1374b0053ae24c8fc8f88aaf70b23b63e701'||typeof value.manifestSha256!=='string'||! /^[0-9a-f]{64}$/.test(value.manifestSha256)||value.numericalParity!=='failed'||value.geometricVerification!==null||value.nativeQualified!==false||value.metricPose!==null)return unavailable('new-original-flow-variant-not-verified');
  return value;
 }
 catch{return unavailable('original-flow-native-assets-inspection-failed');}
}
