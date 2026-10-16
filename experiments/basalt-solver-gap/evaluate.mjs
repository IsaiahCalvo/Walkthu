// SPDX-License-Identifier: MIT
// Leaf-only, causal analysis of sealed prior outputs. No estimator/GT/image execution.
import fs from 'node:fs';import readline from'node:readline';import crypto from'node:crypto';import path from'node:path';import{pathToFileURL}from'node:url';
const [bundle,outDir,sourcePinFile]=process.argv.slice(2),started=performance.now();
const hash=v=>crypto.createHash('sha256').update(v).digest('hex'),need=(v,r)=>{if(!v)throw Error(r);};
const pins=JSON.parse(fs.readFileSync(sourcePinFile));
function verify(){for(const [p,d]of Object.entries(pins))need(hash(fs.readFileSync(p))===d,'frozen source drift:'+p);}
verify();const {createSolverGapPolicy}=await import(pathToFileURL(bundle).href);
const ROOT='/tmp/walkthu-basalt-geometric-quality-replay-v1';
const receiptBytes=fs.readFileSync(ROOT+'/receipt.json');need(hash(receiptBytes)==='73baed8b54f3ff4934a05c4419e5e9dcf0ee858f1c78d541f265d3a026f1c8f2','sealed old runtime receipt');
const receipt=JSON.parse(receiptBytes);
const buildBytes=fs.readFileSync('/workspace/scratch/basalt-geometric-residual-observer-external/mono-quality-backend-v1/receipt.json');need(hash(buildBytes)==='b97d00f54efa6a0c114c9dfb4223fa1dbf30d286f55fa626ee34ab46779d9c23','sealed actual build receipt');const build=JSON.parse(buildBytes);
const inventoryPath=path.resolve(path.dirname(new URL(import.meta.url).pathname),'../basalt-geometric-residual-observer/geometric-quality/mono/results/actual/external-inventory.json');
const inventory=JSON.parse(fs.readFileSync(inventoryPath)).files;
const calibration=fs.readFileSync(build.runtime_context.calibration.path);need(hash(calibration)===build.runtime_context.calibration.sha256,'same provided model');
const summary={schema:'walkthu-basalt-solver-gap-saved-output-comparison-v1',status:'pending',cases:[],queries:0,prefixQueries:0,inputHashes:{},sourcePins:pins,proposalAuthority:'software-context-assumption-only',sameWorldRecoveryQualified:false,nativeQualified:0,estimatorOrFrontendOrImagesOrGTExecuted:false,rawOutputsExternal:true};
const write=()=>fs.writeFileSync(outDir+'/summary.json',JSON.stringify(summary,null,2)+'\n');write();
const canonical=v=>JSON.stringify(v);
function sanitized(r){return {status:r.status,reason:r.reason,eligible:r.eligible,strictAndReason:r.unchangedStrictAnd?.combinedReason??null,strictAndCandidate:r.candidate!==null,proposal:r.conditionalReentryProposal!==null,gapStartNs:r.gapStartNs,futureHealthyEmissions:r.futureHealthyEmissions,remainingAnchorHostIdentities:r.remainingAnchorHostIdentities,sameWorldRecoveryQualified:r.sameWorldRecoveryQualified,missingObserverFact:r.missingObserverFact};}
try{
 for(const entry of receipt.cases){
  const inputPath=ROOT+'/'+entry.runtime+'-'+entry.method+'/raw.jsonl';
  need(inventory[inputPath].sha256===entry.case_receipt.output_sha256,'exact old case inventory');
  const ctx={...entry.case_receipt.owner,artifact_sha256:build.artifacts[entry.runtime==='native'?'support-native':'reactor.wasm'].sha256,calibration_sha256:build.runtime_context.calibration.sha256,config_sha256:build.runtime_context.config.sha256,image_processing_identity:build.runtime_context.image_processing_identity,camera_resolutions:JSON.parse(calibration).value0.resolution};
  const owner={worldEpoch:'basalt-frontend-first-origin-'+entry.method.split('-')[0],profileId:'provided-room1-DS320x240-INTER_AREA',profileRestartKey:'provided-calib:'+ctx.calibration_sha256+':config:'+ctx.config_sha256,coordinateBasis:'Basalt-world-XY-and-positive-Z-from-configured-gravity-model',lineagePolicy:'rolling-four-mature-sets-v1'};
  const machine=createSolverGapPolicy(ctx,owner,{enabled:true,allowSoftwareWorldContinuityAssumption:true});
  const freshPrefix=createSolverGapPolicy(ctx,owner,{enabled:true,allowSoftwareWorldContinuityAssumption:true});
  const totals={runtime:entry.runtime,method:entry.method,queries:0,statuses:{},reasons:{},oldProviderStates:{},unchangedReferenceGeometricAndCandidates:0,actualStrictAndCandidates:0,reentryProposals:0,firstFatalIndex:null,firstProposalIndex:null,firstGapIndex:null,prefixExact:0,inputSha256:null,outputSha256:null};
  const referencePath=inputPath+'.quality.jsonl';need(hash(fs.readFileSync(referencePath))===inventory[referencePath].sha256,'sealed reference AND decisions');const references=fs.readFileSync(referencePath,'utf8').trimEnd().split('\n').map(line=>JSON.parse(line));need(references.length===601,'reference all601');
  const outputPath=outDir+'/'+entry.runtime+'-'+entry.method+'.jsonl',fd=fs.openSync(outputPath,'wx'),digest=crypto.createHash('sha256'),outHash=crypto.createHash('sha256');
  const stream=fs.createReadStream(inputPath);stream.on('data',chunk=>digest.update(chunk));const reader=readline.createInterface({input:stream,crlfDelay:Infinity});
  try{for await(const line of reader){
    need(Buffer.byteLength(line)<=2*1024*1024,'bounded complete line');need((performance.now()-started)/1000<240,'ordinary leaf command deadline');
    const row=JSON.parse(line),input={currentContext:ctx,currentProviderOwner:owner,currentInput:row.current,diagnosticOutput:row.output,providerResult:row.provider};
    const r=sanitized(machine.accept(input));need(r.sameWorldRecoveryQualified===false,'no recovery claim');
    if(totals.queries<101){const prefix=sanitized(freshPrefix.accept(input));need(canonical(prefix)===canonical(r),'prefix causality');totals.prefixExact++;summary.prefixQueries++;}
    // This exact AND is supplied by unchanged geometric policy + strict provider.
    need(!r.strictAndCandidate||Boolean(row.provider.candidate),'no strict-provider revival');
    if(row.provider.state==='lost')need(!r.strictAndCandidate&&!r.eligible,'strict lost remains lost');
    if(r.status==='fatal'&&totals.firstFatalIndex===null)totals.firstFatalIndex=totals.queries;
    if(r.proposal&&totals.firstProposalIndex===null)totals.firstProposalIndex=totals.queries;
    if(r.reason==='optimizer-not-converged-no-pose'&&totals.firstGapIndex===null)totals.firstGapIndex=totals.queries;
    for(const [dict,key]of[[totals.statuses,r.status],[totals.reasons,r.reason],[totals.oldProviderStates,row.provider.state]])dict[key]=(dict[key]??0)+1;
    totals.unchangedReferenceGeometricAndCandidates+=Number(references[totals.queries].policies[1].combined_candidate);totals.actualStrictAndCandidates+=Number(r.strictAndCandidate);totals.reentryProposals+=Number(r.proposal);
    const bytes=JSON.stringify({index:totals.queries,...r})+'\n';fs.writeSync(fd,bytes);outHash.update(bytes);totals.queries++;summary.queries++;
   }}finally{reader.close();stream.destroy();fs.closeSync(fd);machine.close();freshPrefix.close();}
  totals.inputSha256=digest.digest('hex');need(totals.inputSha256===entry.case_receipt.output_sha256&&totals.queries===601,'all601 exact sealed output bytes');
  totals.outputSha256=outHash.digest('hex');summary.inputHashes[inputPath]=totals.inputSha256;summary.cases.push(totals);write();
 }
 need(summary.queries===2404&&summary.prefixQueries===404,'all fixed denominators');verify();summary.status='passed';summary.sourceUnchanged=true;
}catch(error){summary.status='failed';summary.error=String(error);throw error;}finally{summary.wallS=(performance.now()-started)/1000;write();console.log(JSON.stringify({status:summary.status,queries:summary.queries,prefixQueries:summary.prefixQueries,wallS:summary.wallS}));}
