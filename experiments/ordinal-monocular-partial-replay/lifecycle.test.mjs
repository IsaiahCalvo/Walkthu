/** MIT. Authored invalid byte streams only. No PNG, feature solve, GT or pose. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { COUNTS } from './comparison.mjs';
const H=new URL('.',import.meta.url).pathname,F=new URL('../visual-features/',import.meta.url).pathname;
const sha=body=>createHash('sha256').update(body).digest('hex');
function identity(pid){try{const body=readFileSync('/proc/'+pid+'/stat','utf8');return body.slice(body.lastIndexOf(')')+2).split(' ')[19];}catch{return null;}}
function setup(kind,missingCases=false){
 const out=mkdtempSync(join(tmpdir(),'partial-lifecycle-')),producer=join(out,'producer.py'),baseline=join(out,'baseline.jsonl');writeFileSync(baseline,'{}\n');
 writeFileSync(producer,`import os,pathlib,json,sys\np=pathlib.Path(os.environ['TMPDIR'])\ns=pathlib.Path('/proc/self/stat').read_text().rsplit(')',1)[1].split()\n(p/'fixture-producer.json').write_text(json.dumps({'pid':os.getpid(),'start':s[19]}))\n${kind==='bad-header'?"sys.stdout.buffer.write(b'\\x00'*4);sys.stdout.buffer.flush()":""}\nsys.stdin.buffer.read(1)\n`);
 const plan={schema:'walkthu-partial-pipeline-first201/v1',frames:Array.from({length:201},(_,i)=>({sourceIndex:i,sourceNs:String(1000000000000000000n+BigInt(i)),sha256:'c'.repeat(64)})),counts:COUNTS,processingDeclaration:{id:'visual-feature-individual-support-v1',qualification:'individual-software-correspondences-not-geometry-or-acquisition',cohortRetentionIsDiagnostic:true,geometryMustIndependentlyQualifyEveryPose:true},calibration:{sha256:'a'.repeat(64)},virtual_K:[160,0,159.5,0,160,119.5,0,0,1],pixel_transform_id:'authored',processing_sha256:'b'.repeat(64),python:'/workspace/scratch/rgbd-odometry-venv/bin/python',producer_path:producer,tracker_path:F+'partial-tracker.js',observation_adapter_path:F+'partial-feature-observations.js',local_port_path:H+'local-feature-port.cjs',diagnostic_adapter_path:'/workspace/scratch/indoor-runtime/experiments/ordinal-monocular-frontend-diagnostics/diagnostic-adapter.mjs',public_backend_path:'/workspace/scratch/indoor-runtime/experiments/ordinal-monocular-public-replay/streaming320/backend/ordinal-monocular-streaming-tracking/tracker.mjs',baselines:Object.fromEntries(Object.keys(COUNTS).map(k=>[k,{path:baseline,rows:1}]))};
 if(!missingCases)plan.cases=Object.entries(COUNTS).map(([name,count])=>({name,count}));
 const body=JSON.stringify(plan),path=join(out,'plan.json');writeFileSync(path,body);return{out,args:[H+'driver.mjs',path,sha(body),out],env:{...process.env,TMPDIR:out,PYTHONDONTWRITEBYTECODE:'1'}};
}
test('missing cases fail before any producer spawn',()=>{const f=setup('wait',true),r=spawnSync(process.execPath,f.args,{env:f.env,timeout:5000,encoding:'utf8'});assert.equal(r.status,1);assert.match(r.stderr,/fixed305-plan/);assert.equal(existsSync(join(f.out,'fixture-producer.json')),false);});
test('invalid producer header failure still terminates and reaps owned producer',()=>{const f=setup('bad-header'),r=spawnSync(process.execPath,f.args,{env:f.env,timeout:5000,encoding:'utf8'});assert.equal(r.status,1);assert.match(r.stderr,/header-cap/);const p=JSON.parse(readFileSync(join(f.out,'fixture-producer.json'),'utf8'));assert.notEqual(identity(p.pid),p.start);});
test('SIGTERM during source wait reaps producer instead of orphaning it',async()=>{const f=setup('wait'),child=spawn(process.execPath,f.args,{env:f.env,stdio:['ignore','pipe','pipe']});let stderr='';child.stderr.on('data',b=>{stderr+=b;});const closed=new Promise(resolve=>child.on('close',(code,signal)=>resolve({code,signal})));let producer=null;
 const until=Date.now()+3000;while(Date.now()<until&&!producer){if(existsSync(join(f.out,'fixture-producer.json')))producer=JSON.parse(readFileSync(join(f.out,'fixture-producer.json'),'utf8'));else await new Promise(resolve=>setTimeout(resolve,10));}
 try{assert.ok(producer);child.kill('SIGTERM');const terminal=await closed;assert.equal(terminal.code,1);assert.equal(terminal.signal,null);assert.match(stderr,/driver-interrupted/);assert.notEqual(identity(producer.pid),producer.start);}
 finally{if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');}
});
