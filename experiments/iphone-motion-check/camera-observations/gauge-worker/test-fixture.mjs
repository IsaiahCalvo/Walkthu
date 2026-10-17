import pipelineModule from '../pipeline.js';
import processing from '../live-gauge-processing.json' with {type:'json'};
import {createIsolatedGaugeBridge} from './host-bridge.mjs';
import {createGaugeWorker} from './worker-runtime.mjs';
import {PROVISIONAL_GEOMETRY_CAMERA_MODEL as model} from './model.mjs';
export const I=[1,0,0,0,1,0,0,0,1],a=.035,R=[Math.cos(a),0,Math.sin(a),0,1,0,-Math.sin(a),0,Math.cos(a)];
export function producer(){return pipelineModule.createCameraObservationPipeline({gl:{},sessionKey:'authored-worker-source',readbackProfile:'geometry320-v1',Tracker:class{reset(){}},localProcessingDeclaration:{protocol:'walkthu-go-declared-processing-source/v1',processingImplementationSha256:processing.processingImplementationSha256}});}
export function points(rotation,t){const out=[];for(let r=0;r<6;r++)for(let c=0;c<10;c++){
 const X=[(c-4.5)*.4,(r-2.5)*.45,4+((c*7+r*3)%11)*.32],q=[0,1,2].map(i=>rotation.slice(i*3,i*3+3).reduce((s,x,k)=>s+x*X[k],t[i]));
 out.push({id:r*10+c,point:[240*q[0]/q[2]+160,240*q[1]/q[2]+120]});}return out;}
export function read(p,n,features=[]){const s=p.localFeatureSource;return{protocol:'walkthu-go-local-feature-read/v1',epoch:s.epoch,readOrdinal:n,imageFrameId:s.imageFrameId,pixelTransformId:s.pixelTransformId,width:s.width,height:s.height,state:features.length?'observed':n===0?'seeded':'unknown',receiptClock:{id:'expo-js-performance',epoch:s.epoch,unit:'ms',semantics:'receipt-only',beforeMs:n*125,afterMs:n*125+.01,acquisitionQualified:false},captureTimestamp:null,nativeFrameId:null,features};}
export function fixture(options={}){
 let clock=100,id=0,hold=false;const wire=[],responses=[],events=[],timers=new Map();
 const host=createIsolatedGaugeBridge({sessionKey:'authored-worker-recording',model,onChange:e=>{events.push(e);},send:message=>{wire.push(message);},now:()=>clock,setTimer:(fn,ms)=>{const token=++id;timers.set(token,{fn,ms});return token;},clearTimer:token=>timers.delete(token),...options});
 const worker=createGaugeWorker({channel:host.channel,post:message=>{responses.push(message);if(!hold)host.receive(message);},now:()=>clock});
 function flush(){let count=0;while(wire.length){if(++count>1000)throw Error('fixture-wire-cycle');worker.receive(wire.shift());}}
 return{host,worker,wire,responses,events,timers,flush,holdResponses:value=>{hold=value;},setClock:v=>{clock=v;},fire:token=>{const t=timers.get(token);timers.delete(token);t.fn();},start(p=producer()){host.setActive(true);host.transportAttached();worker.ready();host.attachPipeline(p);flush();return p;}};
}
export function walk(f,p){for(const[n,features]of[[0,[]],[1,points(I,[0,0,0])],[2,points(R,[.7,.04,.03])],[3,points(R,[.4,.04,.03])]]){f.setClock(n*125+100);f.host.onLocalFeatures(read(p,n,features));f.flush();}}
