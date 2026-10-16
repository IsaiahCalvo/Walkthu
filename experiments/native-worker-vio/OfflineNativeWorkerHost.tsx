import type { BasaltConditionalCandidate } from '../../packages/shared/src/indoor/basalt-provider-state';
import { useEffect, useMemo, useState } from 'react';
import { getVioAssetFactory } from '../../apps/mobile/modules/walkthu-vio-assets';
import type { VioAssetLease } from '../../apps/mobile/modules/walkthu-vio-assets';
import { useNativeWorkerProcessor } from './NativeWorkerHost';
import { createDeveloperFrameProfile } from './developer-profile';
import type { NativeCaptureFrame } from '../../apps/mobile/src/features/capture/indoor-capture-controller';
import type { NativeWorkerState, NativeWorkerSourceEvidence } from './processor.mjs';
let owners=0;
/** Offline APK assets only, default-off. Root app keeps its existing feature-only processor as fallback. */
export function useOfflineNativeWorkerProcessor(options:{enabled:boolean;onState?(state:NativeWorkerState):void;onCandidate?(candidate:BasaltConditionalCandidate|null,source:NativeWorkerSourceEvidence|null):void}) {
 const [lease,setLease]=useState<VioAssetLease|null>(null);
 const owner=useMemo(()=>{if(++owners>Number.MAX_SAFE_INTEGER)throw new Error('native-asset-owner-overflow');return'native-vio-assets-'+owners;},[options.enabled]);
 useEffect(()=>{
  let live=true;setLease(null);
  if(!options.enabled)return;
  let factory:ReturnType<typeof getVioAssetFactory>;
  try{factory=getVioAssetFactory();}catch{factory=null;}
  const unavailable=(reason:string):VioAssetLease=>({status:'unavailable',reason,owner,origin:null,manifestSha256:null,algorithmConfigText:null,assetsVerified:false,nativeQualified:false,metricPose:null});
  if(!factory){setLease(unavailable('native-offline-assets-module-unavailable'));return;}
  void factory.start(owner).then(value=>{
   if(!live){void factory?.stop(owner).catch(()=>{});return;}
   if(value.owner!==owner||value.status!=='available'||value.assetsVerified!==true||typeof value.origin!=='string'||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(value.origin)||typeof value.manifestSha256!=='string'||!/^[0-9a-f]{64}$/.test(value.manifestSha256)||typeof value.algorithmConfigText!=='string'||value.algorithmConfigText.length>65536||value.nativeQualified!==false||value.metricPose!==null){setLease(unavailable(value.reason||'verified-native-assets-unavailable'));return;}
   setLease(value);
  },()=>{if(live)setLease(unavailable('native-offline-assets-start-failed'));});
  return()=>{live=false;void factory?.stop(owner).catch(()=>{});};
 },[options.enabled,owner]);
 const enabled=options.enabled&&lease?.owner===owner&&lease.status==='available'&&lease.assetsVerified;
 const configText=lease?.algorithmConfigText??'';
 const deriveProfile=useMemo(()=>(frame:NativeCaptureFrame,context:string)=>createDeveloperFrameProfile({enabled:true,frame,worldEpoch:context,configText}),[configText]);
 const runtime=useNativeWorkerProcessor({enabled:!!enabled,assetOrigin:lease?.origin??'http://127.0.0.1',deriveProfile,onState:options.onState,onCandidate:options.onCandidate});
 return {...runtime,availability:lease,experimentalModel:'developer-camera2-back-facing-sensor-orientation-prior/v1' as const};
}
