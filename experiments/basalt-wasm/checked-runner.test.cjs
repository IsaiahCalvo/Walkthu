'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawn } = require('node:child_process');
const { checkedRun } = require('./checked-runner.cjs');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'walkthu-checked-run-'));
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const valid = "require('node:fs').writeFileSync(process.env.CHECKED_RUN_OUTPUT_DIR+'/output.json',JSON.stringify({math:6*7}))";
const launch = (name, code, more = {}) => checkedRun({ runsRoot: path.join(root, name), command: process.execPath, args: ['-e', code], outputs: ['output.json'], timeoutMs: 1000, ...more });
test('fresh identity replaces preexisting success before work and publishes owned output hashes', async () => {
  const prefix = path.join(root, 'normal'); fs.mkdirSync(prefix);
  fs.writeFileSync(path.join(prefix, 'current.json'), JSON.stringify({state:'success',runId:'stale'}));
  fs.writeFileSync(path.join(prefix, 'output.json'), JSON.stringify({math:'stale'}));
  const promise = launch('normal', "setTimeout(()=>{" + valid + "},80)");
  assert.equal(read(path.join(prefix,'current.json')).state, 'pending');
  const receipt = await promise;
  assert.equal(receipt.state,'success'); assert.equal(receipt.exitCode,0);
  assert.notEqual(receipt.runId,'stale'); assert.match(receipt.runnerSha256,/^[a-f0-9]{64}$/);
  assert.equal(read(path.join(prefix,receipt.runId,'output.json')).math,42);
  assert.equal(read(path.join(prefix,'output.json')).math,'stale');
  assert.match(receipt.outputs['output.json'].sha256,/^[a-f0-9]{64}$/);
});
test('nonzero child exit preserves exact exit rather than prior success', async () => {
  const r=await launch('nonzero','process.exit(7)'); assert.equal(r.state,'failed'); assert.equal(r.exitCode,7);
});
test('missing, malformed, and validator-rejected output fail closed', async () => {
  const a=await launch('missing',''); assert.equal(a.state,'failed'); assert.equal(a.exitCode,1);
  const b=await launch('malformed',"require('node:fs').writeFileSync(process.env.CHECKED_RUN_OUTPUT_DIR+'/output.json','{')"); assert.equal(b.state,'failed'); assert.equal(b.exitCode,1);
  const c=await launch('rejected',valid,{validate:()=>{throw Error('wrong-evidence')}}); assert.equal(c.state,'failed'); assert.equal(c.reason,'wrong-evidence'); assert.equal(c.exitCode,1);
});
test('subprocess deadline kills child and publishes124 with no stale success', async () => {
  const r=await launch('deadline','setInterval(()=>{},1000)',{timeoutMs:60});
  assert.equal(r.state,'failed'); assert.equal(r.exitCode,124); assert.equal(r.reason,'deadline-exceeded');
  assert.equal(read(path.join(root,'deadline','current.json')).runId,r.runId);
});
test('copied bounded inputs retain source identity and caller input is not deleted', async () => {
  const file=path.join(root,'source.txt'); fs.writeFileSync(file,'source');
  const r=await launch('copy',valid,{inputs:[{name:'source.txt',file,maxBytes:10}]});
  assert.equal(r.state,'success'); assert.equal(r.inputs['source.txt'].bytes,6); assert.equal(fs.readFileSync(file,'utf8'),'source');
  const fail=await launch('cap',valid,{inputs:[{name:'source.txt',file,maxBytes:2}]}); assert.equal(fail.state,'failed');
});
test('symlink output cannot supply success', async () => {
  const file=path.join(root,'outside.json'); fs.writeFileSync(file,'{}');
  const r=await launch('symlink',`require('node:fs').symlinkSync(${JSON.stringify(file)},process.env.CHECKED_RUN_OUTPUT_DIR+'/output.json')`);
  assert.equal(r.state,'failed'); assert.equal(r.exitCode,1);
});
test('external SIGTERM leaves failed143; external SIGKILL leaves fresh pending', async () => {
  for (const signal of ['SIGTERM','SIGKILL']) {
    const prefix=path.join(root,signal);fs.mkdirSync(prefix);fs.writeFileSync(path.join(prefix,'current.json'),JSON.stringify({state:'success',runId:'old'}));
    const driver=`require(${JSON.stringify(path.join(__dirname,'checked-runner.cjs'))}).checkedRun({runsRoot:${JSON.stringify(prefix)},command:process.execPath,args:['-e','setInterval(()=>{},1000)'],outputs:['output.json'],timeoutMs:5000}).then(r=>process.exitCode=r.exitCode)`;
    const runner=spawn(process.execPath,['-e',driver],{stdio:'ignore'});
    const done=new Promise(resolve=>runner.once('exit',(code,signal)=>resolve({code,signal})));
    let pending;
    for(let i=0;i<100;i++){try{pending=read(path.join(prefix,'current.json'));if(pending.childPid)break}catch{}await sleep(5)}
    assert.equal(pending.state,'pending'); assert.notEqual(pending.runId,'old'); assert.ok(pending.childPid);
    runner.kill(signal); const exit=await done;
    const receipt=read(path.join(prefix,'current.json'));
    if(signal==='SIGTERM'){assert.equal(receipt.state,'failed');assert.equal(receipt.exitCode,143);assert.equal(exit.code,143)}
    else {assert.equal(receipt.state,'pending');assert.equal(exit.signal,'SIGKILL');try{process.kill(-pending.childPid,'SIGKILL')}catch{}}
  }
});
test('spawn error remains a failed run', async () => {
  const r=await launch('spawn-error','',{command:path.join(root,'no-command')});assert.equal(r.state,'failed');assert.equal(r.exitCode,1);
});
test('async validators are explicitly rejected without late success or unhandled rejection', async () => {
  for (const reject of [false,true]) {
    const r=await launch('async-'+reject,valid,{validate:async()=>{if(reject)throw Error('async-rejection')}});
    assert.equal(r.state,'failed');assert.equal(r.exitCode,1);assert.equal(r.reason,'async-validator-not-supported');
  }
});
test('receipt.json is reserved for both input and output', async () => {
  await assert.rejects(launch('reserved-output',valid,{outputs:['receipt.json']}),/nonreserved/);
  await assert.rejects(launch('reserved-input',valid,{inputs:[{name:'receipt.json',file:__filename}]}),/nonreserved/);
});
