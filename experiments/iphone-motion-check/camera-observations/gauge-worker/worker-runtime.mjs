// SPDX-License-Identifier: MIT
import {createLiveGaugeConsumer} from '../../../../apps/mobile/src/indoor/live-gauge/consumer.mjs';
import {PROTOCOL,data,text,integer,freeze,parse,copyRead,header,sourceScope} from './protocol.mjs';

/** Executes in the WebView JS realm, never the recorder's React Native JS realm.
 * The source object is an explicit bridge clone, not shared native identity.
 */
export function createGaugeWorker({channel,post,now}){
 text(channel);let scope=null,owner=null,consumer=null,generation=0,last=-1,latest=null,busy=false,lastHello=0;
 function send(body){post(JSON.stringify({protocol:PROTOCOL,channel,...body}));}
 function close(){const previous=consumer;consumer=null;previous?.close();scope=null;owner=null;latest=null;last=-1;}
 return Object.freeze({
  ready(){send({kind:'available'});},
  receive(message){
   if(busy){close();send({kind:'failed',generation,reason:'worker-reentrant-message'});return;}
   busy=true;
   try{
    const row=parse(message);if(row.protocol!==PROTOCOL||row.channel!==channel)throw Error('worker-channel');
    if(row.kind==='hello'){
     const r=data(row,['protocol','channel','kind','helloId']);integer(r.helloId,1,1024);
     if(r.helloId<lastHello)return;
     if(r.helloId>lastHello){close();lastHello=r.helloId;}
     send({kind:'ready',helloId:r.helloId});
    }else if(row.kind==='init'){
     const r=data(row,['protocol','channel','kind','generation','owner','scope','model']);
     integer(r.generation,1);if(lastHello===0)throw Error('worker-hello-required');if(r.generation<=generation)throw Error('worker-old-generation');close();generation=r.generation;
     const proxy={};Object.defineProperty(proxy,'localFeatureSource',{value:freeze(r.scope),writable:false,configurable:false});scope=sourceScope(proxy);
     owner=freeze(data(r.owner,['ownerId','walkthroughId','navigationNonce','requestId','webSessionId','ownerEpoch']));Object.values(owner).forEach(v=>text(v));
     consumer=createLiveGaugeConsumer({enabled:true,owner,getCurrentOwner:()=>owner,model:r.model,onChange:e=>{latest=e;}});
     consumer.attachPipeline(proxy);send({kind:'initialized',generation,sourceEpoch:scope.epoch});
    }else if(row.kind==='read'){
     const r=data(row,['protocol','channel','kind','generation','read']);if(r.generation!==generation||!consumer||!scope)throw Error('worker-no-held-source');
     const read=copyRead(r.read,scope);if(read.readOrdinal!==last+1)throw Error('worker-read-order');last=read.readOrdinal;
     const before=now();consumer.onLocalFeatures(read);const after=now();
     const current=latest?.cameraGauge&&latest.currentSource?.readOrdinal===last?latest.cameraGauge:null;
     send({kind:'result',generation,sourceEpoch:scope.epoch,readOrdinal:last,readHeader:header(read),
      state:latest?.state??'unavailable',reason:latest?.reason??'worker-no-result',cameraGauge:current,
      estimatorSource:latest?.currentSource?.readOrdinal===last?latest.currentSource:null,
      timing:{clock:'isolated-js-performance',semantics:'processing-only-not-acquisition',beforeMs:before,afterMs:after}});
    }else if(row.kind==='close'){
     data(row,['protocol','channel','kind','generation']);if(row.generation<generation)return;if(row.generation!==generation)throw Error('worker-close-generation');close();send({kind:'closed',generation});
    }else throw Error('worker-command');
   }catch{close();send({kind:'failed',generation,reason:'worker-command-failed'});}
   finally{busy=false;}
  },
  close,
 });
}
