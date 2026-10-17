// SPDX-License-Identifier: MIT
import type {IndoorCaptureProcessor,NativeCaptureFrame,NativeImuBatch,NativeAuxiliaryBatch} from "../../../src/features/capture/indoor-capture-controller";
import type {createNativeAuxiliarySource,NativeAuxiliarySourceScope} from "../../../src/features/capture/native-auxiliary-source";
export type WitnessCaptureOwner=Readonly<{live:boolean;retired:boolean;auxiliary:ReturnType<typeof createNativeAuxiliarySource>|null}>;

/** Constructor receives only the source. Owner/ref access is explicit at each
 * event boundary, and an acquired port cannot switch lifetime or source. */
export function createWitnessCaptureEventPort<Owner extends WitnessCaptureOwner>(source:IndoorCaptureProcessor|undefined){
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
  sourceScope(scope:NativeAuxiliarySourceScope,currentOwner:Owner|null){
  if(!source||withdrawn)return;
  // An inactive setup or old inactive cleanup cannot acquire a new lifetime.
  const owner=scope.active?(acquired??currentOwner):acquired;
  if(current(owner,currentOwner)){if(scope.active)bind(currentOwner);owner.auxiliary?.scope(scope);}
 }});
}

/** Compatibility adapter for event callers. React construction uses the source-only port. */
export function createWitnessCapturePort<Owner extends WitnessCaptureOwner>(options:Readonly<{
 source:IndoorCaptureProcessor|undefined;currentOwner():Owner|null;retire(owner:Owner):void;
}>){
 const port=createWitnessCaptureEventPort<Owner>(options.source);
 const processor:IndoorCaptureProcessor|undefined=port.available?{
  processFrame:frame=>port.processFrame(frame,options.currentOwner()),
  processImu:batch=>port.processImu(batch,options.currentOwner()),
  processAuxiliary:batch=>port.processAuxiliary(batch,options.currentOwner()),
  reset(){const owner=port.withdraw();if(owner)options.retire(owner);},
 }:undefined;
 return Object.freeze({processor,sourceScope:(scope:NativeAuxiliarySourceScope)=>port.sourceScope(scope,options.currentOwner())});
}
