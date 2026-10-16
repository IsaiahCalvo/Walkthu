import React, { useEffect, useRef, useState } from 'react';
import { getOriginalFlowAssetFactory } from '../../../apps/mobile/modules/walkthu-vio-assets/original-flow';
import type { OriginalFlowAssetAvailability } from '../../../apps/mobile/modules/walkthu-vio-assets/original-flow';
import { NativeWorkerHost } from '../../native-worker-vio/NativeWorkerHost';
import { createOriginalFlowNativeSource } from '../../../apps/mobile/src/features/capture/original-flow-native-source';
import type { OriginalFlowNativeProcessor, OriginalFlowNativeState, OriginalFlowSourceEvidence } from '../../original-flow-native-runtime/controller.mjs';
import type { BasaltConditionalCandidate } from '../rolling/provider';
import { createOriginalFlowBridgeBinding, createNativeFlowBridgeFactory } from './bridge-factory.mjs';
import type { OriginalFlowBridgeBinding } from './bridge-factory.mjs';
import {createOriginalFlowHostOwner}from'./owner.mjs';

type OwnedRuntime={context:string;binding:OriginalFlowBridgeBinding;origin:string;processor:OriginalFlowNativeProcessor;close():Promise<{disposed:true;nativeQualified:false}>};
let ordinal=0;
const unavailable=(reason:string,owner:string):OriginalFlowAssetAvailability=>({status:'unavailable',reason,owner,origin:null,manifestSha256:null,algorithmConfigText:null,assetsVerified:false,runtimeProtocol:'walkthu-original-flow-native-worker-assets/v1',frontendSha256:null,backendSha256:null,numericalParity:'failed',geometricVerification:null,nativeQualified:false,metricPose:null});
function verified(value:OriginalFlowAssetAvailability,owner:string):value is OriginalFlowAssetAvailability&{origin:string;algorithmConfigText:string}{
 return value.owner===owner&&value.status==='available'&&value.assetsVerified===true&&typeof value.origin==='string'&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(value.origin)&&typeof value.algorithmConfigText==='string'&&value.algorithmConfigText.length<=65536&&typeof value.manifestSha256==='string'&&/^[a-f0-9]{64}$/.test(value.manifestSha256)&&value.runtimeProtocol==='walkthu-original-flow-native-worker-assets/v1'&&value.frontendSha256==='fd7751a110df17204dc2b1e346b93679c679a2f0770aa9417bf12df2d1f74bd9'&&value.backendSha256==='659bc07edfef93fc786cd1c6314c1374b0053ae24c8fc8f88aaf70b23b63e701'&&value.numericalParity==='failed'&&value.geometricVerification===null&&value.nativeQualified===false&&value.metricPose===null;
}
/** Default-off new variant only. No old bundle fallback or automatic fresh world after loss. */
export function useOfflineOriginalFlowNativeSource(options:{enabled:boolean;onState?(state:OriginalFlowNativeState):void;onCandidate?(candidate:BasaltConditionalCandidate|null,source:OriginalFlowSourceEvidence|null):void}){
 const [owner,setOwner]=useState<{context:string;close():Promise<{disposed:true;nativeQualified:false}>}|null>(null);
 const [availability,setAvailability]=useState<OriginalFlowAssetAvailability|null>(null),[runtime,setRuntime]=useState<OwnedRuntime|null>(null),[ready,setReady]=useState<string|null>(null);
 const listeners=useRef({onState:options.onState,onCandidate:options.onCandidate});
 useEffect(()=>{listeners.current={onState:options.onState,onCandidate:options.onCandidate};},[options.onState,options.onCandidate]);
 useEffect(()=>{
  if(!options.enabled)return;
  if(++ordinal>Number.MAX_SAFE_INTEGER)throw Error('original-flow-host-context-overflow');
  const context='original-flow-native-'+ordinal;let live=true,owned:OwnedRuntime|null=null;
  let native:ReturnType<typeof getOriginalFlowAssetFactory>=null;
  try{native=getOriginalFlowAssetFactory();}catch{native=null;}
  if(!native){setAvailability(unavailable('original-flow-native-assets-module-unavailable',context));return;}
  const assetFactory=native;
  const lifetime=createOriginalFlowHostOwner({start:()=>assetFactory.start(context),stop:()=>assetFactory.stop(context),
   create:async(lease:OriginalFlowAssetAvailability)=>{
    if(!verified(lease,context)){setAvailability(unavailable(lease.reason||'new-original-flow-assets-not-verified',context));throw Error('new-original-flow-assets-not-verified');}
    if(live)setAvailability(lease);
    const binding=createOriginalFlowBridgeBinding({context,onState:state=>{if(live)setReady(state.phase==='capable'||state.phase==='initializing'||state.phase==='ready'?context:null);}});
    const processor=createOriginalFlowNativeSource({enabled:true,worldEpoch:context,configText:lease.algorithmConfigText,factory:createNativeFlowBridgeFactory(binding),maxFeatureCount:512,onState:state=>{if(live)listeners.current.onState?.(state);},onCandidate:(candidate,source)=>{if(live)listeners.current.onCandidate?.(candidate,source);}});
    if(!processor){binding.close('original-flow-processor-unavailable');throw Error('original-flow-processor-unavailable');}
    owned={context,binding,origin:lease.origin,processor,async close(){try{const result=await processor.close();if(result.disposed!==true)throw Error('original-flow-processor-disposal-unconfirmed');return{disposed:true,nativeQualified:false};}finally{binding.close('original-flow-owner-retired');}}};return owned;
   },onReady:(value:OwnedRuntime)=>{if(live)setRuntime(value);}});
  setOwner({context,close:()=>{setReady(null);return lifetime.close();}});
  void lifetime.begin().catch(()=>{if(live)setAvailability(unavailable('original-flow-native-assets-start-failed',context));void lifetime.close().catch(()=>undefined);});
  return()=>{live=false;void lifetime.close().finally(()=>{setRuntime(current=>current?.context===context?null:current);setOwner(current=>current?.context===context?null:current);}).catch(()=>undefined);};
 },[options.enabled]);
 return{processor:options.enabled&&runtime&&ready===runtime.context?runtime.processor:undefined,
  host:runtime?<NativeWorkerHost key={runtime.context} binding={runtime.binding} origin={runtime.origin}/>:null,
  availability,close:()=>owner?.close()??Promise.resolve({disposed:true as const,nativeQualified:false as const})};
}
