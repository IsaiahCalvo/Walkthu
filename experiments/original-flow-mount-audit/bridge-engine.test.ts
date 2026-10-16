// MIT. Authored current source, real mobile emitter/string bridge/web decoder/engine.
// No React camera/Worker/WASM/native device or GT is executed by these controls.
import {runInNewContext} from "node:vm";
import {describe,expect,it} from "vitest";
import {IndoorTrackingEngine,type IndoorTrackingEvent} from "@walkthrough/shared";
import {createOriginalFlowViewerSource} from "../../apps/mobile/src/features/capture/original-flow-viewer-source";
import {NativeViewerHostBridge,type NativeViewerRequest} from "../../apps/mobile/src/features/capture/NativeViewerHostBridge";
import {createNativeViewerProvider,type NativeViewerProviderEvent} from "../../apps/web/src/components/viewer/indoor-tracking/native-provider";
import {originalFlowViewerFixture} from "../../apps/web/src/components/viewer/indoor-tracking/native-provider-original-flow-fixture";
import type {NativeCaptureFrame} from "../../apps/mobile/src/features/capture/indoor-capture-controller";
import type {BasaltConditionalCandidate} from "../basalt-frontend-pipeline/rolling/provider";
import type {OriginalFlowSourceEvidence} from "../original-flow-native-runtime/controller.mjs";

type Fixture=ReturnType<typeof originalFlowViewerFixture>;
function setup(readOnly=false){
 const url="https://viewer.test/walkthroughs/walk";let viewerUrl=url;let now=10,serial=0,listener=(data:unknown,origin:string)=>{void data;void origin;},tick=()=>{};
 const engine=new IndoorTrackingEngine("web",{allowConditionalProviders:true,allowReceiptTimedProviderPoses:true});
 const accepted:IndoorTrackingEvent[]=[],events:NativeViewerProviderEvent[]=[],requests:(NativeViewerRequest|null)[]=[];
 let source:ReturnType<typeof createOriginalFlowViewerSource>|null=null,current:NativeViewerRequest|null=null;
 const window:Record<string,unknown>={dispatchEvent:(event:{data:unknown;origin:string})=>listener(event.data,event.origin)};
 const inject=(script:string)=>runInNewContext(script,{window,MessageEvent:class{constructor(_kind:string,props:unknown){Object.assign(this,props);}}});
 const bridge=new NativeViewerHostBridge({viewerUrl:url,ownerId:"owner",walkthroughId:"walk",readOnly,providerPortAvailable:true,nonce:()=>"native-navigation-at-least-thirty-two-characters",inject,
  onRequest:request=>{requests.push(request);current=request;if(request){const owned=request;source=createOriginalFlowViewerSource({epoch:"actual-source-instance-"+(++serial),nowMs:()=>now,onEvent:(event,diagnostic)=>{bridge.publish(owned,event,diagnostic);}});}else source?.retire("actual-request-unmounted");}});
 bridge.beginNavigation(url);inject(bridge.loaded(url)!);
 const provider=createNativeViewerProvider({scope:{ownerId:"owner",walkthroughId:"walk"},webSessionId:"web",nowSessionMs:()=>now,canReceive:()=>!readOnly,onEvent:event=>{events.push(event);accepted.push(event);engine.accept(event);},
  environment:{origin:"https://viewer.test",pathname:"/walkthroughs/walk",secureContext:true,descriptor:()=>window.__WALKTHU_NATIVE_VIEWER_V1__,visible:()=>true,id:()=>"request-"+(++serial),send:text=>bridge.receive(text,viewerUrl),listen:fn=>{listener=fn;return()=>{listener=()=>{};};},repeat:fn=>{tick=fn;return()=>{tick=()=>{};};}}});
 const emit=(f:Fixture,at:number)=>{now=at;tick();const input=f.diagnostic.sourceInput;const frame={token:f.diagnostic.raw.captureId,sessionEpoch:f.diagnostic.raw.clockEpoch,frameId:input.rawCameraFrameId,frameEpoch:input.rawCameraFrameEpoch,sourceClock:input.rawCameraSourceClock,receiptClock:input.rawCameraReceiptClock} as NativeCaptureFrame;
  return source!.accept(f.diagnostic.raw as unknown as BasaltConditionalCandidate,input as unknown as OriginalFlowSourceEvidence,frame);};
 const fix=(xPct:number)=>{const event:IndoorTrackingEvent={kind:"confirm-location",eventId:"manual-fix-"+(++serial),receivedSessionMs:now,clock:{id:"web",epoch:"web",value:now,unit:"ms",semantics:"receipt-only",mappedSessionMs:null,mappingErrorMs:null},physicalFloorId:"ground",page:{documentId:"actual-upload",assetId:"actual-current-asset",pageIndex:0,width:1000,height:500,xPct,yPct:.5}};accepted.push(event);return engine.accept(event);};
 return{engine,provider,bridge,events,accepted,requests,emit,fix,source:()=>source,current:()=>current,now:(value:number)=>{now=value;},browse:(query:string)=>{viewerUrl=url+query;const script=bridge.navigationChanged(viewerUrl,false);if(script)inject(script);},dispose:()=>{provider.dispose();bridge.dispose();}};
}

