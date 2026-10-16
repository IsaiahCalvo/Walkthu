// SPDX-License-Identifier: MIT
import{Worker}from'node:worker_threads';
const OWNER='walkthu-node-owned-public-worker/v1';
export function nodeWorkerPorts({origin,scriptPin,bootstrap,Thread=Worker}){
 const owned=[];
 class OwnedPort{
  constructor(url){if(url!==origin+'/native-worker.js')throw Error('node-worker-url');this.onmessage=null;this.onerror=null;this.requested=false;this.exited=false;this.observations=[];this.thread=new Thread(bootstrap,{workerData:{origin,scriptUrl:url,scriptSha256:scriptPin.sha256,scriptBytes:scriptPin.bytes},resourceLimits:{maxOldGenerationSizeMb:256,maxYoungGenerationSizeMb:64,stackSizeMb:8}});owned.push(this);this.exit=new Promise(resolve=>this.thread.once('exit',code=>{this.exited=true;this.exitCode=code;resolve(code);}));this.thread.on('error',error=>this.onerror?.(error));this.thread.on('message',data=>{if(this.requested)return;if(data?.nodeOwner===OWNER){if(this.observations.length>=512||data.scriptSha256!==scriptPin.sha256||data.realm!=='node-worker-thread'||!Number.isFinite(data.monotonicMs)||!Number.isFinite(data.timeOrigin)||!Number.isFinite(data.memory?.rss)||!Number.isFinite(data.usage?.maxRSS)){this.onerror?.(Error('node-ownership-metadata'));return;}this.observations.push(data);return;}this.onmessage?.({data});});}
  postMessage(value){if(this.requested)throw Error('node-worker-retired');this.thread.postMessage(value);}
  terminate(){if(!this.requested){this.requested=true;this.onmessage=null;this.onerror=null;this.termination=this.thread.terminate();}return this.termination;}
 }
 async function retireAll(){const records=[];for(const owner of owned){owner.terminate();let timer;try{await Promise.race([owner.exit,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('node-worker-exit5000')),5000);})]);}finally{clearTimeout(timer);}records.push({terminationRequested:owner.requested,exitObserved:owner.exited,exitCode:owner.exitCode,observations:owner.observations});}return records;}
 return Object.freeze({WorkerClass:OwnedPort,owned,retireAll});
}
