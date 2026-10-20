/* Bounded export of the already captured authored ledger; no Worker input writes. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const MAX_BYTES=32*1024*1024,CHUNK_CHARS=64*1024;
function beginLedgerExport(){
 const q=window.__browserGaugeQA;
 if(q.inputLedgerExport)return q.inputLedgerExport.header;
 const active=q.workers.filter(w=>w.gauge&&!w.terminated).length,ledger=q.inputLedger.seal();
 ledger.boundary={activeGaugeWorkersAtSeal:active,interval:'all-observed-input-calls-through-seal-not-Worker-delivery',cleanupTailQualified:active===0};
 if(active!==0){ledger.summary.complete=false;ledger.summary.failures.push('gauge-source-still-active-at-seal');}
 if(Object.keys(ledger).join(',')!=='schema,scope,summary,entries,boundary'||ledger.entries.length!==ledger.summary.capturedMessages||ledger.entries.length>4096)throw Error('ledger-export-shape');
 // Keep the legacy JSON.stringify field order and exact encoded entry graphs.
 const header={prefix:'{"schema":'+JSON.stringify(ledger.schema)+',"scope":'+JSON.stringify(ledger.scope)+',"summary":'+JSON.stringify(ledger.summary)+',"entries":[',suffix:'],"boundary":'+JSON.stringify(ledger.boundary)+'}\n',entryCount:ledger.entries.length,summary:ledger.summary};
 q.inputLedgerExport={ledger,header,index:0,offset:0,text:null};return header;
}
function readLedgerChunk({index,offset,maxChars}){
 const state=window.__browserGaugeQA.inputLedgerExport;
 if(!state||index!==state.index||offset!==state.offset||maxChars!==65536||index>=state.header.entryCount)throw Error('ledger-export-cursor');
 if(state.text===null){state.text=JSON.stringify(state.ledger.entries[index]);if(state.text.length>2097152)throw Error('ledger-export-entry-bound');}
 let end=Math.min(state.text.length,offset+maxChars);
 // A string transport chunk must not split a literal Unicode surrogate pair.
 if(end<state.text.length&&state.text.charCodeAt(end-1)>=0xd800&&state.text.charCodeAt(end-1)<=0xdbff&&state.text.charCodeAt(end)>=0xdc00&&state.text.charCodeAt(end)<=0xdfff)end--;
 const text=state.text.slice(offset,end),done=end===state.text.length;
 if(done){state.index++;state.offset=0;state.text=null;}else state.offset=end;
 return{text,nextOffset:end,done};
}
async function exportInputLedger(page,filename,{maxBytes=MAX_BYTES}={}){
 if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>MAX_BYTES)throw Error('ledger-export-byte-bound');
 const header=await page.evaluate(beginLedgerExport);
 if(!Number.isSafeInteger(header.entryCount)||header.entryCount<0||header.entryCount>4096||header.summary.sealed!==true||Buffer.byteLength(header.prefix)+Buffer.byteLength(header.suffix)>CHUNK_CHARS)throw Error('ledger-export-header');
 const partial=filename+'.partial',hash=crypto.createHash('sha256');let fd,bytes=0,chunks=0,closed=false;
 try{
  fd=fs.openSync(partial,'wx');
  const write=text=>{const body=Buffer.from(text,'utf8');if(bytes+body.length>maxBytes)throw Error('external authored input ledger cap32MiB');let written=0;while(written<body.length){const count=fs.writeSync(fd,body,written,body.length-written);if(count<=0)throw Error('ledger-export-write-progress');written+=count;bytes+=count;}hash.update(body);chunks++;};
  write(header.prefix);
  for(let index=0;index<header.entryCount;index++){
   if(index)write(',');let offset=0;
   while(true){const chunk=await page.evaluate(readLedgerChunk,{index,offset,maxChars:CHUNK_CHARS});if(typeof chunk.text!=='string'||chunk.text.length>CHUNK_CHARS||!Number.isSafeInteger(chunk.nextOffset)||chunk.nextOffset<=offset||chunk.nextOffset!==offset+chunk.text.length||typeof chunk.done!=='boolean')throw Error('ledger-export-chunk');write(chunk.text);if(chunk.done)break;offset=chunk.nextOffset;}
  }
  write(header.suffix);fs.fsyncSync(fd);fs.closeSync(fd);closed=true;
  // link is an exclusive, same-filesystem publication; an existing destination
  // is never replaced. Failed/truncated attempts remain explicitly .partial.
  fs.linkSync(partial,filename);fs.unlinkSync(partial);
  const directory=fs.openSync(path.dirname(filename),'r');try{fs.fsyncSync(directory);}finally{fs.closeSync(directory);}
  return{summary:header.summary,bytes,chunks,sha256:hash.digest('hex')};
 }catch(error){if(fd!==undefined){error.ledgerPartialPath=partial;error.ledgerExportBytes=bytes;}throw error;}
 finally{if(fd!==undefined&&!closed)fs.closeSync(fd);}
}
module.exports={beginLedgerExport,readLedgerChunk,exportInputLedger};
