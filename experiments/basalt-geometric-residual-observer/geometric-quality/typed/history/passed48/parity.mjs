// MIT. Compare the typed port with sealed authored expectations and existing outputs.
// No estimator, frontend, image, GT, training or threshold selection is executed.
import fs from 'node:fs';
import readline from 'node:readline';
import crypto from 'node:crypto';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const [bundle,fixtureFile,output]=process.argv.slice(2);
const {createBasaltGeometricQuality}=await import(pathToFileURL(bundle).href);
const start=performance.now(),hash=v=>crypto.createHash('sha256').update(v).digest('hex');
const canonical=v=>Array.isArray(v)?'['+v.map(canonical).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}':JSON.stringify(v);
const assert=(v,reason)=>{if(!v)throw Error(reason);};
const policies=['older-host-full-huber-pre-post-v1','post-full-huber-8-host-3-transitions-v1'];
const counts={authored_sequences:0,authored_policy_steps:0,public_queries:0,public_policy_steps:0,public_combined_candidates:{},mismatches:0};
const progress=phase=>fs.writeFileSync(output+'.progress.json',JSON.stringify({phase,counts,wall_s:(performance.now()-start)/1000}));
progress('started');
function same(actual,expected,where){
 const valid=actual.status===expected.status&&(actual.status==='failed'||actual.reason===expected.reason)&&actual.modelCompatibilityEligible===expected.model_compatibility_eligible&&actual.modelLostForOwner===expected.model_lost_for_owner&&canonical(actual.coverage)===canonical(expected.coverage);
 assert(valid,'geometry-parity:'+where);assert(actual.nativeQualified===false&&actual.physicalAccuracy===null&&actual.statisticalInlierVerification===null,'physical-authority');
}
const fixtureBytes=fs.readFileSync(fixtureFile);
assert(hash(fixtureBytes)==='8620137281715d8ca3714c504d4418dfa93e3150fae3175c34053189450950b0','sealed-authored-fixture');
const fixtures=JSON.parse(fixtureBytes);
for(const sequence of fixtures.sequences){
 counts.authored_sequences++;
 for(const policy of policies){
  const q=createBasaltGeometricQuality(sequence.context,{enabled:true,policy});
  sequence.steps.forEach((step,index)=>{same(q.accept({...step,packet:step.packet===null?null:JSON.stringify(step.packet),providerResult:null}),sequence.expected[policy][index],sequence.name+':'+index);counts.authored_policy_steps++;});q.close();
 }
}
progress('authored-complete');
async function* rows(file,expectedHash){
 const digest=crypto.createHash('sha256'),stream=fs.createReadStream(file);stream.on('data',chunk=>digest.update(chunk));
 let count=0;const reader=readline.createInterface({input:stream,crlfDelay:Infinity});
 try{for await(const line of reader){assert(Buffer.byteLength(line)<=2*1024*1024,'line-cap');yield JSON.parse(line);count++;}}finally{reader.close();stream.destroy();}
 assert(digest.digest('hex')===expectedHash,'sealed-stream-hash:'+path.basename(file));assert(count===601,'all601');
}
const root='/tmp/walkthu-basalt-geometric-quality-replay-v1',receiptBytes=fs.readFileSync(root+'/receipt.json');
assert(hash(receiptBytes)==='73baed8b54f3ff4934a05c4419e5e9dcf0ee858f1c78d541f265d3a026f1c8f2','actual-receipt-pin');
const receipt=JSON.parse(receiptBytes),buildBytes=fs.readFileSync('/workspace/scratch/basalt-geometric-residual-observer-external/mono-quality-backend-v1/receipt.json');
assert(hash(buildBytes)==='b97d00f54efa6a0c114c9dfb4223fa1dbf30d286f55fa626ee34ab46779d9c23','actual-build-pin');const build=JSON.parse(buildBytes);
const inventory=JSON.parse(fs.readFileSync(path.resolve(path.dirname(new URL(import.meta.url).pathname),'../mono/results/actual/external-inventory.json'))).files;
const calibrationBytes=fs.readFileSync(build.runtime_context.calibration.path);assert(hash(calibrationBytes)===build.runtime_context.calibration.sha256,'exact-calibration');
const resolutions=JSON.parse(calibrationBytes).value0.resolution;
for(const entry of receipt.cases){
 const prefix=root+'/'+entry.runtime+'-'+entry.method+'/raw.jsonl', artifact=build.artifacts[entry.runtime==='native'?'support-native':'reactor.wasm'];
 const context={...entry.case_receipt.owner,artifact_sha256:artifact.sha256,calibration_sha256:build.runtime_context.calibration.sha256,config_sha256:build.runtime_context.config.sha256,image_processing_identity:build.runtime_context.image_processing_identity,camera_resolutions:resolutions};
 const providerOwner={worldEpoch:'basalt-frontend-first-origin-'+entry.method.split('-')[0],profileId:'provided-room1-DS320x240-INTER_AREA',profileRestartKey:'provided-calib:'+context.calibration_sha256+':config:'+context.config_sha256,coordinateBasis:'Basalt-world-XY-and-positive-Z-from-configured-gravity-model',lineagePolicy:'rolling-four-mature-sets-v1'};
 const qs=policies.map(policy=>createBasaltGeometricQuality(context,{enabled:true,policy,providerOwner}));
 const expectedIterator=rows(prefix+'.quality.jsonl',inventory[prefix+'.quality.jsonl'].sha256)[Symbol.asyncIterator]();
 let n=0;const aggregate=policies.map(()=>({states:{},reasons:{},combined:0}));
 for await(const row of rows(prefix,entry.case_receipt.output_sha256)){
  const expected=await expectedIterator.next();assert(!expected.done,'expected-denominator');
  qs.forEach((q,index)=>{
   const actual=q.accept({packet:row.output.current_observation_reprojection??null,diagnosticOutput:row.output,currentInput:row.current,providerResult:row.provider});
   same(actual,expected.value.policies[index].verdict,entry.runtime+':'+entry.method+':'+n+':'+index);
   assert(actual.eligible===expected.value.policies[index].combined_candidate,'mandatory-provider-AND');
   const totals=aggregate[index];totals.states[actual.status]=(totals.states[actual.status]??0)+1;totals.reasons[actual.reason]=(totals.reasons[actual.reason]??0)+1;totals.combined+=Number(actual.eligible);counts.public_policy_steps++;
  });counts.public_queries++;n++;if(n%100===0)progress(entry.runtime+':'+entry.method);
 }
 assert((await expectedIterator.next()).done,'no-extra-expected');
 aggregate.forEach((totals,index)=>{const expected=entry.quality.policies[index];assert(canonical(totals.states)===canonical(expected.states)&&canonical(totals.reasons)===canonical(expected.reasons)&&totals.combined===expected.combined_existing_provider_candidates,'aggregate-policy-parity');});
 counts.public_combined_candidates[entry.runtime+':'+entry.method]=aggregate.map(a=>a.combined);qs.forEach(q=>q.close());progress(entry.runtime+':'+entry.method+':complete');
}
assert(counts.public_queries===2404&&counts.public_policy_steps===4808&&counts.authored_policy_steps===88,'fixed-total-denominators');
fs.writeFileSync(output,JSON.stringify({status:'passed',counts,bundle_sha256:hash(fs.readFileSync(bundle)),authored_sha256:hash(fixtureBytes),old_actual_receipt_sha256:hash(receiptBytes),wall_s:(performance.now()-start)/1000,estimator_or_frontend_or_GT_executed:false,raw_rows_copied_to_git:false,native_qualified_positions:0,physical_accuracy:null},null,2)+'\n');
console.log(JSON.stringify({status:'passed',counts,wall_s:(performance.now()-start)/1000}));
