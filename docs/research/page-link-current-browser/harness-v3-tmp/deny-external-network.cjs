/* Harness-only transport refusal. App/CSS/font source and fallback stay genuine.
 * Node net/tls cover http(s), fetch/undici and normal worker/child preload paths.
 * This is not an OS network sandbox or a guarantee against native socket calls. */
'use strict';
const fs=require('node:fs');
const net=require('node:net');
const tls=require('node:tls');
const dns=require('node:dns');
const {syncBuiltinESMExports}=require('node:module');
const log=process.env.PAGE_LINK_NETWORK_REFUSAL_LOG;
let refusals=0;
function deny(kind,host,port){
  const safe=typeof host==='string'&&/^[a-zA-Z0-9.:[\]_-]{1,128}$/.test(host)?host:'unrecognized-host';
  if(log&&refusals++<32){
    try{if(!fs.existsSync(log)||fs.statSync(log).size<32768)fs.appendFileSync(log,JSON.stringify({pid:process.pid,kind,host:safe,port:Number.isInteger(+port)&&+port>=0&&+port<=65535?+port:null})+'\n');}catch{}
  }
  const e=Error('Walkthu cloud QA denied external '+kind+' before I/O');e.code='WALKTHU_QA_EXTERNAL_NETWORK_DENIED';throw e;
}
function loopback(host){return typeof host==='string'&&['127.0.0.1','::1','[::1]','localhost'].includes(host.toLowerCase());}
function checkConnect(kind,args){
  let first=args[0];if(Array.isArray(first))first=first[0];
  if(first&&typeof first==='object'){
    if(typeof first.path==='string'&&first.port===undefined)return args; // Local IPC, no network endpoint.
    const host=first.host??'localhost';if(!loopback(host))deny(kind,host,first.port);
    const normalized={...first,host:host==='[::1]'?'::1':host.toLowerCase()==='localhost'?'127.0.0.1':host};
    return Array.isArray(args[0])?[[normalized,...args[0].slice(1)],...args.slice(1)]:[normalized,...args.slice(1)];
  }
  if(typeof first==='number'||typeof first==='string'){
    if(typeof first==='string'&&!/^\d+$/.test(first))return args; // Node's local Unix socket form.
    const host=typeof args[1]==='string'?args[1]:'localhost';if(!loopback(host))deny(kind,host,first);
    const normalized=host==='[::1]'?'::1':host.toLowerCase()==='localhost'?'127.0.0.1':host;
    return typeof args[1]==='string'?[first,normalized,...args.slice(2)]:[first,normalized,...args.slice(1)];
  }
  deny(kind,'unrecognized-arguments',null);
}
const socketConnect=net.Socket.prototype.connect;
net.Socket.prototype.connect=function(...args){return Reflect.apply(socketConnect,this,checkConnect('socket-connect',args));};
const tlsConnect=tls.connect;
tls.connect=function(...args){return Reflect.apply(tlsConnect,this,checkConnect('tls-connect',args));};
function lookup(host,options,callback){
  if(!loopback(host))return deny('dns-lookup',host,null);
  if(typeof options==='function'){callback=options;options={};}
  options=options??{};const family=typeof options==='number'?options:options.family;
  const address=host.includes(':')||family===6?'::1':'127.0.0.1',actual=address==='::1'?6:4;
  process.nextTick(()=>callback(null,options.all?[{address,family:actual}]:address,actual));
}
dns.lookup=lookup;
dns.promises.lookup=async function(host,options){return new Promise((resolve,reject)=>lookup(host,options??{},(e,address,family)=>e?reject(e):resolve(typeof address==='string'?{address,family}:address)));};
function patchResolvers(target,promise){
  for(const name of Object.getOwnPropertyNames(target)){
    if(!/^(resolve|reverse|lookupService)/.test(name)||typeof target[name]!=='function')continue;
    target[name]=promise?async function(host){return deny('dns-'+name,host,null);}:function(host){return deny('dns-'+name,host,null);};
  }
}
patchResolvers(dns,false);patchResolvers(dns.Resolver.prototype,false);
patchResolvers(dns.promises,true);patchResolvers(dns.promises.Resolver.prototype,true);
syncBuiltinESMExports();