describe("independent mobile emitter to actual viewer engine integration",()=>{
 it("needs two manual fixes then projects later translation without rewriting large native clocks",async()=>{
  const h=setup();try{await h.provider.start();const f=originalFlowViewerFixture(1,1);expect(h.emit(f,20)).toBe(true);
   expect(h.engine.snapshot(20).lastConfirmedFix).toBeNull();expect(h.engine.snapshot(20).pageEstimate).toBeNull();h.fix(.1);
   h.emit(originalFlowViewerFixture(3,2),120);h.fix(.3);h.emit(originalFlowViewerFixture(4,3),220);
   expect(h.engine.snapshot(220).pageEstimate).toMatchObject({documentId:"actual-upload",assetId:"actual-current-asset",pageIndex:0,width:1000,height:500});
   expect(h.engine.snapshot(220).pageEstimate?.xPct).toBeCloseTo(.4);expect(h.engine.snapshot(220).pageEstimate?.yPct).toBeCloseTo(.5);
   expect(h.events[0].nativeViewer.sourceEvent?.clock).toMatchObject({id:"original-flow-js-receipt",semantics:"receipt-only",mappedSessionMs:null,mappingErrorMs:null});
   expect(h.events[0].nativeViewer.diagnostic?.sourceInput).toEqual(f.diagnostic.sourceInput);
   expect(h.events[0].clock).toMatchObject({id:"native-viewer-web-receipt",value:20,mappedSessionMs:null,mappingErrorMs:null});
   expect(h.accepted.filter(e=>e.kind==="confirm-location")).toHaveLength(2);
  }finally{h.dispose();}
 });
 it("same-walk query/page/hash browsing preserves request, physical registration and fixes",async()=>{
  const h=setup();try{await h.provider.start();h.emit(originalFlowViewerFixture(1,1),20);h.fix(.1);h.emit(originalFlowViewerFixture(3,2),120);h.fix(.3);const request=h.current();
   h.browse("?page=2#annotation");h.emit(originalFlowViewerFixture(4,3),220);
   expect(h.current()).toBe(request);expect(h.engine.snapshot(220).pageEstimate?.pageIndex).toBe(0);expect(h.engine.snapshot(220).lastConfirmedFix?.page.pageIndex).toBe(0);
   expect(h.engine.snapshot(220).pageEstimate?.xPct).toBeCloseTo(.4);expect(h.accepted.filter(e=>e.kind==="confirm-location")).toHaveLength(2);
  }finally{h.dispose();}
 });
 it("retiring web ownership invalidates a registered source and all late native callbacks",async()=>{
  const h=setup();try{await h.provider.start();h.emit(originalFlowViewerFixture(1,1),20);h.fix(.1);h.emit(originalFlowViewerFixture(3,2),120);h.fix(.3);h.emit(originalFlowViewerFixture(4,3),220);
   const old=h.source()!;await h.provider.stop();expect(h.current()).toBeNull();expect(old.isRetired()).toBe(true);expect(h.engine.snapshot(220).pageEstimate).toBeNull();
   const n=h.events.length;h.emit(originalFlowViewerFixture(5,4),320);expect(h.events).toHaveLength(n);
   await h.provider.start();h.emit(originalFlowViewerFixture(6,5),420);expect(h.engine.snapshot(420).pageEstimate).toBeNull();expect(h.engine.snapshot(420).registrationProgress).toBe("needs-first-fix");
  }finally{h.dispose();}
 });
 it("native model/world change emits loss through the bridge instead of reviving registration",async()=>{
  const h=setup();try{await h.provider.start();h.emit(originalFlowViewerFixture(1,1),20);h.fix(.1);h.emit(originalFlowViewerFixture(3,2),120);h.fix(.3);
   const f=originalFlowViewerFixture(4,3);f.diagnostic.raw.worldEpoch="new-world";f.diagnostic.raw.frameEpoch="new-world";
   expect(h.emit(f,220)).toBe(false);expect(h.source()?.isRetired()).toBe(true);expect(h.provider.isRunning()).toBe(false);expect(h.engine.snapshot(220).pageEstimate).toBeNull();
   expect(h.events.at(-1)).toMatchObject({kind:"signal-status",status:"unknown"});
  }finally{h.dispose();}
 });
 it("independent web source-registration rejection clears the already aligned mobile source",async()=>{
  const h=setup();try{await h.provider.start();h.emit(originalFlowViewerFixture(1,1),20);h.fix(.1);h.emit(originalFlowViewerFixture(3,2),120);h.fix(.3);
   const f=originalFlowViewerFixture(4,3);f.diagnostic.sourceInput.contributingNativeSources[0].registrationEpoch="foreign";h.emit(f,220);
   expect(h.provider.isRunning()).toBe(false);expect(h.source()?.isRetired()).toBe(true);expect(h.engine.snapshot(220).pageEstimate).toBeNull();
   expect(h.events.filter(e=>e.kind==="provider-pose"&&e.pose.tracking==="tracking")).toHaveLength(2);
  }finally{h.dispose();}
 });
 it("read-only scope creates no native request or source and emits no fix",async()=>{
  const h=setup(true);try{expect(await h.provider.start()).toBe(false);expect(h.requests).toHaveLength(0);expect(h.source()).toBeNull();expect(h.accepted).toHaveLength(0);}finally{h.dispose();}
 });
});
