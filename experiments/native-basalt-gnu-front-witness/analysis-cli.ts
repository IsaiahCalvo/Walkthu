// SPDX-License-Identifier: MIT
// Private sealed-file adapter. Neither estimator nor GT execution is dispatched.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {analyzeRecords,sameDecisions} from './analysis-core';
import {canonical} from '/workspace/scratch/indoor-generic-cloud-selftest/experiments/native-basalt-jni/frontend-witness-v2/native-proof-v2';
import {evaluate} from '/workspace/scratch/indoor-runtime/experiments/native-high-detail-profile/config-budget-ablation/longer20hz/carry-post/readiness';

function need(v:unknown,r:string):asserts v{if(!v)throw Error(r);}
const sha=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex');
function read(pin:any){const b=fs.readFileSync(pin.path);need(b.length===pin.bytes&&sha(b)===pin.sha256&&fs.realpathSync(pin.path)===pin.realpath,'exact-small-input-pin');return b;}
async function verify(pin:any){const h=createHash('sha256');let count=0;for await(const b of fs.createReadStream(pin.path)){h.update(b);count+=b.length;}need(count===pin.bytes&&h.digest('hex')===pin.sha256&&fs.realpathSync(pin.path)===pin.realpath,'exact-stream-pin');}
async function* records(file:string){
 const stream=fs.createReadStream(file,{highWaterMark:65536});let pending=Buffer.alloc(0);
 try{for await(const chunk of stream){const b=chunk as Buffer;let from=0;
  while(from<b.length){const end=b.indexOf(10,from),stop=end<0?b.length:end,part=b.subarray(from,stop);
   need(pending.length+part.length<=2*1024**2,'bounded-actual-protocol-line');pending=Buffer.concat([pending,part]);from=stop+1;
   if(end>=0){need(pending.length>0,'nonempty-actual-protocol-line');const decoder=new TextDecoder('utf-8',{fatal:true});const line=decoder.decode(pending);pending=Buffer.alloc(0);yield JSON.parse(line);}
  }
 }need(pending.length===0,'complete-protocol-final-newline');}finally{stream.destroy();}
}

