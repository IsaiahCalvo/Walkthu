/** Analytic source fixtures only. Receipt numbers establish order, never frame rate/physics. */
import {CONFIG,scene,frame} from '../ordinal-monocular-vo/fixtures.mjs';
export {scene};
export const STREAM_CONFIG=Object.freeze({...CONFIG,featureLineageContract:'monotonic-mint/v1'});
export function packet(modelKey,features,sequence=1,ordinal=sequence-1) {
  return {...frame(modelKey,features,sequence,ordinal),skippedReadAttempts:sequence===1?ordinal:0,
    receipt:{id:'expo-js-performance',epoch:CONFIG.epoch,unit:'ms',semantics:'receipt-only',
      beforeMs:sequence-1,afterMs:sequence-1+.01}};
}
export function withIds(features,offset) {return features.map(f=>({id:f.id+offset,point:[...f.point]}));}
