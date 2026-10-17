// Authored original-helper transport controls; no real samples/module execution.
import {it,expect} from "vitest";
import {createNativeProfile} from "../../../../experiments/native-worker-vio/profile.mjs";
import {prior,declaration,initial,stamp,batch,sample} from "../../../../experiments/native-worker-vio/fixtures.mjs";
import type {NativeImuBatch} from "../../src/features/capture/indoor-capture-controller";
import {createNativePairedImu} from "./paired-imu";
const profile=()=>createNativeProfile(prior(),declaration(),"{}");
const owned=(x:unknown)=>x as NativeImuBatch;
it("reuses exact original paired grid at actual gyro times",()=>{const s=createNativePairedImu(profile());s.bindRuntimeOwner({protocol:"authored-native-context"});s.ingest(owned(initial()));const p=s.prepare(stamp(10));expect(p?.times).toEqual([stamp(2),stamp(7),stamp(12)]);expect(p?.accelGyro.slice(0,6)).toEqual([2,0,0,2,0,0]);expect(s.commit(stamp(12))).toBeTruthy();s.close();});
it("never extrapolates missing first-later data",()=>{const s=createNativePairedImu(profile());s.ingest(owned(initial()));expect(s.prepare(stamp(20))).toBeNull();s.close();});
it("preserves raw loss counter failure before local ACK",()=>{const s=createNativePairedImu(profile());const b=initial();b.nativeDiagnostics.droppedSamples.value="1";expect(()=>s.ingest(owned(b))).toThrow();});
it("rejects registration mutation",()=>{const s=createNativePairedImu(profile());const b=initial();b.samples[1].registrationId.value="foreign";expect(()=>s.ingest(owned(b))).toThrow();});
it("rejects raw129 instead of truncating",()=>{const s=createNativePairedImu(profile());let ordinal=0;expect(()=>{for(let i=0;i<5;i++){const rows=Array.from({length:i===4?1:32},(_,j)=>sample(j%2===0?"accelerometer":"gyroscope",i*32+j,++ordinal));s.ingest(owned(batch(rows)));}}).toThrow("128");});
it("failure closes source instead of same-world reset",()=>{const s=createNativePairedImu(profile());s.ingest(owned(initial()));expect(()=>s.ingest(owned(initial()))).toThrow();expect(()=>s.prepare(stamp(10))).toThrow();});
