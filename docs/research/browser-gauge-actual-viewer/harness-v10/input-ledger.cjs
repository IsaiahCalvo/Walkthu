/* Authored fixture instrumentation only. No application or numerical imports. */
'use strict';
/* Supported scope is known SDK-owned, main-realm data graphs. Proxies and
 * general host objects are unsupported: browser JS cannot reliably identify
 * arbitrary proxies without potentially executing their traps. This preflight
 * guarantees no own accessor invocation only for that declared nonproxy scope.
 */
function assertOwnedDataGraph(root){
 const seen=new Set();let values=0;
 function refuse(reason){const error=new Error('unsupported-authored-ledger-input');error.ledgerReason=reason;throw error;}
 function visit(value,depth){
  if(depth>64||++values>200000)refuse('unsupported-input-complexity');
  if(value===null||['undefined','boolean','string','number','bigint'].includes(typeof value))return;
  if(typeof value!=='object')refuse('unsupported-input-type');if(seen.has(value))return;seen.add(value);
  const proto=Object.getPrototypeOf(value),shared=typeof SharedArrayBuffer==='function'?SharedArrayBuffer.prototype:null;
  if(shared!==null&&proto===shared)refuse('unsupported-shared-array-buffer');
  const typed=['Int8Array','Uint8Array','Uint8ClampedArray','Int16Array','Uint16Array','Int32Array','Uint32Array','Float32Array','Float64Array','BigInt64Array','BigUint64Array'].some(name=>typeof globalThis[name]==='function'&&proto===globalThis[name].prototype);
  const array=Array.isArray(value)&&proto===Array.prototype,buffer=proto===ArrayBuffer.prototype,view=proto===DataView.prototype||typed;
  if(!array&&!buffer&&!view&&proto!==Object.prototype&&proto!==null)refuse('unsupported-prototype-or-host-object');
  if(buffer){const get=Object.getOwnPropertyDescriptor(ArrayBuffer.prototype,'byteLength').get;if(get.call(value)>2097152)refuse('unsupported-input-buffer-cap');const resizable=Object.getOwnPropertyDescriptor(ArrayBuffer.prototype,'resizable')?.get;if(resizable&&resizable.call(value))refuse('unsupported-resizable-array-buffer');}
  if(view){const parent=proto===DataView.prototype?DataView.prototype:Object.getPrototypeOf(Uint8Array.prototype);const get=Object.getOwnPropertyDescriptor(parent,'byteLength').get;if(get.call(value)>2097152)refuse('unsupported-input-buffer-cap');const backing=Object.getOwnPropertyDescriptor(parent,'buffer').get.call(value);visit(backing,depth+1);}
  const descriptors=Object.getOwnPropertyDescriptors(value);
  for(const key of Reflect.ownKeys(descriptors)){if(typeof key!=='string')refuse('unsupported-symbol-key');const descriptor=descriptors[key];if(!Object.prototype.hasOwnProperty.call(descriptor,'value'))refuse('unsupported-own-accessor');}
  for(const descriptor of Object.values(descriptors))visit(descriptor.value,depth+1);
 }
 visit(root,0);
}
function routeOwnProtocol(message,expected){
 try{if(message===null||typeof message!=='object')return'other';const descriptor=Object.getOwnPropertyDescriptor(message,'protocol');if(!descriptor)return'other';if(!Object.prototype.hasOwnProperty.call(descriptor,'value'))return'unsupported';return descriptor.value===expected?'gauge':'other';}catch{return'unsupported';}
}
function encodeMessage(root){
 const seen=new Map();let values=0;
 function enc(value,depth){
  if(depth>64||++values>200000)throw Error('ledger-message-complexity');
  if(value===null)return{t:'null'};
  switch(typeof value){
   case'undefined':return{t:'undefined'};
   case'boolean':return{t:'boolean',v:value};
   case'string':if(value.length>2097152)throw Error('ledger-message-string-cap');return{t:'string',v:value};
   case'number':return{t:'number',v:Number.isNaN(value)?'NaN':value===Infinity?'Infinity':value===-Infinity?'-Infinity':Object.is(value,-0)?'-0':value};
   case'bigint':return{t:'bigint',v:String(value)};
   case'object':break;
   default:throw Error('ledger-message-type');
  }
  if(seen.has(value))return{t:'ref',v:seen.get(value)};
  const id=seen.size;seen.set(value,id);
  if(Array.isArray(value))return{t:'array',i:id,length:value.length,v:Object.keys(value).map(key=>[key,enc(value[key],depth+1)])};
  if(value instanceof ArrayBuffer){const bytes=new Uint8Array(value);if(bytes.byteLength>2097152)throw Error('ledger-buffer-cap');return{t:'array-buffer',i:id,v:Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('')};}
  if(ArrayBuffer.isView(value))return{t:value instanceof DataView?'data-view':'typed-array',i:id,ctor:value.constructor.name,offset:value.byteOffset,length:value instanceof DataView?value.byteLength:value.length,buffer:enc(value.buffer,depth+1)};
  const proto=Object.getPrototypeOf(value);if(proto!==Object.prototype&&proto!==null)throw Error('ledger-unsupported-clone-type');
  return{t:'object',i:id,nullPrototype:proto===null,v:Object.keys(value).map(key=>[key,enc(value[key],depth+1)])};
 }
 return{schema:'walkthu-authored-worker-message-graph/v1',root:enc(root,0)};
}
function decodeMessage(encoded){
 if(encoded?.schema!=='walkthu-authored-worker-message-graph/v1')throw Error('ledger-codec-schema');
 const refs=new Map();
 function dec(node){
  if(node.t==='null')return null;if(node.t==='undefined')return undefined;if(node.t==='boolean'||node.t==='string')return node.v;
  if(node.t==='number')return node.v==='NaN'?NaN:node.v==='Infinity'?Infinity:node.v==='-Infinity'?-Infinity:node.v==='-0'?-0:node.v;
  if(node.t==='bigint')return BigInt(node.v);if(node.t==='ref'){if(!refs.has(node.v))throw Error('ledger-forward-reference');return refs.get(node.v);}
  let out;
  if(node.t==='array'){out=new Array(node.length);refs.set(node.i,out);for(const[key,value]of node.v)Object.defineProperty(out,key,{value:dec(value),enumerable:true,writable:true,configurable:true});return out;}
  if(node.t==='object'){out=node.nullPrototype?Object.create(null):{};refs.set(node.i,out);for(const[key,value]of node.v)Object.defineProperty(out,key,{value:dec(value),enumerable:true,writable:true,configurable:true});return out;}
  if(node.t==='array-buffer'){out=Uint8Array.from(node.v.match(/../g)??[],x=>parseInt(x,16)).buffer;refs.set(node.i,out);return out;}
  if(node.t==='typed-array'||node.t==='data-view'){const buffer=dec(node.buffer),allowed=['Int8Array','Uint8Array','Uint8ClampedArray','Int16Array','Uint16Array','Int32Array','Uint32Array','Float32Array','Float64Array','BigInt64Array','BigUint64Array'];if(node.t==='data-view')out=new DataView(buffer,node.offset,node.length);else{if(!allowed.includes(node.ctor))throw Error('ledger-typed-array-constructor');out=new globalThis[node.ctor](buffer,node.offset,node.length);}refs.set(node.i,out);return out;}
  throw Error('ledger-codec-node');
 }
 return dec(encoded.root);
}
function createInputLedger(options={}){
 const maxMessages=options.maxMessages??4096,maxBytes=options.maxBytes??33554432;
 if(!Number.isSafeInteger(maxMessages)||maxMessages<1||!Number.isSafeInteger(maxBytes)||maxBytes<4096)throw Error('ledger-bounds');
 const entries=[],failures=[],encoder=new TextEncoder();let sealed=false,reservedBytes=Math.min(65536,Math.floor(maxBytes/4)),attempted=0,posted=0,thrown=0;
 const overhead={cloneMs:{n:0,sum:0,max:0},encodeAndAccountMs:{n:0,sum:0,max:0},prePostMs:{n:0,sum:0,max:0},nativePostMs:{n:0,sum:0,max:0}};
 function add(key,n){overhead[key].n++;overhead[key].sum+=n;overhead[key].max=Math.max(overhead[key].max,n);}
 function fail(reason){if(failures.length<64)failures.push(reason);}
 function transferInfo(args){const value=args[1],list=Array.isArray(value)?value:value&&Array.isArray(value.transfer)?value.transfer:null;return{argumentCount:args.length,shape:args.length<2?'absent':Array.isArray(value)?'list':value&&typeof value==='object'?'options':'other',count:list?.length??null,kinds:list?.slice(0,64).map(x=>x?.constructor?.name??typeof x)??null,snapshotBoundary:'before-actual-post-no-transfer-applied-to-instrumentation-clone'};}
 function begin(worker,args){
  const started=performance.now();attempted++;
  if(sealed){fail('post-after-ledger-seal');return{started,item:null};}
  if(entries.length>=maxMessages){fail('message-count-overflow');return{started,item:null};}
  try{
   assertOwnedDataGraph(args);const cloned=structuredClone(args),cloneDone=performance.now();add('cloneMs',cloneDone-started);
   const callArguments=encodeMessage(cloned),item={sequence:attempted,worker,callArguments,literalBoundary:'structured-cloned-complete-argument-array-before-native-call',transfer:transferInfo(args),postOutcome:{state:'pending',delivery:'unverified-until-actual-response'},instrumentation:{cloneMs:cloneDone-started,encodeAndAccountMs:null,prePostMs:null,nativePostMs:null}};
   const size=encoder.encode(JSON.stringify(item)).byteLength+1024;if(size>2097152){fail('single-message-byte-overflow');return{started,item:null};}if(reservedBytes+size>maxBytes){fail('ledger-byte-overflow');return{started,item:null};}
   reservedBytes+=size;entries.push(item);const done=performance.now();item.instrumentation.encodeAndAccountMs=done-cloneDone;item.instrumentation.prePostMs=done-started;add('encodeAndAccountMs',done-cloneDone);return{started,item};
  }catch(error){fail(typeof error?.ledgerReason==='string'?error.ledgerReason:'literal-clone-or-lossless-encoding-failed');return{started,item:null};}
 }
 function beforePost(token){if(!token)return;token.beforePost=performance.now();const elapsed=token.beforePost-token.started;add('prePostMs',elapsed);if(token.item)token.item.instrumentation.prePostMs=elapsed;}
 function safeErrorName(error){try{return typeof error?.name==='string'?error.name.slice(0,120):'UNKNOWN';}catch{return'UNKNOWN';}}
 function finish(token,threw,error){
  const elapsed=performance.now()-(token?.beforePost??token?.started??performance.now());add('nativePostMs',elapsed);
  if(threw){thrown++;if(token?.item)token.item.postOutcome={state:'threw',errorName:safeErrorName(error),delivery:'not-proven'};}
  else{posted++;if(token?.item)token.item.postOutcome={state:'returned',delivery:'unverified-until-actual-response'};}
  if(token?.item)token.item.instrumentation.nativePostMs=elapsed;
 }
 function summary(){return{schema:'walkthu-authored-worker-input-ledger-summary/v1',complete:failures.length===0,sealed,attemptedMessages:attempted,capturedMessages:entries.length,normalPostReturns:posted,postThrows:thrown,reservedBytes,maxBytes,maxMessages,failures:failures.slice(),overhead,authority:'authored-pre-post-message-clone-and-call-outcome-only-not-worker-delivery-or-acquisition-time'};}
 return{begin,beforePost,finish,summary,unsupportedInput(){fail('unreadable-protocol-accessor-or-unsupported-graph');},instrumentationFailure(){fail('instrumentation-hook-failed');},seal(){sealed=true;return{schema:'walkthu-authored-worker-input-ledger/v1',scope:'authored-cloud-Canvas-only-never-customer-or-phone-traces',summary:summary(),entries};}};
}
function forwardWithLedger(post,receiver,args,ledger,worker,observeValidated){
 let token;
 const recordFailure=()=>{try{ledger.instrumentationFailure();}catch{}};
 try{token=ledger.begin(worker,args);}catch{recordFailure();}
 if(token?.item&&observeValidated){try{observeValidated();}catch{recordFailure();}}
 try{ledger.beforePost(token);}catch{recordFailure();}
 try{const value=Reflect.apply(post,receiver,args);try{ledger.finish(token,false,null);}catch{recordFailure();}return value;}
 catch(error){try{ledger.finish(token,true,error);}catch{recordFailure();}throw error;}
}
module.exports={assertOwnedDataGraph,routeOwnProtocol,encodeMessage,decodeMessage,createInputLedger,forwardWithLedger};
