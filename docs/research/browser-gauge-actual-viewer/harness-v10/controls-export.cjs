/* Authored transport/file fixtures only; no Next, browser or numerical runtime. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {createInputLedger,forwardWithLedger,decodeMessage}=require('./input-ledger.cjs');
const {exportInputLedger}=require('./ledger-export.cjs');
const results=[];
async function control(name,test){const directory=fs.mkdtempSync(path.join(os.tmpdir(),'walkthu-ledger-export-control-'));try{await test(directory);results.push({name,passed:true});}finally{delete global.window;fs.rmSync(directory,{recursive:true});}}
function fixture({active=false,incomplete=false}={}){
 const ledger=createInputLedger(),text='x'.repeat(65400)+'😀'.repeat(200)+'漢字',message={text,nonfinite:NaN,absent:undefined,bytes:Uint8Array.from([1,3,5])};message.alias=message.bytes;message.self=message;
 forwardWithLedger(()=>{},null,[message],ledger,0);forwardWithLedger(()=>{},null,[{order:'second'}],ledger,0);if(incomplete)ledger.instrumentationFailure();
 global.window={__browserGaugeQA:{workers:[{gauge:true,terminated:!active}],inputLedger:ledger}};
 const chunks=[];return{message,chunks,page:{async evaluate(fn,arg){const value=fn(arg);if(value&&typeof value.text==='string')chunks.push(value.text.length);return structuredClone(value);}}};
}
(async()=>{
 await control('chunked output equals original complete JSON bytes, graph and order',async directory=>{
  const f=fixture(),target=path.join(directory,'ledger.json'),out=await exportInputLedger(f.page,target),body=fs.readFileSync(target),expected=Buffer.from(JSON.stringify(window.__browserGaugeQA.inputLedgerExport.ledger)+'\n');
  assert.deepEqual(body,expected);assert.equal(out.bytes,body.length);assert.equal(out.sha256,crypto.createHash('sha256').update(body).digest('hex'));assert(out.summary.complete);assert(out.summary.sealed);assert(f.chunks.length>2);assert(f.chunks.every(n=>n<=65536));assert.equal(fs.existsSync(target+'.partial'),false);
  const decoded=decodeMessage(JSON.parse(body).entries[0].callArguments)[0];assert.equal(decoded.text,f.message.text);assert.equal(decoded.self,decoded);assert.equal(decoded.bytes,decoded.alias);assert(Number.isNaN(decoded.nonfinite));assert.equal(decoded.absent,undefined);
 });
 await control('Unicode pair across transport boundary survives byte exactly',async directory=>{
  const f=fixture(),ledger=window.__browserGaugeQA.inputLedger.seal(),entry=ledger.entries[0];entry.boundaryText='';const marker='\"boundaryText\":\"',prefixLength=JSON.stringify(entry).lastIndexOf(marker)+marker.length,fill=(65535-prefixLength%65536+65536)%65536;entry.boundaryText='a'.repeat(fill)+'😀';assert.equal((prefixLength+fill)%65536,65535);
  const target=path.join(directory,'unicode.json');await exportInputLedger(f.page,target);assert.equal(fs.readFileSync(target,'utf8'),JSON.stringify(window.__browserGaugeQA.inputLedgerExport.ledger)+'\n');
 });
 await control('existing final output is never overwritten',async directory=>{
  const f=fixture(),target=path.join(directory,'existing.json');fs.writeFileSync(target,'retained original');await assert.rejects(exportInputLedger(f.page,target),e=>e.code==='EEXIST');assert.equal(fs.readFileSync(target,'utf8'),'retained original');assert(fs.existsSync(target+'.partial'));
 });
 await control('transport failure retains explicit partial prefix and cannot publish complete file',async directory=>{
  const f=fixture(),target=path.join(directory,'interrupted.json'),evaluate=f.page.evaluate;f.page.evaluate=async(fn,arg)=>{if(arg?.offset>0)throw Error('authored-transport-interruption');return evaluate(fn,arg);};
  let failure;try{await exportInputLedger(f.page,target);}catch(e){failure=e;}assert(failure);assert.equal(failure.ledgerPartialPath,target+'.partial');assert.equal(fs.statSync(target+'.partial').size,failure.ledgerExportBytes);assert(failure.ledgerExportBytes>0);assert.equal(fs.existsSync(target),false);assert.throws(()=>JSON.parse(fs.readFileSync(target+'.partial')));
 });
 await control('artifact byte overflow remains failure with retained partial, no complete publication',async directory=>{
  const f=fixture(),target=path.join(directory,'overflow.json');await assert.rejects(exportInputLedger(f.page,target,{maxBytes:1024}),/cap32MiB/);assert.equal(fs.existsSync(target),false);assert(fs.statSync(target+'.partial').size<=1024);
 });
 await control('active source or existing capture failure is never exported as complete',async directory=>{
  for(const options of[{active:true},{incomplete:true}]){const f=fixture(options),target=path.join(directory,options.active?'active.json':'incomplete.json'),out=await exportInputLedger(f.page,target),body=JSON.parse(fs.readFileSync(target));assert.equal(out.summary.complete,false);assert.equal(body.summary.complete,false);assert(body.summary.failures.length>0);assert.equal(body.boundary.cleanupTailQualified,!options.active);}
 });
 await control('final responsiveness assertion still fails after durable complete input preservation',async directory=>{
  const f=fixture(),target=path.join(directory,'failed-check.json');await exportInputLedger(f.page,target);assert.throws(()=>assert(1287.1<1000,'main controls/timers remain responsive'),/main controls\/timers remain responsive/);const retained=JSON.parse(fs.readFileSync(target));assert.equal(retained.summary.complete,true);assert.equal(retained.entries.length,2);
 });
 console.log(JSON.stringify({passed:true,groups:results.length,results,authority:'Authored chunk transport/file/failed-check controls only; no actual browser, Worker, camera or tracking qualification'}));
})().catch(error=>{console.error(error);process.exitCode=1;});