async function main(){
 const[file,wanted,outdir]=process.argv.slice(2),b=fs.readFileSync(file);need(sha(b)===wanted,'externally-pinned-analysis-plan');const p=JSON.parse(b.toString());
 need(p.schema==='walkthu-GNU-v2-sealed-analysis-plan/v1'&&p.estimatorExecution===false&&p.GTRead===false&&p.frames===601,'fixed-post-seal-only-analysis');
 need(canonical(p.prefixes)===canonical([1,8,32,128,300]),'predeclared-fixed-prefixes');
 for(const [file,pin] of Object.entries(p.sourcePins) as [string,any][])await verify({...pin,path:file});
 const runtime=JSON.parse(read(p.runtimeReceipt).toString()),outer=JSON.parse(read(p.runtimeOuterReceipt).toString()),tool=JSON.parse(read(p.runtimeToolObservation).toString());
 need(runtime.status==='passed'&&runtime.source_unchanged===true&&runtime.child_exit===0&&runtime.actual_consumer_exit===0&&runtime.frames===601,'actual-complete-source-ordered-runtime');
 need(outer.job_passed===true&&outer.inner_receipt_verified===true&&outer.job_exit===0&&outer.job_cleanup.remaining.length===0,'actual-runtime-owner-receipt');
 need(tool.actual_tool_exit===0&&tool.outer_status==='passed'&&tool.final_owned.length===0,'actual-observed-runtime-terminal-and-tool-exit');
 const terminal=tool.outer_result;need(terminal?.status==='passed'&&terminal.actual_inner_exit===0&&terminal.publisher_exit===0&&terminal.final_owned.length===0&&terminal.job_cleanup.remaining.length===0&&terminal.publication_cleanup.remaining.length===0&&terminal.publication.job_passed===true&&terminal.publication.inner_receipt_verified===true&&terminal.publication.sha256===p.runtimeOuterReceipt.sha256&&path.resolve(terminal.publication.receipt)===path.resolve(p.runtimeOuterReceipt.path)&&Number.isFinite(tool.actual_bash_wall_s)&&tool.actual_bash_wall_s>0&&tool.actual_bash_wall_s<=300,'runtime-tool-terminal-to-exact-owned-receipt-join');
 const fixture=JSON.parse(read(p.case).toString());need(fixture.frames.length===601,'fixed601-case-denominator');
 const calibration=read({...fixture.model.calibration,realpath:fs.realpathSync(fixture.model.calibration.path)}).toString(),config=read({...fixture.model.config,realpath:fs.realpathSync(fixture.model.config.path)}).toString(),declaration=JSON.parse(read({...fixture.model.declaration,realpath:fs.realpathSync(fixture.model.declaration.path)}).toString());
 await verify(p.elf);await verify(p.protocolLog);
 need(runtime.actual_consumer_pid>0&&runtime.ELF.sha256===p.elf.sha256&&runtime.protocol.sha256===p.protocolLog.sha256,'runtime-current-artifact-and-protocol-binding');
 const admission={calibration,config,declaration,elfSha256:p.elf.sha256,actualProcessId:runtime.actual_consumer_pid},input={fixture,caseSha256:p.case.sha256,admission};
 const out=path.resolve(outdir);need(!fs.existsSync(out),'fresh-private-analysis-output');fs.mkdirSync(out,{mode:0o700});
 const decisions=path.join(out,'decisions.jsonl'),fd=fs.openSync(decisions,'wx',0o600);
 need(p.emitRawVerified===true,'explicit-private-all601-rawhook');
 const rawFile=path.join(out,'raw-verified.jsonl'),rawFd=fs.openSync(rawFile,'wx',0o600);let rawCount=0;
 function writeAll(target:number,value:unknown){const b=Buffer.from(canonical(value)+'\n');let at=0;while(at<b.length){const n=fs.writeSync(target,b,at,b.length-at);need(n>0,'complete-private-hook-write');at+=n;}}
 let full:Awaited<ReturnType<typeof analyzeRecords>>;
 try{full=await analyzeRecords(records(p.protocolLog.path),{...input,onDecision(value){writeAll(fd,value);},onRawVerified(value){need(value.index===rawCount,'all601-private-hook-order');writeAll(rawFd,value);rawCount++;}});need(rawCount===601,'all601-private-hook-denominator');fs.fsyncSync(fd);fs.fsyncSync(rawFd);}finally{fs.closeSync(fd);fs.closeSync(rawFd);}
 // The exact canonical five-key RawVerified rows are private and partial until
 // full raw cursor retirement, EOF, postguards and external owner exit succeed.
 const rawHash=createHash('sha256');let rawBytes=0;for await(const chunk of fs.createReadStream(rawFile)){rawHash.update(chunk);rawBytes+=chunk.length;}
 const rawVerifiedSha256=rawHash.digest('hex');
 need(full.summary.nativeFullRetirementVerified&&full.summary.rawCurrentProofVerified===601,'all601-native-close-before-completion');
 let prefixRecords=0;for(const limit of p.prefixes){const prefix=await analyzeRecords(records(p.protocolLog.path),{...input,limit});need(sameDecisions(prefix.decisions,full.decisions.slice(0,limit)),'complete-prefix-equality');prefixRecords+=limit;}
 const readiness=[];for(const minimumChordM of [.5,1] as const)for(const variant of ['normal','missing-second','late-second','same-page-second','wrong-second'] as const){const result=evaluate(full.samples,{minimumChordM,variant});readiness.push({minimumChordM,variant,summary:result.summary});}
 await verify(p.protocolLog);await verify(p.elf);read(p.case);read(p.runtimeReceipt);read(p.runtimeOuterReceipt);read(p.runtimeToolObservation);
 for(const pin of Object.values(fixture.model) as any[])read({...pin,realpath:fs.realpathSync(pin.path)});
 for(const [file,pin] of Object.entries(p.sourcePins) as [string,any][])await verify({...pin,path:file});need(sha(fs.readFileSync(file))===wanted,'analysis-plan-postguard');
 const normalizedScope=full.scope;
 const summary={...full.summary,prefixes:p.prefixes,prefixRecords,decisionSha256:sha(fs.readFileSync(decisions)),readiness,normalizedScope,
  rawPoseMetricRowsProduced:false,rawVerifiedRowsProduced:rawCount,rawVerifiedSha256,rawVerifiedBytes:rawBytes,rawCoordinatesPublished:false,sourceOrderedOfflineReplay:true,sourcePacedTimingQualified:false,
  modelAndClockScope:'provided-public-software-context-not-Android-hardware',actualRuntimeToolExit:tool.actual_tool_exit};
 fs.writeFileSync(path.join(out,'summary.json'),JSON.stringify(summary,null,2)+'\n',{flag:'wx'});
 const seal={schema:'walkthu-GNU-v2-601-qualification-completion-seal/v1',status:'all601-raw-witness-policy-and-retirement-verified',frames:601,
  analysisPlanSha256:wanted,protocolSha256:p.protocolLog.sha256,summarySha256:sha(fs.readFileSync(path.join(out,'summary.json'))),
  nativeFullRetirementVerified:true,protocolFooterVerified:true,protocolEOFVerified:true,all601RawProofsVerified:true,sourceAndInputPostguardsVerified:true,
  decisionsSha256:summary.decisionSha256,rawVerifiedSha256,rawVerifiedRows:rawCount,rawVerifiedBytes:rawBytes,rawVerifiedCanonicalFiveKeyRows:true,GTRead:false,estimatorExecution:false,nativeQualified:false,physicalAccuracy:null,
  ownedWrapperAndActualToolExitStillRequired:true};
 fs.writeFileSync(path.join(out,'completion-seal.json'),JSON.stringify(seal,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({status:'completed-sealed-GNU-v2-analysis',frames:601,candidates:summary.candidates,policyRetiredRows:summary.policyRetiredRows,prefixRecords,sealSha256:sha(fs.readFileSync(path.join(out,'completion-seal.json')))}));
}
main().catch(e=>{console.error(e instanceof Error?e.message:'sealed-analysis-failed');process.exitCode=1;});
