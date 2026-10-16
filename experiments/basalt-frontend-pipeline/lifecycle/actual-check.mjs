// MIT. Actual new ABI, fixed authored metadata/IMU only, no public rows or poses published.
import fs from 'node:fs';import vm from 'node:vm';import path from 'node:path';import {pathToFileURL} from 'node:url';import assert from 'node:assert/strict';import crypto from 'node:crypto';
const [pinFile,folder,calibFile,configFile]=process.argv.slice(2),pins=JSON.parse(fs.readFileSync(pinFile));
const {calibration}=await import('../case.mjs');
const {createBasaltProviderState}=await import(pathToFileURL(pins['provider.ts'].path).href);
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
for(const p of Object.values(pins))assert.equal(hash(fs.readFileSync(p.path)),p.sha256);
const files={'calibration.json':JSON.stringify(calibration(JSON.parse(fs.readFileSync(calibFile)))),'config.json':fs.readFileSync(configFile,'utf8')};
const phases=[],summary={status:'pending',passed:false,tests:[],nativeQualified:false,groundTruthRead:false},save=()=>fs.writeFileSync(path.join(folder,'actual-check-summary.json'),JSON.stringify(summary,null,2)+'\n');save();
async function fresh(label){globalThis.self=globalThis;vm.runInThisContext(fs.readFileSync(pins['host-binary.js'].path,'utf8'));const session=await globalThis.WalkthuBasaltReactor.create({module:fs.readFileSync(pins['reactor.wasm'].path),files},stage=>{phases.push({label,stage,monotonicMs:performance.now()});fs.writeFileSync(path.join(folder,'authored-init-phases.json'),JSON.stringify(phases,null,2)+'\n');});let handle;const scope={source_clock:'authored-test-ns',clock_epoch:'authored1',frame_epoch:'authored-'+label};const call=command=>session.call({...command,...scope,...(handle===undefined?{}:{handle})});const out=call({action:'create',mode:'mono',qualification:'unqualified-source'});assert.equal(out.status,'created');handle=out.handle;return{session,call,scope,handle};}
try{
 const f=await fresh('startup-dip');
 const gate=createBasaltProviderState({sourceClock:f.scope.source_clock,clockEpoch:f.scope.clock_epoch,frameEpoch:f.scope.frame_epoch,worldEpoch:'authored-world',reactorHandle:f.handle,artifactSha256:pins['reactor.wasm'].sha256},{profileId:'authored-provided-model',profileRestartKey:'authored1',allowUnmeasuredExperimentalModel:true,allowConfiguredGravityZUpAssumption:true});
 let last=-1n;const states=[];
 for(let i=0;i<6;i++){
  const target=1000000000n+BigInt(i)*50000000n;
  for(let t=last<0?990000000n:last+5000000n;t<=target+5000000n;t+=5000000n){assert.equal(f.call({action:'imu',source_ns:String(t),accel:[0,0,9.81],gyro:[0,0,0]}).status,'accepted-imu');last=t;}
  const count=i===2?29:40,obs=Array.from({length:count},(_,id)=>[id,20+(id%8)*35,20+Math.floor(id/8)*40]);
  assert.equal(f.call({action:'camera',source_ns:String(target),capture_id:'authored'+i,source_valid:true,observations:[obs]}).status,'accepted-camera');
  const out=f.call({action:'pump'});assert.equal(out.status,'emitted');assert.equal(out.diagnostic_output.support_lifecycle_contract,'strict-leaf-eligible-sticky-v1');assert.equal(out.diagnostic_output.support_lost,false);
  const value=gate.accept({diagnosticOutput:out.diagnostic_output,expectedCaptureId:'authored'+i,expectedTargetNs:String(target)});assert.equal(value.state,'waiting');states.push({index:i,support:out.diagnostic_output.support_count,shared:out.diagnostic_output.persistent_ids,state:value.state});
 }
 f.call({action:'finish'});f.session.dispose();summary.tests.push({name:'actual-current-support-dip-before-eligibility',passed:true,states});save();
 const s=await fresh('invalid-source');assert.equal(s.call({action:'camera',source_ns:'1000000000',capture_id:'invalid',source_valid:false,observations:[[]]}).reason,'source-failure-reset-required');assert.equal(s.session.snapshot().state,'poisoned');s.session.dispose();summary.tests.push({name:'actual-invalid-source-fatal-with-no-poisoned-ABI-reentry',passed:true});save();
 const c=await fresh('clock-reuse');assert.equal(c.call({action:'imu',source_ns:'1000000000',accel:[0,0,9.81],gyro:[0,0,0]}).status,'accepted-imu');const bad=c.call({action:'imu',source_ns:'999000000',accel:[0,0,9.81],gyro:[0,0,0]});assert.equal(bad.status,'invalid');assert.equal(c.session.snapshot().state,'poisoned');c.session.dispose();summary.tests.push({name:'actual-clock-rollback-fatal',passed:true});summary.passed=true;summary.status='passed';
}catch(error){summary.status='failed';summary.error=String(error.message).slice(0,256);throw error;}finally{save();}
