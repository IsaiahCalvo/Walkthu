// SPDX-License-Identifier: MIT
// Authored source-clock controls only; no browser, estimator or native acquisition.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {createAuthoredLiveProducer as createRetained} from './producer.mjs';
import {createAuthoredLiveProducer as createBaseline} from '../producer.mjs';
const base=1000000000000000000n;
function harness(create=createRetained){
 let now=base;const batches=[],rows=[];
 const producer=create({nowNs:()=>now,onFrame:()=>{},onImu:value=>batches.push(value),onRecord:value=>rows.push(value),makeFrame:args=>({token:args.token})});
 return{producer,batches,rows,at(ms){now=base+BigInt(ms)*1000000n;},sensor(kind,ms){this.at(ms);producer.sensor(kind);},generated:()=>rows.filter(r=>r.kind==='sensor-callback').map(r=>r.sample)};
}
const conservation=s=>assert.equal(s.rawRecordsGenerated,s.rawRecordsPublished+s.droppedSamples+s.retiredUnpublishedSamples+s.ownedRawRecords);
test('exact reversible delta leaves original producer and worker bytes unchanged',()=>{
 const proof=JSON.parse(fs.readFileSync(new URL('./source-derivation.json',import.meta.url)));
 const original=fs.readFileSync(new URL('../producer.mjs',import.meta.url)),derived=fs.readFileSync(new URL('./producer.mjs',import.meta.url));
 const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
 assert.equal(sha(original),proof.originalSha256);assert.equal(sha(derived),proof.derivedSha256);
 let reversed=derived.toString();for(const e of [...proof.edits].reverse()){assert.equal(reversed.split(e.new).length-1,1);reversed=reversed.replace(e.new,e.old);}assert.equal(reversed,original.toString());
 assert.deepEqual(fs.readFileSync(new URL('./producer-worker.mjs',import.meta.url)),fs.readFileSync(new URL('../producer-worker.mjs',import.meta.url)));
 const replayProof=JSON.parse(fs.readFileSync(new URL('./replay-derivation.json',import.meta.url))),oldReplay=fs.readFileSync(new URL('../owned-camera-mailbox/run.cjs',import.meta.url),'utf8');let replay=fs.readFileSync(new URL('./run.cjs',import.meta.url),'utf8');assert.equal(sha(Buffer.from(oldReplay)),replayProof.originalSha256);assert.equal(sha(Buffer.from(replay)),replayProof.derivedSha256);for(const e of [...replayProof.edits].reverse()){assert.equal(replay.split(e.new).length-1,1);replay=replay.replace(e.new,e.old);}assert.equal(replay,oldReplay);
});
test('native zero dispatch origin still publishes the actual first singleton with explicit reported policy',()=>{
 const h=harness();h.sensor('accelerometer',0);
 assert.equal(h.batches.length,1);assert.equal(h.batches[0].samples.length,1);
 assert.equal(h.batches[0].samples[0].timestampNs,base.toString());
 assert.equal(h.batches[0].imuTransportPolicy,'retain-pending-32/v1');assert.equal(h.batches[0].pendingImuCapacity,32);conservation(h.producer.snapshot());
});
test('delayed ACK retains every real sample and interleaved ordinal while the unchanged baseline loses data',()=>{
 const run=create=>{const h=harness(create);h.sensor('accelerometer',0);h.sensor('gyroscope',0);
  for(let ms=5;ms<=45;ms+=5){h.sensor('accelerometer',ms);h.sensor('gyroscope',ms);if(ms===25)h.producer.camera();}
  h.at(49);assert.equal(h.producer.acknowledgeImu(h.batches[0].token),true);h.sensor('accelerometer',50);return h;};
 const retained=run(createRetained),baseline=run(createBaseline);
 assert.equal(retained.batches.length,2);assert.deepEqual(retained.batches.flatMap(b=>b.samples),retained.generated());
 assert.equal(retained.producer.snapshot().droppedSamples,0);assert.equal(retained.producer.snapshot().droppedBatchesForUnacknowledgedImu,0);
 assert.ok(baseline.producer.snapshot().droppedSamples>0);assert.ok(baseline.producer.snapshot().droppedBatchesForUnacknowledgedImu>0);
 const ordinals=retained.batches[1].samples.map(s=>s.observationOrdinal);assert.ok(ordinals.some((v,i)=>i>0&&v>ordinals[i-1]+1));
 assert.equal(retained.batches[1].samples.length,20);conservation(retained.producer.snapshot());conservation(baseline.producer.snapshot());
});
test('the existing full32 buffer drains after ACK even when the triggering incoming sample really overflows',()=>{
 const h=harness();h.sensor('accelerometer',0);
 for(let i=1;i<=32;i++)h.sensor(i%2?'gyroscope':'accelerometer',i*5);
 const held=h.generated().slice(1);assert.equal(h.batches.length,1);assert.equal(h.producer.snapshot().ownedRawRecords,32);assert.equal(h.producer.snapshot().droppedSamples,0);
 h.at(170);assert.equal(h.producer.acknowledgeImu(h.batches[0].token),true);h.sensor('gyroscope',175);
 assert.equal(h.batches.length,2);assert.deepEqual(h.batches[1].samples,held);assert.equal(h.batches[1].samples.length,32);
 assert.equal(h.batches[1].droppedSamples,'1');assert.equal(h.batches[1].droppedBatchesForUnacknowledgedImu,'0');assert.equal(h.producer.snapshot().ownedRawRecords,0);conservation(h.producer.snapshot());
});
test('pending capacity remains32 without expiration, overwrite or extra publication; only actual overflow is loss',()=>{
 const h=harness();h.sensor('accelerometer',0);for(let i=1;i<=100;i++)h.sensor(i%2?'gyroscope':'accelerometer',i*5);
 assert.equal(h.batches.length,1);assert.equal(h.producer.snapshot().ownedRawRecords,32);assert.equal(h.producer.snapshot().droppedSamples,68);assert.equal(h.producer.snapshot().droppedBatchesForUnacknowledgedImu,0);conservation(h.producer.snapshot());
});
test('ACK permits the next callback but does not change the original25ms-or16 threshold',()=>{
 const h=harness();h.sensor('accelerometer',0);h.at(5);assert.equal(h.producer.acknowledgeImu(h.batches[0].token),true);
 h.sensor('gyroscope',5);h.sensor('accelerometer',10);h.sensor('gyroscope',15);h.sensor('accelerometer',20);assert.equal(h.batches.length,1);
 h.sensor('gyroscope',25);assert.equal(h.batches.length,2);assert.equal(h.batches[1].samples.length,5);conservation(h.producer.snapshot());
});
test('stale ACK cannot release retained ownership, and stop does not fabricate backend consumption',()=>{
 const h=harness();h.sensor('accelerometer',0);h.sensor('gyroscope',5);assert.equal(h.producer.acknowledgeImu('foreign:imu:callback-1'),false);assert.equal(h.producer.snapshot().ownedRawRecords,1);
 h.producer.stop('authored-stop');const before=h.producer.snapshot();h.sensor('accelerometer',10);assert.equal(h.producer.acknowledgeImu(h.batches[0].token),false);
 assert.equal(h.producer.snapshot().rawRecordsGenerated,before.rawRecordsGenerated);assert.equal(h.producer.snapshot().retiredUnpublishedSamples,1);assert.equal(h.batches.length,1);assert.equal(h.rows.filter(r=>r.kind==='imu-transport-ack').length,0);conservation(h.producer.snapshot());
});
test('new exact ACK evidence uses only the shared authored source clock and explicitly denies backend meaning',()=>{
 const h=harness();h.sensor('accelerometer',0);h.at(17);assert.equal(h.producer.acknowledgeImu(h.batches[0].token),true);
 assert.deepEqual(h.rows.find(r=>r.kind==='imu-transport-ack'),{kind:'imu-transport-ack',token:h.batches[0].token,receiptNs:(base+17000000n).toString(),meaning:'owned-transport-receipt-not-backend-consumption'});
});
test('native takeReady dispatch clock rollback rejects even a different sensor kind with no previous sample',()=>{
 const h=harness();h.sensor('accelerometer',30);assert.throws(()=>h.sensor('gyroscope',20),/authored-imu-dispatch-clock-rollback/);assert.equal(h.batches.length,1);
});
