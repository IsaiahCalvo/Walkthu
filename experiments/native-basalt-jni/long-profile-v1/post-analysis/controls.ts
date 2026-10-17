// SPDX-License-Identifier: MIT
import test from 'node:test';import assert from 'node:assert/strict';
import {createGNUProof} from './native-proof';import {createGNUQualification} from './qualification';import {authored} from './fixtures';
const expected=(v:ReturnType<ReturnType<typeof authored>['frame']>)=>({target:v.diagnosticOutput.target_ns,capture:v.diagnosticOutput.capture_id,consumed:v.diagnosticOutput.consumed_imu_ns});
test('authored exact native file/create/current/drained retirement binds without WASI identity',()=>{const f=authored(),p=createGNUProof(f.admission),v=f.frame(0);p.checkCurrent(v.diagnosticOutput,expected(v));p.close(f.retirement(0));assert.equal(p.count(),1);assert.throws(()=>p.checkCurrent(v.diagnosticOutput,expected(v)));});
for(const [name,mutate]of Object.entries({
 'foreign ELF':(a:any):unknown=>a.elfSha256='b'.repeat(64),'foreign process':(a:any):unknown=>a.actualProcessId=124,
 'different creation witness':(a:any):unknown=>a.creation.native_context.owner_token='2'.repeat(32),
 'WASI context':(a:any):unknown=>a.created.native_context.schema='basalt-owned-model-context-v1',
 'foreign declaration scope':(a:any):unknown=>a.declaration.frame_epoch='foreign',
 'model bytes changed':(a:any):unknown=>a.calibration+=' ',
 'config7 not config15':(a:any):unknown=>{a.config=JSON.stringify({value0:{'config.vio_max_iterations':7}});return undefined;},
 'physical accuracy promotion':(a:any):unknown=>a.created.native_context.physical_accuracy=0,
 'nonfresh registration':(a:any):unknown=>a.created.continuity_registration.frame_sequence_at_registration=1,
 'wrong registered model':(a:any):unknown=>a.created.continuity_registration.context.config_sha256='d'.repeat(64),
}))test('reject '+name,()=>{const a=authored().admission;mutate(a);assert.throws(()=>createGNUProof(a));});
for(const [name,mutate]of Object.entries({
 'foreign current owner':(d:any):unknown=>d.native_context.owner_token='2'.repeat(32),
 'foreign stable observer':(d:any):unknown=>d.source_support_observer.local_instance_epoch='2',
 'stale sequence':(d:any):unknown=>d.solver_continuity.frame_sequence='2',
 'foreign complete registration':(d:any):unknown=>d.solver_continuity.registration.handle=2,
 'foreign world':(d:any):unknown=>d.solver_continuity.source_owned_engine_generation='2',
 'wrong current capture':(d:any):unknown=>d.capture_id='foreign',
 'wrong consumed watermark':(d:any):unknown=>d.solver_continuity.consumed_raw_imu_ns='1',
 'second initialization':(d:any):unknown=>d.solver_continuity.initialization_count=2,
 'false physicalup':(d:any):unknown=>d.physical_up_qualification='known',
}))test('reject '+name,()=>{const f=authored(),p=createGNUProof(f.admission),v=f.frame(0),want=expected(v);mutate(v.diagnosticOutput);assert.throws(()=>p.checkCurrent(v.diagnosticOutput,want));});
test('duplicate and reordered current packets reject',()=>{const f=authored(),p=createGNUProof(f.admission),v=f.frame(0);p.checkCurrent(v.diagnosticOutput,expected(v));assert.throws(()=>p.checkCurrent(v.diagnosticOutput,expected(v)));});
test('retirement must name exact final target and sequence',()=>{const f=authored(),p=createGNUProof(f.admission),v=f.frame(0);p.checkCurrent(v.diagnosticOutput,expected(v));const r=f.retirement(0);r.continuity_retirement.last_frame_sequence='2';assert.throws(()=>p.close(r));});
test('missing independent frontend keys cannot become geometry or a candidate even with source-shaped geometry',()=>{const f=authored(),p=createGNUQualification(f.admission),v=f.frame(0),r=p.accept(v.diagnosticOutput,expected(v));assert.equal(r.eligible,false);assert.equal(r.candidate,null);assert.equal(r.model.status,'unknown');assert.equal(r.model.reason,'current-capture-or-emission-unavailable');p.close(f.retirement(0));});
test('no own provider artifact identity can override actual loaded GNU file proof',()=>{const f=authored();f.admission.created.native_context.artifact_sha256='c'.repeat(64);f.admission.creation=structuredClone(f.admission.created);assert.throws(()=>createGNUQualification(f.admission));});
