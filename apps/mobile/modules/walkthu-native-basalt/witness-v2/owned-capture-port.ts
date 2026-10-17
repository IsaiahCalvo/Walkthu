// SPDX-License-Identifier: MIT
import type {IndoorCaptureProcessor,NativeCaptureFrame,NativeImuBatch,NativeAuxiliaryBatch} from "../../../src/features/capture/indoor-capture-controller";
import type {createNativeAuxiliarySource,NativeAuxiliarySourceScope} from "../../../src/features/capture/native-auxiliary-source";
export type WitnessCaptureOwner=Readonly<{live:boolean;retired:boolean;auxiliary:ReturnType<typeof createNativeAuxiliarySource>|null}>;

/** Only the legacy adapter supplies a scope reader; construction never invokes it. */
function createEventPort<Owner extends WitnessCaptureOwner>(source:IndoorCaptureProcessor|undefined,scopeOwner?:()=>Owner|null){
 let acquired:Owner|null=null,withdrawn=false;
 function current(owner:Owner|null,currentOwner:Owner|null):owner is Owner{
  return !withdrawn&&owner!==null&&owner.live&&!owner.retired&&currentOwner===owner;
 }
 function bind(currentOwner:Owner|null):IndoorCaptureProcessor{
  const owner=acquired??currentOwner;
  if(!source||!current(owner,currentOwner))throw Error("native-session-retired");
  acquired=owner;return source;
 }
 return Object.freeze({available:source!==undefined,
  processFrame(frame:NativeCaptureFrame,currentOwner:Owner|null){return bind(currentOwner).processFrame(frame);},
  processImu(batch:NativeImuBatch,currentOwner:Owner|null){return bind(currentOwner).processImu?.(batch);},
  processAuxiliary(batch:NativeAuxiliaryBatch,currentOwner:Owner|null){if(current(acquired,currentOwner))acquired.auxiliary?.processAuxiliary(batch);},
  /** Pre-permission reset cannot acquire/withdraw; acquired withdrawal is once-only. */
  withdraw(){if(!acquired||withdrawn)return null;withdrawn=true;return acquired;},
  sourceScope(scope:NativeAuxiliarySourceScope,currentOwner?:Owner|null){
  if(!source||withdrawn||!scope.active&&!acquired)return;
  // Resolve legacy owner callbacks only when this scope can affect an owned source.
  const atEvent=currentOwner===undefined?(scopeOwner?.()??null):currentOwner;
  // An inactive setup or old inactive cleanup cannot acquire a new lifetime.
  const owner=scope.active?(acquired??atEvent):acquired;
  if(current(owner,atEvent)){if(scope.active)bind(atEvent);owner.auxiliary?.scope(scope);}
 }});
}

/** Source-only construction; owner/ref access stays explicit at each event boundary. */
export function createWitnessCaptureEventPort<Owner extends WitnessCaptureOwner>(source:IndoorCaptureProcessor|undefined){
 return createEventPort<Owner>(source);
}

/** Compatibility adapter for event callers. React construction uses the source-only port. */
export function createWitnessCapturePort<Owner extends WitnessCaptureOwner>(options:Readonly<{
 source:IndoorCaptureProcessor|undefined;currentOwner():Owner|null;retire(owner:Owner):void;
}>){
 const port=createEventPort<Owner>(options.source,()=>options.currentOwner());
 const processor:IndoorCaptureProcessor|undefined=port.available?{
  processFrame:frame=>port.processFrame(frame,options.currentOwner()),
  processImu:batch=>port.processImu(batch,options.currentOwner()),
  processAuxiliary:batch=>port.processAuxiliary(batch,options.currentOwner()),
  reset(){const owner=port.withdraw();if(owner)options.retire(owner);},
 }:undefined;
 return Object.freeze({processor,sourceScope:(scope:NativeAuxiliarySourceScope)=>port.sourceScope(scope)});
}
