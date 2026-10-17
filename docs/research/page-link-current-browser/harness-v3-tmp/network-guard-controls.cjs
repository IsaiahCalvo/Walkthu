/* No network I/O: replace underlying Node entrypoints with throwing sentinels
 * before importing the actual guard. These controls cannot contact a host. */
'use strict';
const assert=require('node:assert/strict'),net=require('node:net'),tls=require('node:tls'),dns=require('node:dns');
let raw=0;
function sentinel(){raw++;throw Error('raw-sentinel-no-I/O');}
net.Socket.prototype.connect=sentinel;tls.connect=sentinel;
for(const target of [dns,dns.Resolver.prototype,dns.promises,dns.promises.Resolver.prototype])for(const k of Object.getOwnPropertyNames(target))if(/^(lookup|resolve|reverse)/.test(k)&&typeof target[k]==='function')target[k]=sentinel;
require('./deny-external-network.cjs');
const code='WALKTHU_QA_EXTERNAL_NETWORK_DENIED',tests=[];
function check(name,action){assert.throws(action,e=>e.code===code,name);tests.push(name);}
(async()=>{
 check('net-hostname',()=>new net.Socket().connect({host:'blocked.example',port:443}));
 check('net-external-IP',()=>new net.Socket().connect(443,'192.0.2.1'));
 check('tls-hostname',()=>tls.connect({host:'blocked.example',port:443}));
 check('http-hostname',()=>require('node:http').request('http://blocked.example/'));
 check('https-font-host',()=>require('node:https').request('https://fonts.googleapis.com/'));
 check('DNS-callback',()=>dns.lookup('blocked.example',()=>{}));
 check('DNS-resolver',()=>new dns.Resolver().resolve4('blocked.example',()=>{}));
 await assert.rejects(dns.promises.lookup('blocked.example'),e=>e.code===code);tests.push('DNS-promises');
 await assert.rejects(new dns.promises.Resolver().resolve4('blocked.example'),e=>e.code===code);tests.push('DNS-promises-resolver');
 await assert.rejects(fetch('https://blocked.example/'),e=>e.cause?.code===code);tests.push('fetch-undici');
 assert.equal(raw,0,'all external paths refused before raw socket/DNS sentinel');
 const local=await dns.promises.lookup('localhost');assert.deepEqual(local,{address:'127.0.0.1',family:4});tests.push('localhost-no-DNS');
 assert.throws(()=>new net.Socket().connect({host:'localhost',port:3067}),/raw-sentinel-no-I\/O/);assert.equal(raw,1);tests.push('loopback-retains-real-transport');
 console.log(JSON.stringify({schema:'walkthu-page-link-network-guard-controls/v1',passed:true,count:tests.length,tests,externalRawCalls:0,loopbackRawCalls:1,networkIO:false}));
})().catch(e=>{console.error(e);process.exitCode=1;});
