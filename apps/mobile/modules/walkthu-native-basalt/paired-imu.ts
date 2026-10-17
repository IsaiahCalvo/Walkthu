// SPDX-License-Identifier: MIT
import { createImuSynchronizer } from "../../../../experiments/basalt-generic-native-worker/imu.mjs";
import { createImuLossAdmission } from "../../../../experiments/basalt-generic-native-worker/imu-loss-admission.mjs";
import type { NativeProfile } from "../../../../experiments/native-worker-vio/profile.mjs";
import type { NativeImuBatch } from "../../src/features/capture/indoor-capture-controller";
import { exactNs, object, utf8 } from "./native-context";

export type PairedNativeGrid=Readonly<{targetNs:string;availableSourceNs:string;times:readonly string[];
  accelGyro:readonly number[];dependencies:unknown;rawDependencies:unknown}>;
function copyBatch(batch:NativeImuBatch):NativeImuBatch { const text=JSON.stringify(batch);utf8(text,131072);return JSON.parse(text) as NativeImuBatch; }
/** Reuses original interpolation/order/loss numerics unchanged. Does NOT invoke the
 * legacy viewer formatter, whose runtimeBinding fields specifically identify WASM. */
export function createNativePairedImu(profile:NativeProfile){
 const numeric=createImuSynchronizer(profile),loss=createImuLossAdmission(profile);
 let closed=false,pending=false,deferred:NativeImuBatch[]=[],deferredRecords=0;
 const fail=(reason:string):never=>{closed=true;numeric.close();loss.close();deferred=[];deferredRecords=0;throw Error(reason);};
 const bounded=()=>{const x:unknown=numeric.snapshot();if(!object(x)||typeof x.ownedRecords!=="number")return fail("native-imu-snapshot");return x.ownedRecords;};
 return Object.freeze({
  bindRuntimeOwner(owner:unknown){if(closed)throw Error("native-imu-closed");numeric.bindRuntimeOwner(owner);loss.bindRuntimeOwner(owner);},
  observeStartup(batch:NativeImuBatch){if(closed)throw Error("native-imu-closed");const own=copyBatch(batch);numeric.observeStartupImu(own);loss.observeStartup(own);},
  ingest(batch:NativeImuBatch){
   if(closed)throw Error("native-imu-closed");
   try{const own=copyBatch(batch);if(own.samples.length<1||own.samples.length>32||bounded()+deferredRecords+own.samples.length>128)throw Error("native-raw-128-cap-no-drop");
    // Validation precedes a local-buffer receipt even while numeric commit is pending.
    const token=loss.preview(own);
    if(pending){deferred.push(own);deferredRecords+=own.samples.length;}else numeric.ingest(own);
    loss.commit(token);return Object.freeze({stage:"owned-native-source-buffer-only",backendConsumed:false,records:own.samples.length});
   }catch(error){return fail(error instanceof Error?error.message:"native-imu-rejected");}
  },
  hasInitialPastGrid(target:string){return !closed&&numeric.hasInitialPastGrid(target);},
  prepare(target:string):PairedNativeGrid|null{
   if(closed||pending)throw Error("native-imu-one-frame");
   try{const value:unknown=numeric.prepare(target);if(value===null)return null;
    if(!object(value)||value.targetNs!==target||typeof value.availableSourceNs!=="string"||!Array.isArray(value.grid)||value.grid.length<1||value.grid.length>64)throw Error("native-derived-64-cap");
    const times:string[]=[],vectors:number[]=[];let previous:bigint|null=null;
    for(const row of value.grid){if(!object(row)||typeof row.sourceNs!=="string"||!Array.isArray(row.accel)||!Array.isArray(row.gyro)||row.accel.length!==3||row.gyro.length!==3)throw Error("native-derived-grid-shape");
     const t=exactNs(row.sourceNs);if(previous!==null&&t<=previous)throw Error("native-derived-grid-order");previous=t;
     const v:unknown[]=[...row.accel,...row.gyro];if(!v.every((x):x is number=>typeof x==="number"&&Number.isFinite(x)))throw Error("native-derived-vector");times.push(row.sourceNs);vectors.push(...v);
    }
    const last=exactNs(times[times.length-1]),wanted=exactNs(target),available=exactNs(value.availableSourceNs);
    if(last<=wanted||last-wanted>10000000n||last>available||available-wanted>20000000n)throw Error("native-first-later-source-cap");
    pending=true;return Object.freeze({targetNs:target,availableSourceNs:value.availableSourceNs,times:Object.freeze(times),accelGyro:Object.freeze(vectors),dependencies:value.grid,rawDependencies:value.rawDependencies});
   }catch(error){return fail(error instanceof Error?error.message:"native-imu-prepare-failed");}
  },
  commit(consumed:string):unknown{
   if(closed||!pending)throw Error("native-imu-no-transaction");
   try{const contribution:unknown=numeric.commit(consumed);pending=false;
    for(const batch of deferred)numeric.ingest(batch);deferred=[];deferredRecords=0;return contribution;
   }catch(error){return fail(error instanceof Error?error.message:"native-imu-commit-failed");}
  },
  lossEvidence:():unknown=>loss.evidence(),
  close(){closed=true;pending=false;deferred=[];deferredRecords=0;numeric.close();loss.close();},
  snapshot(){return Object.freeze({closed,pending,deferredRecords,original:numeric.snapshot()});}
 });
}
