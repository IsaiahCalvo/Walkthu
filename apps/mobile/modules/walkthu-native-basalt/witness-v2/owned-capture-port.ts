// SPDX-License-Identifier: MIT
import type {IndoorCaptureProcessor,NativeCaptureFrame,NativeImuBatch} from "../../../src/features/capture/indoor-capture-controller";
import type {createNativeAuxiliarySource,NativeAuxiliarySourceScope} from "../../../src/features/capture/native-auxiliary-source";
export type WitnessCaptureOwner=Readonly<{live:boolean;retired:boolean;auxiliary:ReturnType<typeof createNativeAuxiliarySource>|null}>;

/** Pure construction, event-only mutable acquisition. No owner lookup, resource
 * acquisition or subscription occurs while React derives this port. Once an
 * event acquires an owner, this port cannot switch to a replacement lifetime. */
export function createWitnessCapturePort<Owner extends WitnessCaptureOwner>(options:Readonly<{
 source:IndoorCaptureProcessor|undefined;currentOwner():Owner|null;retire(owner:Owner):void;
}>){
 const source=options.source;let acquired:Owner|null=null;
 function current(owner:Owner|null):owner is Owner{return owner!==null&&owner.live&&!owner.retired&&options.currentOwner()===owner;}
 function bind():Owner{const owner=acquired??options.currentOwner();if(!current(owner))throw Error("native-session-retired");acquired=owner;return owner;}
 const processor:IndoorCaptureProcessor|undefined=source?{
  processFrame(frame:NativeCaptureFrame){bind();return source.processFrame(frame);},
  processImu(batch:NativeImuBatch){bind();return source.processImu?.(batch);},
  processAuxiliary(batch){if(current(acquired))acquired.auxiliary?.processAuxiliary(batch);},
  reset(){if(acquired)options.retire(acquired);},
 }:undefined;
 return Object.freeze({processor,sourceScope(scope:NativeAuxiliarySourceScope){
  if(!source)return;
  // An inactive setup or old inactive cleanup cannot acquire a new lifetime.
  const owner=scope.active?(acquired??options.currentOwner()):acquired;
  if(current(owner)){if(scope.active)bind();owner.auxiliary?.scope(scope);}
 }});
}
