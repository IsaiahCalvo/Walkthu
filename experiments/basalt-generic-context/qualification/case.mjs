// MIT. Independent qualification bootstrap; production registry remains EMPTY.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {instantiateVerifiedIife} from '../loader.mjs';
import {genericArtifacts,genericRuntimeReady} from '../registry.mjs';
import {logical,validateTape} from '../../basalt-solver-health/trace.mjs';
import {registration,certificate} from '../../basalt-solver-health/continuity/replay.mjs';
import {openGenericTape} from './tape.mjs';
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
export function read(pin,cap){const s=fs.lstatSync(pin.path);assert.ok(s.isFile()&&!s.isSymbolicLink()&&s.size===pin.bytes&&s.size<=cap);const b=fs.readFileSync(pin.path);assert.equal(sha(b),pin.sha256);return b;}
export function context(plan,selected,scope,label){return Object.freeze({
  schema:'basalt-owned-model-context-v1',trust_boundary:'owned-worker-verified-immutable-wasi-files',
  calibration_sha256:selected.calibration.sha256,config_sha256:selected.config.sha256,
  image_processing_identity:selected.processing_identity,processing_implementation_sha256:plan.processing_source.sha256,
  profile_restart_key:'public-qualification-only:'+label,
  module_instance_token:crypto.randomUUID(),owner_binding:crypto.randomUUID(),loader_generation:'1',
  module_sha256:plan.module.sha256,host_sha256:plan.host.sha256,
  source_clock:scope.source_clock,clock_epoch:scope.clock_epoch,frame_epoch:scope.frame_epoch,
  physical_accuracy:null,native_qualified:false,
});}
export async function open(plan,selected,scope,label,mutate=null,modulePin=plan.module){
  assert.deepEqual(genericArtifacts,{});assert.equal(genericRuntimeReady,false);
  const module=read(modulePin,8*1024*1024),host=read(plan.host,1024*1024);
  // This is actual compiled-byte admission FOR A QUALIFICATION EXPERIMENT,
  // never a production qualified:true entry or an independently attested host.
  const c=context(plan,selected,scope,label);
  const files=Object.freeze({'calibration.json':new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(read(selected.calibration,65536)),
    'config.json':new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(read(selected.config,65536)),
    'generic-context.json':JSON.stringify(mutate?mutate(structuredClone(c)):c)});
  assert.equal(sha(files['calibration.json']),selected.calibration.sha256);assert.equal(sha(files['config.json']),selected.config.sha256);
  globalThis.self=globalThis;
  const session=await instantiateVerifiedIife({module,host,files});return {session,context:c,files};
}
export async function run(plan,label,folder){
  fs.mkdirSync(folder);let owned=null,tape=null,raw=null,admitted=null;const selected=plan.cases[label];
  const report={status:'pending',qualificationOnly:true,productionRegistryAdmitted:false,expected:601,completed:0,numericalParity:0,completeCertificates:0,contextMatches:0,physicalAccuracy:null,nativeQualified:false,providerRevival:false,GTRead:false};
  const save=()=>fs.writeFileSync(path.join(folder,'report.json'),JSON.stringify(report,null,2)+'\n');save();
  try{
    read(plan.processing_source,65536);
    const parsed=validateTape(read(selected.tape,32*1024*1024).toString(),{module:plan.input_tape_module_sha256,host:plan.input_tape_host_sha256});
    const refs=read(selected.reference_raw,96*1024*1024).toString().trimEnd().split('\n').map(v=>JSON.parse(v));assert.equal(refs.length,601);
    const create=parsed.calls[0];owned=await open(plan,selected,create,label);
    for(const name of['calibration.json','config.json'])assert.equal(parsed.header.files[name],owned.files[name]);
    tape=openGenericTape(path.join(folder,'actual-three-file-abi-tape.jsonl'),{moduleSha256:plan.module.sha256,hostSha256:plan.host.sha256,files:owned.files});raw=fs.openSync(path.join(folder,'raw.jsonl'),'wx');let rawBytes=0;
    for(const input of parsed.calls){
      tape.beforeCall(input);const response=owned.session.call(input);
      if(input.action==='create'){
        assert.equal(response.status,'created');assert.deepEqual(response.generic_context,owned.context);registration(response.continuity_registration,input,selected);admitted=response.continuity_registration;
        // Fulfilled create, verified files and independently generated identity
        // are persisted BEFORE the next actual IMU/camera call is allowed.
        fs.writeFileSync(path.join(folder,'actual-qualification-creation.json'),JSON.stringify({schema:'basalt-generic-context-qualification-creation-v1',status:'actual-created-before-first-frame',qualificationOnly:true,productionRegistryAdmitted:false,buildReceiptSha256:plan.build_receipt.sha256,actualContext:owned.context,actualResponse:response},null,2)+'\n');
      }
      if(input.action==='finish')assert.equal(response.status,'finished');
      if(input.action!=='pump')continue;
      assert.ok(admitted);assert.equal(response.status,'emitted');const d=response.diagnostic_output,index=report.completed;
      assert.deepEqual(d.generic_context,owned.context);report.contextMatches++;
      certificate(d.solver_continuity,admitted,d,index);report.completeCertificates++;
      const oldComparable={...d};delete oldComparable.generic_context;
      assert.deepEqual(logical(oldComparable),logical(refs[index].output));report.numericalParity++;
      assert.equal(response.consumed_imu_ns,d.consumed_imu_ns);
      const bytes=Buffer.from(JSON.stringify({source_index:index,qualificationOnly:true,reference_raw_sha256:selected.reference_raw.sha256,sealed_source_context:refs[index].sealed_source_context,original_provider_result:refs[index].original_provider_result,output:d})+'\n');
      rawBytes+=bytes.length;if(bytes.length>1048576||rawBytes>192*1024*1024||fs.writeSync(raw,bytes)!==bytes.length)throw Error('bounded-external-row');
      report.completed++;save();
    }
    for(const k of['completed','numericalParity','completeCertificates','contextMatches'])assert.equal(report[k],601);
    report.status='completed-matched-generic-context-qualification';
  }catch(error){report.status='failed';report.errorType=error.name;fs.writeFileSync(path.join(folder,'failure-details-external.txt'),String(error.stack??error).slice(0,262144));}
  finally{
    if(owned){try{const retired=owned.session.dispose();report.disposed=retired.disposed===true;report.retirement=retired.response?.continuity_retirement??null;
      if(report.status==='completed-matched-generic-context-qualification'){assert.equal(report.retirement?.complete,true);assert.equal(report.retirement.retired,true);assert.equal(report.retirement.eof_finished,true);assert.equal(report.retirement.pending_camera_discarded,false);assert.deepEqual(report.retirement.registration,admitted);}
    }catch(error){report.status='failed';report.retirementError=error.name;}}
    if(raw!==null)fs.closeSync(raw);if(tape){try{report.tape=tape.close(report.status,{disposed:report.disposed===true});}catch(error){report.status='failed';report.tapeError=error.name;}}
    save();
  }
  return report;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){const[p,label,folder]=process.argv.slice(2);const r=await run(JSON.parse(fs.readFileSync(p)),label,folder);console.log(JSON.stringify({status:r.status,completed:r.completed,numericalParity:r.numericalParity,contextMatches:r.contextMatches}));process.exitCode=r.status==='completed-matched-generic-context-qualification'?0:1;}
