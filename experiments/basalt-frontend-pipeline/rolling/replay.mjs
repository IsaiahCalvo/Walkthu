// MIT. Causal new leaf only: reads sealed old actual commands/results, never numerical/GT execution.
import fs from'node:fs';import path from'node:path';import crypto from'node:crypto';
import {createBasaltProviderState,BASALT_LINEAGE_POLICY}from'./provider.ts';
const [planFile,outDir]=process.argv.slice(2),plan=JSON.parse(fs.readFileSync(planFile));
const sha=v=>crypto.createHash('sha256').update(v).digest('hex');
const logical=v=>Array.isArray(v)?v.map(logical):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).filter(([k])=>!['emissionSteadyNs','receiptSteadyNs','emission_steady_ns','receipt_steady_ns'].includes(k)).map(([k,x])=>[k,logical(x)])):v;
function exactLine(line){if(Buffer.byteLength(line)>1024*1024)throw Error('bounded-sealed-line');return JSON.parse(line);}
async function* lines(file){const{createInterface}=await import('node:readline');const reader=createInterface({input:fs.createReadStream(file),crlfDelay:Infinity});try{for await(const line of reader)yield exactLine(line);}finally{reader.close();}}
const all={status:'pending',policy:BASALT_LINEAGE_POLICY,numericalBackendExecuted:false,groundTruthRead:false,nativeQualified:false,expected:610,processed:0,cases:Object.fromEntries(plan.cases.map(c=>[c.name,{status:'not-executed',expected:c.count,processed:0,candidates:0}]))};
const save=()=>fs.writeFileSync(path.join(outDir,'leaf-summary.json'),JSON.stringify(all,null,2)+'\n');save();
try{
 for(const c of plan.cases){
  const s=all.cases[c.name];s.status='pending';save();let fd=null,tape=lines(c.tape)[Symbol.asyncIterator](),ordinal=0;
  const next=async()=>{const v=await tape.next();if(v.done)throw Error('incomplete-sealed-tape');return v.value;};
  const header=await next();if(header.kind!=='header'||header.moduleSha256!==plan.module_sha256||header.fileSha256['calibration.json']!==c.calibration_sha256||header.fileSha256['config.json']!==c.config_sha256)throw Error('sealed-module-profile-identity');
  const create=await next();if(create.kind!=='call'||create.ordinal!==ordinal++||create.input.action!=='create'||create.input.qualification!=='unqualified-source')throw Error('actual-create-role');
  const scope={source_clock:'TUMVI-author-common-nanoseconds',clock_epoch:'room1-author-export-1',frame_epoch:'basalt-frontend-comparison-world-'+c.method};for(const k of Object.keys(scope))if(create.input[k]!==scope[k])throw Error('independent-fixed-source-scope');
  let handle=null,gate=null;
  const call=async()=>{const v=await next();if(v.kind!=='call'||v.ordinal!==ordinal++)throw Error('ordered-actual-call');for(const k of Object.keys(scope))if(v.input[k]!==scope[k])throw Error('caller-scope-change');if(handle===null){if(!Number.isSafeInteger(v.input.handle)||v.input.handle<1)throw Error('returned-handle-witness');handle=v.input.handle;}else if(v.input.handle!==handle)throw Error('handle-change');return v.input;};
  const outputs=[];fd=fs.openSync(path.join(outDir,c.name+'-leaf.jsonl'),'wx');let bytes=0,previous=-1n;
  try{
   for await(const row of lines(c.raw)){
    const index=s.processed;if(index>=c.count||row.input.source_camera_index!==index||typeof row.input.source_ns!=='string'||BigInt(row.input.source_ns)<=previous)throw Error('causal-source-row-order');previous=BigInt(row.input.source_ns);
    let command;do{command=await call();}while(command.action==='imu');
    if(command.action!=='camera'||command.source_ns!==row.input.source_ns||command.capture_id!=='room1-cam0-'+index)throw Error('independent-current-camera-command');
    if(!gate)gate=createBasaltProviderState({sourceClock:scope.source_clock,clockEpoch:scope.clock_epoch,frameEpoch:scope.frame_epoch,worldEpoch:'basalt-frontend-first-origin-'+c.method,reactorHandle:handle,artifactSha256:plan.module_sha256},{profileId:'provided-room1-DS320x240-INTER_AREA',profileRestartKey:'provided-calib:'+c.calibration_sha256+':config:'+c.config_sha256,allowUnmeasuredExperimentalModel:true,allowConfiguredGravityZUpAssumption:true,lineagePolicy:BASALT_LINEAGE_POLICY});
    let result;
    if(command.source_valid===false){if(row.output!==null||!['empty','frozen'].includes(c.control)||row.provider.reason!=='source-failure-reset-required')throw Error('sealed-source-rejection-witness');result=gate.lose('source-failure-reset-required');s.sourceRejected=(s.sourceRejected??0)+1;}
    else{
     if(command.source_valid!==true||(await call()).action!=='pump'||!row.output||row.output.source_valid!==true||row.output.target_ns!==row.input.source_ns||BigInt(row.output.consumed_imu_ns)>BigInt(row.input.available_source_ns))throw Error('sealed-emission-context');
     result=gate.accept({diagnosticOutput:row.output,expectedCaptureId:command.capture_id,expectedTargetNs:row.input.source_ns});
    }
    if(result.state==='conditional'){s.candidates++;s.firstCandidateIndex??=index;s.lastCandidateIndex=index;}
    if(result.state==='lost')s.firstLostIndex??=index;
    s.reasons??={};s.reasons[result.reason]=(s.reasons[result.reason]??0)+1;
    const value={index,sourceNs:row.input.source_ns,result};const line=JSON.stringify(value)+'\n';bytes+=Buffer.byteLength(line);if(bytes>32*1024*1024||Buffer.byteLength(line)>1024*1024)throw Error('external-leaf-output-cap');fs.writeSync(fd,line);outputs.push(logical(value));s.processed++;all.processed++;save();
   }
  }finally{if(fd!==null)fs.closeSync(fd);}
  if(s.processed!==c.count)throw Error('whole-denominator');
  let footer;for(;;){const entry=await next();if(entry.kind==='footer'){footer=entry;break;}if(entry.kind!=='call'||entry.ordinal!==ordinal++||entry.input.action!=='finish')throw Error('sealed-terminal-call');}
  if(footer.callCount!==ordinal||footer.status!=='completed-offline-source-comparison'||footer.hostRetirement?.poisonedAbiReentry!==false||(['empty','frozen'].includes(c.control)&&footer.hostRetirement.beforeState!=='poisoned')||!(await tape.next()).done)throw Error('sealed-terminal-footer');
  s.status='completed';s.outputSha256=sha(fs.readFileSync(path.join(outDir,c.name+'-leaf.jsonl')));s.outputBytes=bytes;
  if(c.control==='prefix'){
   const file=path.join(outDir,c.method+'-nominal-leaf.jsonl');let n=0;for await(const other of lines(file)){if(n<101&&JSON.stringify(logical(other))!==JSON.stringify(outputs[n]))throw Error('complete-causal-prefix-policy-mismatch');n++;}if(n!==201)throw Error('complete-nominal-prefix-denominator');s.causalPrefixExact=101;
  }
  if(['empty','frozen'].includes(c.control)&&(s.candidates!==0||s.sourceRejected!==1))throw Error('negative-policy-contract');save();
 }
 if(all.processed!==610)throw Error('all-denominators');all.status='passed';
}catch(error){all.status='failed';all.error=String(error.message).slice(0,256);for(const s of Object.values(all.cases))if(s.status==='pending')s.status='failed-or-incomplete';throw error;}finally{save();}
console.log(JSON.stringify({status:all.status,processed:all.processed,policy:BASALT_LINEAGE_POLICY}));
