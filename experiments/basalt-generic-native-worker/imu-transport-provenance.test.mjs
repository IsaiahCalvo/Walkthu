// SPDX-License-Identifier: MIT
// Actual synchronizer plus authored source packets; no native/kernel execution.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createImuSynchronizer} from './imu.mjs';
import {createNativeProfile} from '../native-worker-vio/profile.mjs';
import {prior,declaration,initial,batch,sample,stamp} from '../native-worker-vio/fixtures.mjs';
const report=value=>({state:'reported',value,reason:'native-reported'});
const mark=b=>{b.nativeDiagnostics.imuTransportPolicy=report('retain-pending-32/v1');b.nativeDiagnostics.pendingImuCapacity=report(32);return b;};
const sync=()=>createImuSynchronizer(createNativeProfile(prior(),declaration(),'{}'));
function consume(imu,target=stamp(10)){const prepared=imu.prepare(target);assert.ok(prepared);return imu.commit(prepared.grid.at(-1).sourceNs);}
function covered(result){return result.contributingNativeTransportReports.groups.flatMap(g=>g.observationOrdinals).sort((a,b)=>a-b);}
test('consumed transport reports bind exactly the raw dependencies; bootstrap and unused future records are absent',()=>{
 const imu=sync(),b=mark(initial());imu.ingest(b);const result=consume(imu),transport=result.contributingNativeTransportReports;
 assert.equal(transport.protocol,'native-contributing-imu-transport-reports/v1');assert.equal(transport.authority,'native-reported-software-transport-not-acquisition-proof');
 assert.deepEqual(covered(result),result.contributingNativeSources.map(s=>s.observationOrdinal));assert.deepEqual(covered(result),result.contributingNativeOrdinals);
 assert.equal(transport.groups.length,1);assert.deepEqual(transport.groups[0].imuTransportPolicy,report('retain-pending-32/v1'));assert.deepEqual(transport.groups[0].pendingImuCapacity,report(32));
 assert.deepEqual(result.backendConsumedGridTimes,[stamp(2),stamp(7),stamp(12)]);assert.ok(Object.isFrozen(transport.groups[0].observationOrdinals));imu.close();
});
test('older missing fields remain explicit unknown, never a presumed retain32 implementation',()=>{
 const imu=sync();imu.ingest(initial());const result=consume(imu),group=result.contributingNativeTransportReports.groups[0];
 for(const field of ['imuTransportPolicy','pendingImuCapacity'])assert.deepEqual(group[field],{state:'unknown',value:null,reason:'not-reported'});
 assert.deepEqual(covered(result),result.contributingNativeOrdinals);imu.close();
});
test('mixed reports follow the actual accelerometer anchors and gyro dependencies across batches',()=>{
 const imu=sync(),rows=initial().samples;
 imu.ingest(mark(batch(rows.slice(0,3))));const second=batch(rows.slice(3));second.nativeDiagnostics.imuTransportPolicy={state:'failed',value:null,reason:'invalid-native-field'};second.nativeDiagnostics.pendingImuCapacity={state:'unknown',value:null,reason:'explicit-null'};imu.ingest(second);
 const result=consume(imu),groups=result.contributingNativeTransportReports.groups;
 assert.equal(groups.length,2);assert.deepEqual(groups[0].observationOrdinals,[1,2,3]);assert.deepEqual(groups[1].observationOrdinals,[4,5,6,7]);assert.equal(groups[1].imuTransportPolicy.state,'failed');assert.equal(groups[1].pendingImuCapacity.state,'unknown');assert.deepEqual(covered(result),result.contributingNativeOrdinals);imu.close();
});
test('caller mutation after ingestion cannot change independently owned transport reports or source vectors',()=>{
 const imu=sync(),b=mark(initial());imu.ingest(b);b.nativeDiagnostics.imuTransportPolicy.value='foreign';b.nativeDiagnostics.pendingImuCapacity.value=1;b.samples[0].values[0]=999;
 const prepared=imu.prepare(stamp(10));assert.notEqual(prepared.grid[0].accel[0],999);const result=imu.commit(prepared.grid.at(-1).sourceNs);assert.equal(result.contributingNativeTransportReports.groups[0].imuTransportPolicy.value,'retain-pending-32/v1');assert.equal(result.contributingNativeTransportReports.groups[0].pendingImuCapacity.value,32);assert.equal(Object.isFrozen(b),false);imu.close();
});
test('malformed reported software properties remain failed diagnostics, without claiming a different acquisition policy',()=>{
 const imu=sync(),b=mark(initial());b.nativeDiagnostics.imuTransportPolicy.value='drop-pending/v0';b.nativeDiagnostics.pendingImuCapacity.value=64;imu.ingest(b);
 const group=consume(imu).contributingNativeTransportReports.groups[0];for(const field of ['imuTransportPolicy','pendingImuCapacity'])assert.deepEqual(group[field],{state:'failed',value:null,reason:'invalid-native-field'});imu.close();
});
test('compact grouping has exact membership and stays bounded for127 actual source records and16 report combinations',()=>{
 const imu=sync(),options=(expected)=>[report(expected),{state:'unknown',value:null,reason:'not-reported'},{state:'unknown',value:null,reason:'explicit-null'},{state:'failed',value:null,reason:'invalid-native-field'}];
 const records=Array.from({length:127},(_,i)=>{const r=sample(i%2?'gyroscope':'accelerometer',0,i+1);r.timestampNs=(BigInt(stamp(0))+BigInt(i)*100000n).toString();r.receiptElapsedRealtimeNs=(BigInt(r.timestampNs)+1000000n).toString();return r;});
 for(let i=0;i<16;i++){const b=batch(records.slice(i*8,i*8+8));b.nativeDiagnostics.imuTransportPolicy=options('retain-pending-32/v1')[Math.floor(i/4)];b.nativeDiagnostics.pendingImuCapacity=options(32)[i%4];imu.ingest(b);}
 const result=consume(imu,(BigInt(stamp(0))+12400000n).toString());assert.equal(result.contributingNativeSources.length,127);assert.equal(result.contributingNativeTransportReports.groups.length,16);assert.deepEqual(covered(result),result.contributingNativeOrdinals);assert.ok(Buffer.byteLength(JSON.stringify(result.contributingNativeTransportReports))<8192);assert.equal(result.backendConsumedGridTimes.length,63);imu.close();
});
