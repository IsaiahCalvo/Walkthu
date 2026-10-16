// SPDX-License-Identifier: MIT
import type {NativeAuxiliaryBatch} from '../../apps/mobile/src/features/capture/indoor-capture-controller';
import type {IndoorClockBracket} from '../../packages/shared/src/indoor/clock-bracket';
import type {NativeAuxiliaryReceipt, NativeAuxiliaryResult} from './adapter';
import {createNativeAuxiliaryAdapter} from './adapter';
/** Optional source-only side channel. A synchronous sink must copy/journal immediately.
 * It may not claim durable persistence or use the VIO pose-pull grant. This port never
 * awaits sink work, issues native ACKs, calls a backend, or changes camera/IMU callbacks.
 */
export function createNativeAuxiliaryProcessorPort(options:{
  adapter:ReturnType<typeof createNativeAuxiliaryAdapter>;
  currentReceipt():NativeAuxiliaryReceipt|null;
  currentBracket?():IndoorClockBracket|null;
  publish(result:NativeAuxiliaryResult):undefined;
  failure?(reason:'optional-auxiliary-sink-failed'):void;
}){
  let closed=false;
  return Object.freeze({
    processAuxiliary(batch:NativeAuxiliaryBatch):void{
      if(closed)return;
      try{
        const receipt=options.currentReceipt();if(receipt===null)return;
        const result=options.adapter.accept(batch,receipt,options.currentBracket?.()??null);
        if(closed)return;
        const returned:unknown=options.publish(result);
        if(returned!==undefined){
          // TypeScript rejects async sinks. Still handle a hostile runtime Promise
          // without reading thenable getters or leaving a rejected Promise unhandled.
          try{Promise.prototype.then.call(returned,()=>undefined,()=>undefined);}catch{/* Not a native Promise. */}
          throw Error('synchronous-auxiliary-sink-required');
        }
      }catch{
        closed=true;options.adapter.close();
        // Optional cue/journal errors cannot reject native processor fulfillment,
        // retire VIO or falsely report a successful/durable auxiliary append.
        try{options.failure?.('optional-auxiliary-sink-failed');}catch{/* Optional diagnostics only. */}
      }
    },
    close(){if(closed)return;closed=true;options.adapter.close();},
  });
}
