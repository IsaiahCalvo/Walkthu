// SPDX-License-Identifier: MIT
import {useEffect,useId,useLayoutEffect,useRef,useState} from "react";
import type {IndoorTrackingEvent} from "@walkthrough/shared";
import type {IndoorCaptureProcessor} from "../../../src/features/capture/indoor-capture-controller";
import {createDeveloperFrameProfile} from "../../../../../experiments/native-worker-vio/developer-profile";
import {hash} from "../native-context";
import {createNativeWitnessV2Capture} from "./capture";
import {createNativeWitnessV2ViewerSource} from "./viewer-source";
import {getOptionalNativeWitnessV2} from "./optional";
import {getPackagedNativeWitnessV2Build} from "./build";
import {inspectV2Admission} from "./context";
import type {NativeWitnessV2Port,WitnessV2Close} from "./session";
export type NativeWitnessV2Runtime=Readonly<{status:"checking"|"unavailable"|"ready"|"failed";processor?:IndoorCaptureProcessor;close():Promise<WitnessV2Close>}>;
const noAttempt=():WitnessV2Close=>({disposed:true,nativeDestroyed:false,binderDeathObserved:false,processExitObserved:false,reason:"native-v2-no-create-attempted"});
/** All lookup, subscriptions and source ownership are effect-installed. No technical
 * model hashes/calibration are requested from the user or invented from public rigs. */
export function useNativeWitnessV2Source(options:Readonly<{enabled:boolean;onEvent(event:IndoorTrackingEvent,diagnostic:unknown):void}>):NativeWitnessV2Runtime{
 const id=useId(),sequence=useRef(0),latest=useRef(options);
 useLayoutEffect(()=>{latest.current=options;},[options]);
 const [runtime,setRuntime]=useState<NativeWitnessV2Runtime>({status:"checking",close:()=>Promise.resolve(noAttempt())});
 useEffect(()=>{
  const owner:{live:boolean;closed:boolean;port:NativeWitnessV2Port|null;source:ReturnType<typeof createNativeWitnessV2Capture>|null;emitter:ReturnType<typeof createNativeWitnessV2ViewerSource>|null;closing:Promise<WitnessV2Close>|null}={live:true,closed:false,port:null,source:null,emitter:null,closing:null};
  const epoch="native-v2-effect-"+id+"-"+(++sequence.current);
  function retire(reason:string){try{owner.emitter?.retire(reason);}catch{/* A presentation consumer cannot prevent native cancellation/cleanup. */}}
  function close():Promise<WitnessV2Close>{if(owner.closing)return owner.closing;owner.closed=true;
   // Initiate exact-source cleanup before an optional presentation callback.
   try{owner.closing=owner.source?owner.source.close():Promise.resolve().then(()=>{owner.port?.withdraw();return noAttempt();});}
   catch{try{owner.port?.withdraw();}catch{}owner.closing=Promise.resolve({disposed:false,nativeDestroyed:false,binderDeathObserved:false,processExitObserved:false,reason:"native-v2-close-delivery-unknown"});}
   retire("native-v2-effect-retired");return owner.closing;}
  function publish(status:NativeWitnessV2Runtime["status"]){if(owner.live&&!owner.closed)setRuntime({status,close,...(status==="ready"&&owner.source?{processor:owner.source.processor}:{})});}
  void Promise.resolve().then(async()=>{
   if(!options.enabled||!owner.live||owner.closed){publish("unavailable");return;}
   const build=getPackagedNativeWitnessV2Build();if(!build){publish("unavailable");return;}
   if(build.protocol!=="walkthu-packaged-native-basalt-witness/v2"||build.algorithmConfigText.length>65536)throw Error("native-v2-packaged-build");hash(build.manifestSha256);hash(build.processingImplementationSha256);
   const port=getOptionalNativeWitnessV2();owner.port=port;if(!port){publish("unavailable");return;}
   const inspected=await port.inspect();if(!owner.live||owner.closed){await close();return;}inspectV2Admission(inspected,build.artifact);
   owner.emitter=createNativeWitnessV2ViewerSource({epoch,admission:build.artifact,nowMs:()=>performance.now(),onEvent(event,diagnostic){if(owner.live)latest.current.onEvent(event,diagnostic);}});
   owner.source=createNativeWitnessV2Capture({port,admission:build.artifact,processingImplementationSha256:build.processingImplementationSha256,
    deriveProfile:frame=>createDeveloperFrameProfile({enabled:true,frame,worldEpoch:epoch,configText:build.algorithmConfigText}),allowUnmeasuredExperimentalModel:true,allowConfiguredGravityZUpAssumption:true,
    onState(value){if(!owner.live||owner.closed)return;if(value.phase==="failed"){retire(value.reason);publish("failed");}},
    onCandidate(candidate,evidence){if(owner.live&&!owner.closed)owner.emitter?.accept(candidate,evidence);},
   });
   if(!owner.live||owner.closed){await close();return;}publish("ready");
  }).catch(()=>{if(owner.live&&!owner.closed)publish("unavailable");void close().catch(()=>{});});
  return()=>{try{void close().catch(()=>{});}finally{owner.live=false;}};
 },[id,options.enabled]);
 return runtime;
}
export async function probeNativeWitnessV2Capability():Promise<Readonly<{status:"available"|"unavailable"}>>{
 const build=getPackagedNativeWitnessV2Build();if(!build)return {status:"unavailable"};
 let port:NativeWitnessV2Port|null=null;
 try{port=getOptionalNativeWitnessV2();if(!port)return {status:"unavailable"};inspectV2Admission(await port.inspect(),build.artifact);return {status:"available"};}
 catch{return {status:"unavailable"};}finally{try{port?.withdraw();}catch{}}
}
