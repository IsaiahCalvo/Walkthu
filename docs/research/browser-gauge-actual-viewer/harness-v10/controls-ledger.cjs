/* UNRUN source controls; fake forwarding is never an actual Worker claim. */
'use strict';
const assert=require('node:assert/strict');
const {assertOwnedDataGraph,routeOwnProtocol,encodeMessage,decodeMessage,createInputLedger,forwardWithLedger}=require('./input-ledger.cjs');
const results=[];function control(name,fn){fn();results.push({name,passed:true});}
control('literal pre-post snapshot preserves graph and source values while forwarding exact references',()=>{
 const ledger=createInputLedger(),receiver={},features=[{id:'authored-feature',point:[1,2]}],sparse=new Array(3);sparse[2]=undefined;
 const message={protocol:'authored-protocol',features,alias:features,model:{focal:NaN,zero:-0,sparse},receipt:{beforeMs:123,afterMs:123}};message.self=message;const args=[message,[]],returnValue={authored:true};
 const result=forwardWithLedger(function(...actual){assert.equal(this,receiver);assert.equal(actual[0],message);assert.equal(actual[1],args[1]);message.features[0].point[0]=99;return returnValue;},receiver,args,ledger,7);
 assert.equal(result,returnValue);const exported=ledger.seal(),copy=decodeMessage(exported.entries[0].callArguments)[0];assert.equal(copy.features[0].point[0],1);assert.equal(copy.alias,copy.features);assert.equal(copy.self,copy);assert(Number.isNaN(copy.model.focal));assert(Object.is(copy.model.zero,-0));assert.equal(0 in copy.model.sparse,false);assert.equal(2 in copy.model.sparse,true);assert.equal(copy.receipt.beforeMs,123);assert.equal(exported.summary.complete,true);
});
control('native throw identity and failed-post status survive without altering forwarding',()=>{
 for(const error of[new Error('authored-native-error'),null]){const ledger=createInputLedger();let observed=false;try{forwardWithLedger(()=>{throw error;},{},[{id:'authored'}],ledger,0);}catch(actual){observed=true;assert.equal(actual,error);}assert(observed);const out=ledger.seal();assert.equal(out.summary.postThrows,1);assert.equal(out.entries[0].postOutcome.state,'threw');assert.equal(out.summary.complete,true);}
});
control('bounded overflow is incomplete while actual forwarding continues',()=>{
 const ledger=createInputLedger({maxMessages:1,maxBytes:65536});let posts=0;const post=()=>++posts;assert.equal(forwardWithLedger(post,{},[{id:1}],ledger,0),1);assert.equal(forwardWithLedger(post,{},[{id:2}],ledger,0),2);const out=ledger.seal();assert.equal(out.entries.length,1);assert.equal(out.summary.complete,false);assert(out.summary.failures.includes('message-count-overflow'));assert.equal(posts,2);
});
control('clone failure is explicit and cannot replace successful actual post behavior',()=>{
 const ledger=createInputLedger(),message={invalidForWorker:()=>{}};let posts=0;forwardWithLedger(arg=>{assert.equal(arg,message);posts++;},{},[message],ledger,0);const out=ledger.seal();assert.equal(posts,1);assert.equal(out.entries.length,0);assert.equal(out.summary.complete,false);assert(out.summary.failures.includes('unsupported-input-type'));
});
control('message bytes are captured before genuine JS transfer detachment',()=>{
 const ledger=createInputLedger(),buffer=Uint8Array.from([1,2,3]).buffer,message={buffer,model:new Float32Array([1.5,2.5])},transfer=[buffer];
 forwardWithLedger((actual,list)=>{assert.equal(actual,message);assert.equal(list,transfer);structuredClone(actual,{transfer:list});},{},[message,transfer],ledger,0);assert.equal(buffer.byteLength,0);const out=ledger.seal(),decodedArgs=decodeMessage(out.entries[0].callArguments),copy=decodedArgs[0];assert.deepEqual([...new Uint8Array(copy.buffer)],[1,2,3]);assert.deepEqual([...copy.model],[1.5,2.5]);assert.equal(decodedArgs[1][0],copy.buffer);assert.equal(out.entries[0].transfer.shape,'list');assert.equal(out.entries[0].transfer.count,1);assert.equal(out.summary.complete,true);
});
control('own accessors never run in capture preflight; actual post still runs exactly once',()=>{
 let reads=0,posts=0,observerCalls=0;const message={protocol:'authored'};Object.defineProperty(message,'features',{enumerable:true,get(){reads++;return[{id:'authored-feature',point:[reads,2]}];}});
 const ledger=createInputLedger(),receiver={},args=[message];assert.equal(routeOwnProtocol(message,'authored'),'gauge');assert.equal(reads,0);
 const returned=forwardWithLedger(function(actual){posts++;assert.equal(this,receiver);assert.equal(actual,message);assert.equal(reads,0);structuredClone(actual);return'actual-return';},receiver,args,ledger,0,()=>{observerCalls++;});
 assert.equal(returned,'actual-return');assert.equal(posts,1);assert.equal(reads,1);assert.equal(observerCalls,0);const out=ledger.seal();assert.equal(out.entries.length,0);assert.equal(out.summary.complete,false);assert(out.summary.failures.includes('unsupported-own-accessor'));
 let protocolReads=0;const dynamic={get protocol(){protocolReads++;return'authored';}};assert.equal(routeOwnProtocol(dynamic,'authored'),'unsupported');assert.equal(protocolReads,0);
});
control('SharedArrayBuffer and shared views remain unknown while actual forwarding is unchanged',()=>{
 assert.equal(typeof SharedArrayBuffer,'function','this authored Node qualification requires actual SharedArrayBuffer support');
 for(const asView of[false,true]){const buffer=new SharedArrayBuffer(4),value=asView?new Uint8Array(buffer):buffer,message={protocol:'authored',value},ledger=createInputLedger();let posts=0;const returned=forwardWithLedger(actual=>{posts++;assert.equal(actual,message);structuredClone(actual);return 17;},{},[message],ledger,0);const out=ledger.seal();assert.equal(returned,17);assert.equal(posts,1);assert.equal(out.entries.length,0);assert.equal(out.summary.complete,false);assert(out.summary.failures.includes('unsupported-shared-array-buffer'));}
});
console.log(JSON.stringify({passed:true,controls:results,authority:'Authored clone/forwarding/overflow controls only; no actual Worker, browser, capture accuracy or scheduling qualification'}));
