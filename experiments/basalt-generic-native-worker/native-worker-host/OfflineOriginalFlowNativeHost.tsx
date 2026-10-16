import React, { useEffect, useRef, useState } from 'react';
import { getGenericFlowAssetFactory } from '../../../apps/mobile/modules/walkthu-vio-assets/generic-flow';
import type { GenericFlowAssetAvailability } from '../../../apps/mobile/modules/walkthu-vio-assets/generic-flow';
import { NativeWorkerHost } from '../../native-worker-vio/NativeWorkerHost';
import { createGenericOriginalFlowNativeSource } from '../native-source';
import type { OriginalFlowNativeProcessor, OriginalFlowNativeState, OriginalFlowSourceEvidence } from '../controller.mjs';
import type { BasaltConditionalCandidate } from '../provider';
import { createOriginalFlowBridgeBinding, createNativeFlowBridgeFactory } from './bridge-factory.mjs';
import type { OriginalFlowBridgeBinding } from './bridge-factory.mjs';
import {createOriginalFlowHostOwner}from'./owner.mjs';

type OwnedRuntime={context:string;binding:OriginalFlowBridgeBinding;origin:string;processor:OriginalFlowNativeProcessor;close():Promise<{disposed:true;nativeQualified:false}>};
let ordinal=0;
const unavailable=(reason:string,owner:string):GenericFlowAssetAvailability=>({status:'unavailable',reason,owner,origin:null,manifestSha256:null,algorithmConfigText:null,assetsVerified:false,runtimeProtocol:'walkthu-generic-original-flow-native-worker-assets/v1',frontendSha256:null,backendSha256:null,numericalParity:'failed',geometricVerification:null,nativeQualified:false,metricPose:null,backendHostSha256:null,softwareQualificationReceiptSha256:null});
function verified(value:GenericFlowAssetAvailability,owner:string):value is GenericFlowAssetAvailability&{origin:string;algorithmConfigText:string}{
 return value.owner===owner&&value.status==='available'&&value.assetsVerified===true&&typeof value.origin==='string'&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(value.origin)&&typeof value.algorithmConfigText==='string'&&value.algorithmConfigText.length<=65536&&typeof value.manifestSha256==='string'&&/^[a-f0-9]{64}$/.test(value.manifestSha256)&&value.runtimeProtocol==='walkthu-generic-original-flow-native-worker-assets/v1'&&value.frontendSha256==='fd7751a110df17204dc2b1e346b93679c679a2f0770aa9417bf12df2d1f74bd9'&&value.backendSha256==='321a2dda7d3accfa06e06e4c02e5b400b9edf57ef6d264cb9db70f2ba5e54516'&&value.numericalParity==='failed'&&value.geometricVerification===null&&value.nativeQualified===false&&value.metricPose===null&&value.backendHostSha256==='dc47a7674c5568e907a3eac73933000a588c2afdf8c52434e7a1b1f80e3102b8'&&value.softwareQualificationReceiptSha256==='594bfb099ab3881fbc09fbf5300bd3fcb70e39cbe050c04d17ea07e61e9fe3c3';
}
/** Default-off new variant only. No old bundle fallback or automatic fresh world after loss. */
export function useOfflineGenericOriginalFlowNativeSource(options:{enabled:boolean;onState?(state:OriginalFlowNativeState):void;onCandidate?(candidate:BasaltConditionalCandidate|null,source:OriginalFlowSourceEvidence|null):void}){
 const owner=useRef<{context:string;close():Promise<{disposed:true;nativeQualified:false}>}|null>(null);
 const [availability,setAvailability]=useState<GenericFlowAssetAvailability|null>(null),[runtime,setRuntime]=useState<OwnedRuntime|null>(null),[ready,setReady]=useState<string|null>(null);
 const listeners=useRef({onState:options.onState,onCandidate:options.onCandidate});
 useEffect(()=>{listeners.current={onState:options.onState,onCandidate:options.onCandidate};},[options.onState,options.onCandidate]);
 useEffect(()=>{
  if(!options.enabled)return;
  if(++ordinal>Number.MAX_SAFE_INTEGER)throw Error('original-flow-host-context-overflow');
  const context='generic-original-flow-native-'+ordinal;let live=true,owned:OwnedRuntime|null=null;
  let native:ReturnType<typeof getGenericFlowAssetFactory>=null;
  const lifetime=createOriginalFlowHostOwner({start:async()=>{
   try{native=getGenericFlowAssetFactory();}catch{native=null;}
   if(!native)throw Error('original-flow-native-assets-module-unavailable');
   return native.start(context);
  },stop:async()=>{if(native){const response=await native.stop(context) as {stopped?:unknown};if(response?.stopped!==true)throw Error('generic-assets-stop-unconfirmed');}},
   create:async(lease:GenericFlowAssetAvailability)=>{
    if(!verified(lease,context)){setAvailability(unavailable(lease.reason||'new-original-flow-assets-not-verified',context));throw Error('new-original-flow-assets-not-verified');}
    if(live)setAvailability(lease);
    const binding=createOriginalFlowBridgeBinding({context,onState:state=>{if(live)setReady(state.phase==='capable'||state.phase==='initializing'||state.phase==='ready'?context:null);}});
    const processor=createGenericOriginalFlowNativeSource({enabled:true,worldEpoch:context,configText:lease.algorithmConfigText,factory:createNativeFlowBridgeFactory(binding),maxFeatureCount:512,onState:state=>{if(live)listeners.current.onState?.(state);},onCandidate:(candidate,source)=>{if(live)listeners.current.onCandidate?.(candidate,source);}});
    if(!processor){binding.close('original-flow-processor-unavailable');throw Error('original-flow-processor-unavailable');}
    owned={context,binding,origin:lease.origin,processor,async close(){try{const result=await processor.close();if(result.disposed!==true)throw Error('original-flow-processor-disposal-unconfirmed');return{disposed:true,nativeQualified:false};}finally{binding.close('original-flow-owner-retired');}}};return owned;
   },onReady:(value:OwnedRuntime)=>{if(live)setRuntime(value);}});
  owner.current={context,close:()=>lifetime.close()};
  void lifetime.begin().catch(()=>{if(live)setAvailability(unavailable('original-flow-native-assets-start-failed',context));void lifetime.close().catch(()=>undefined);});
  return()=>{live=false;void lifetime.close().finally(()=>{setRuntime(current=>current?.context===context?null:current);if(owner.current?.context===context)owner.current=null;}).catch(()=>undefined);};
 },[options.enabled]);
 return{processor:options.enabled&&runtime&&ready===runtime.context?runtime.processor:undefined,
  host:runtime?<NativeWorkerHost key={runtime.context} binding={runtime.binding} origin={runtime.origin}/>:null,
  availability,close:()=>{setReady(null);return owner.current?.close()??Promise.resolve({disposed:true as const,nativeQualified:false as const});}};
}
