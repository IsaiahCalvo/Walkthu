// SPDX-License-Identifier: MIT
import {useEffect,useId,useLayoutEffect,useRef,useState} from "react";
import type {IndoorCaptureProcessor} from "../../../src/features/capture/indoor-capture-controller";
import {createDeveloperFrameProfile} from "../../../../../experiments/native-worker-vio/developer-profile";
import {getOptionalNativeBasalt,type NativeBasaltPort} from "../index";
import {createNativeBasaltAsyncCapture,type AsyncNativeState,type NativeCloseEvidence,type NativeSourceOutput} from "../capture-adapter";
import {hash,inspectNativeAdmission} from "../native-context";
import {getPackagedNativeBasaltBuild} from "./packaged-native-build";
type Source=ReturnType<typeof createNativeBasaltAsyncCapture>;
type Owner={live:boolean;closed:boolean;port:NativeBasaltPort|null;source:Source|null;closing:Promise<NativeCloseEvidence>|null};
type Runtime=Readonly<{status:"checking"|"unavailable"|"ready"|"failed"|"closed";processor?:IndoorCaptureProcessor;state:AsyncNativeState|null;close():Promise<NativeCloseEvidence>}>;
const noProcess=():NativeCloseEvidence=>({disposed:true,nativeDestroyed:false,binderDeathObserved:false,processExitObserved:false,reason:"no-native-create-requested"});
const empty:Runtime={status:"checking",state:null,close:()=>Promise.resolve(noProcess())};
/** All native lookup, subscriptions and source ownership are installed in an effect, never render. */
export function useNativeBasaltSource(options:{enabled:boolean;onState?(state:AsyncNativeState):void;onDiagnostic?(output:NativeSourceOutput|null):void}){
 const id=useId(),generation=useRef(0),latest=useRef(options);
 useLayoutEffect(()=>{latest.current=options;},[options]);
 const [runtime,setRuntime]=useState<Runtime>(empty);
 useEffect(()=>{
  const owner:Owner={live:true,closed:false,port:null,source:null,closing:null};
  const world="native-basalt-effect-"+id+"-"+(++generation.current);
  const close=():Promise<NativeCloseEvidence>=>{
   if(owner.closing)return owner.closing;owner.closed=true;
   // Captures this effect's exact source/port. No lookup of a later render's owner.
   const source=owner.source,port=owner.port;
   owner.closing=source?source.close():Promise.resolve().then(()=>{port?.withdraw();return noProcess();});
   return owner.closing;
  };
  const publish=(status:Runtime["status"],state:AsyncNativeState|null=null)=>{
   if(!owner.live||owner.closed)return;
   setRuntime({status,state,close,...(status==="ready"&&owner.source?{processor:owner.source.processor}:{})});
  };
  // Async installation also avoids synchronous state writes in the effect setup.
  void Promise.resolve().then(async()=>{
   if(!options.enabled||!owner.live||owner.closed){if(owner.live)publish("unavailable");return;}
   const build=getPackagedNativeBasaltBuild();
   if(!build){publish("unavailable");return;}
   hash(build.manifestSha256);hash(build.processingImplementationSha256);
   if(build.protocol!=="walkthu-packaged-android-native-basalt/v1"||build.algorithmConfigText.length>65536)throw Error("packaged-native-manifest-invalid");
   const port=getOptionalNativeBasalt();owner.port=port;
   if(!port){publish("unavailable");return;}
   const inspection=await port.inspect();
   if(!owner.live||owner.closed){await close();return;}
   inspectNativeAdmission(inspection,build.artifact);
   owner.source=createNativeBasaltAsyncCapture({port,artifactAdmission:build.artifact,processingImplementationSha256:build.processingImplementationSha256,
    deriveProfile:frame=>createDeveloperFrameProfile({enabled:true,frame,worldEpoch:world,configText:build.algorithmConfigText}),
    onState(state){if(!owner.live||owner.closed)return;publish(state.phase==="failed"?"failed":"ready",state);latest.current.onState?.(state);},
    onDiagnostic(output){if(owner.live&&!owner.closed){try{latest.current.onDiagnostic?.(output);}catch{/* An optional local journal cannot alter native consumption. */}}},
   });
   if(!owner.live||owner.closed){await close();return;}
   publish("ready",owner.source.snapshot());
  }).catch(()=>{if(owner.live&&!owner.closed)publish("unavailable");void close().catch(()=>{});});
  return()=>{owner.live=false;void close().catch(()=>{});};
 },[id,options.enabled]);
 return runtime;
}
