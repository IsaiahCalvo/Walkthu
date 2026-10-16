// SPDX-License-Identifier: MIT
import {IndoorTrackingEngine} from "@walkthrough/shared";
import type {IndoorTrackingEvent} from "@walkthrough/shared";
import {runInNewContext} from "node:vm";
import {describe,expect,it,vi} from "vitest";
import {createOriginalFlowViewerSource} from "./original-flow-viewer-source";
import {NativeViewerHostBridge,type NativeViewerRequest} from "./NativeViewerHostBridge";
import {createNativeViewerProvider,type NativeViewerProviderEvent} from "../../../../web/src/components/viewer/indoor-tracking/native-provider";
import {originalFlowViewerEvidence} from "../../../../web/src/components/viewer/indoor-tracking/native-provider-original-flow";
import {genericOriginalFlowViewerFixture,originalFlowViewerFixture} from "../../../../web/src/components/viewer/indoor-tracking/native-provider-original-flow-fixture";
import type {NativeCaptureFrame} from "./indoor-capture-controller";
import type {BasaltConditionalCandidate} from "../../../../../experiments/basalt-frontend-pipeline/rolling/provider";
import type {OriginalFlowSourceEvidence} from "../../../../../experiments/original-flow-native-runtime/controller.mjs";
function fixture(xM=1,ordinal=1){const f=originalFlowViewerFixture(xM,ordinal);return{candidate:f.diagnostic.raw as unknown as BasaltConditionalCandidate,source:f.diagnostic.sourceInput as unknown as OriginalFlowSourceEvidence,
 frame:{sessionEpoch:f.diagnostic.raw.clockEpoch,token:f.diagnostic.raw.captureId,frameId:f.diagnostic.sourceInput.rawCameraFrameId,frameEpoch:f.diagnostic.sourceInput.rawCameraFrameEpoch,sourceClock:f.diagnostic.sourceInput.rawCameraSourceClock,receiptClock:f.diagnostic.sourceInput.rawCameraReceiptClock} as NativeCaptureFrame};}
function setup(){let now=100;const send=vi.fn(),emitter=createOriginalFlowViewerSource({epoch:"source-owner",nowMs:()=>now,onEvent:send});return{emitter,send,now:(v:number)=>{now=v;}};}
describe("actual Original Flow viewer-source presentation with authored provider packets",()=>{
 it("retains exact native clocks in diagnostics and emits only an unmapped receipt pose",()=>{const h=setup(),f=fixture();h.now(125);expect(h.emitter.accept(f.candidate,f.source,f.frame)).toBe(true);const[event,diagnostic]=h.send.mock.calls[0];expect(event.clock).toMatchObject({id:"original-flow-js-receipt",value:25,semantics:"receipt-only",mappedSessionMs:null});expect(diagnostic.sourceInput).toEqual(f.source);expect(originalFlowViewerEvidence(event,diagnostic,"native-session")).not.toBeNull();expect(event.pose).toMatchObject({reportedErrorM:null,physicalFloorId:null,qualification:"conditional"});});
 it("takes owned output copies without freezing caller packets",()=>{const h=setup(),f=fixture();h.emitter.accept(f.candidate,f.source,f.frame);Object.assign(f.candidate,{xM:99});expect(h.send.mock.calls[0][1].raw.xM).toBe(1);expect(Object.isFrozen(f.candidate)).toBe(false);});
 it.each(["consumed","target","optical","frame","artifact","lineage","heading"])("retires malformed current%s evidence instead of emitting a pose",kind=>{const h=setup(),f=fixture();if(kind==="consumed")Object.assign(f.source,{actualBackendConsumedNs:f.candidate.targetNs});else if(kind==="target")Object.assign(f.source.rawCameraSourceClock,{value:"1"});else if(kind==="optical")Object.assign(f.source.metadataScope,{opticalFrameId:"foreign"});else if(kind==="frame")Object.assign(f.source,{rawCameraFrameEpoch:"2"});else if(kind==="artifact")Object.assign(f.candidate,{artifactSha256:"0".repeat(64)});else if(kind==="lineage")Object.assign(f.candidate,{lineagePolicy:"old"});else Object.assign(f.candidate,{walkingHeading:0});expect(h.emitter.accept(f.candidate,f.source,f.frame)).toBe(false);expect(h.emitter.isRetired()).toBe(true);expect(h.send.mock.calls[0][0].kind).toBe("signal-status");});
 it("drops all late callbacks after actual loss and cannot revive the same world",()=>{const h=setup(),f=fixture();h.emitter.accept(f.candidate,f.source,f.frame);h.emitter.accept(null,null,null);expect(h.send.mock.calls.at(-1)?.[0].pose.tracking).toBe("lost");expect(h.send.mock.calls.at(-1)?.[0].clock.value).toBeNull();const n=h.send.mock.calls.length;expect(h.emitter.accept(f.candidate,f.source,f.frame)).toBe(false);expect(h.send).toHaveBeenCalledTimes(n);});
 it("receipt rollback retires with a null-order loss rather than inventing source time",()=>{const h=setup(),f=fixture();h.emitter.accept(f.candidate,f.source,f.frame);h.now(99);const n=fixture();Object.assign(n.candidate,{targetNs:(BigInt(n.candidate.targetNs)+BigInt(1)).toString()});Object.assign(n.candidate,{consumedImuNs:(BigInt(n.candidate.consumedImuNs)+BigInt(1)).toString()});Object.assign(n.source.rawCameraSourceClock,{value:n.candidate.targetNs});Object.assign(n.source,{actualBackendConsumedNs:n.candidate.consumedImuNs});n.frame={...n.frame,sourceClock:{...n.frame.sourceClock,value:n.candidate.targetNs}};expect(h.emitter.accept(n.candidate,n.source,n.frame)).toBe(false);expect(h.send.mock.calls.at(-1)?.[0].clock.value).toBeNull();});
 it("passes emitted source packets through actual native injection and web validation without relabeling",async()=>{
  const url="https://viewer.test/walkthroughs/walk",requests:(NativeViewerRequest|null)[]=[],events:NativeViewerProviderEvent[]=[];let listener=(data:unknown,origin:string)=>{void data;void origin;},serial=0;
  const win:Record<string,unknown>={dispatchEvent:(e:{data:unknown;origin:string})=>listener(e.data,e.origin)};
  const inject=(script:string)=>runInNewContext(script,{window:win,MessageEvent:class{constructor(_kind:string,props:unknown){Object.assign(this,props);}}});
  const bridge=new NativeViewerHostBridge({viewerUrl:url,ownerId:"owner",walkthroughId:"walk",readOnly:false,providerPortAvailable:true,nonce:()=>"navigation-nonce-at-least-thirty-two-characters",inject,onRequest:r=>requests.push(r)});bridge.beginNavigation(url);inject(bridge.loaded(url)!);
  const web=createNativeViewerProvider({scope:{ownerId:"owner",walkthroughId:"walk"},webSessionId:"web",nowSessionMs:()=>20,canReceive:()=>true,onEvent:e=>events.push(e),environment:{origin:"https://viewer.test",pathname:"/walkthroughs/walk",secureContext:true,descriptor:()=>win.__WALKTHU_NATIVE_VIEWER_V1__,visible:()=>true,id:()=>"web-id-"+(++serial),send:text=>bridge.receive(text,url),listen:fn=>{listener=fn;return()=>{};},repeat:()=>()=>{}}});
  await web.start();const emitter=createOriginalFlowViewerSource({epoch:"source-owner",nowMs:()=>100,onEvent:(event,diagnostic)=>{expect(bridge.publish(requests.at(-1)!,event,diagnostic)).toBe(true);}}),f=fixture();
  expect(emitter.accept(f.candidate,f.source,f.frame)).toBe(true);expect(events).toHaveLength(1);expect(events[0]).toMatchObject({kind:"provider-pose",pose:{providerId:"original-flow-observer-conditional",frameEpoch:"backend-world-one"},nativeViewer:{timeBasis:"web-receipt-only-native-clock-unmapped"}});expect(events[0].nativeViewer.diagnostic?.sourceInput).toEqual(f.source);emitter.retire();expect(events.some(event=>event.kind==="provider-pose"&&event.pose.tracking==="lost")).toBe(true);expect(events.at(-1)).toMatchObject({kind:"signal-status",status:"unknown"});web.dispose();bridge.dispose();
 });
});
it("emits explicit generic software provenance and rejects a changed actual-init owner",async()=>{
 const {authoredSoftwareContext}=await import("../../../../../experiments/basalt-generic-native-worker/software-context-fixture.mjs");
 const {SOFTWARE_ARTIFACT}=await import("../../../../../experiments/basalt-generic-native-worker/software-artifact.mjs");
 const f=fixture(),send=vi.fn();const context=authoredSoftwareContext({scope:{source_clock:f.candidate.sourceClock,clock_epoch:f.candidate.clockEpoch,frame_epoch:f.candidate.frameEpoch}});
 const c={...f.candidate,artifactSha256:SOFTWARE_ARTIFACT.moduleSha256},s={...f.source,genericSoftwareContext:context};
 const emitter=createOriginalFlowViewerSource({variant:"generic321a",epoch:"generic-owner",nowMs:()=>100,onEvent:send});expect(emitter.accept(c,s,f.frame)).toBe(true);
 expect(send.mock.calls[0][0].pose).toMatchObject({providerId:"generic-original-flow-observer-conditional",providerVersion:"OriginalFlow-generic-observed-reactor:"+SOFTWARE_ARTIFACT.moduleSha256});
 expect(send.mock.calls[0][1].genericSoftwareContext).toEqual(context);expect(send.mock.calls[0][1].sourceInput.genericSoftwareContext).toEqual(context);
 const later=fixture(),next={...later.candidate,artifactSha256:SOFTWARE_ARTIFACT.moduleSha256,targetNs:(BigInt(c.targetNs)+BigInt(1)).toString(),consumedImuNs:(BigInt(c.consumedImuNs)+BigInt(1)).toString()};
 const changed=structuredClone(context);changed.creationContext.owner_binding="new-owner";const source={...later.source,rawCameraSourceClock:{...later.source.rawCameraSourceClock,value:next.targetNs},actualBackendConsumedNs:next.consumedImuNs,genericSoftwareContext:changed};const frame={...later.frame,sourceClock:{...later.frame.sourceClock,value:next.targetNs}};
 expect(emitter.accept(next,source,frame)).toBe(false);expect(emitter.isRetired()).toBe(true);expect(send.mock.calls.at(-1)?.[0].pose.tracking).toBe("lost");
 const baseline=setup();expect(baseline.emitter.accept(c,s,f.frame)).toBe(false);
});

it("quality loss withdraws an actual generic source and clears the real two-fix engine registration",async()=>{
 const {authoredSoftwareContext}=await import("../../../../../experiments/basalt-generic-native-worker/software-context-fixture.mjs"),{SOFTWARE_ARTIFACT}=await import("../../../../../experiments/basalt-generic-native-worker/software-artifact.mjs");
 const engine=new IndoorTrackingEngine("authored-generic-loss",{allowConditionalProviders:true,allowReceiptTimedProviderPoses:true});let now=100;
 const source=createOriginalFlowViewerSource({variant:"generic321a",epoch:"actual-source-owner",nowMs:()=>now,onEvent:event=>{expect(engine.accept(event).accepted).toBe(true);}});
 const first=fixture(0,1),context=authoredSoftwareContext({scope:{source_clock:first.candidate.sourceClock,clock_epoch:first.candidate.clockEpoch,frame_epoch:first.candidate.frameEpoch}});
 const accept=(x:number,ordinal:number)=>{const f=fixture(x,ordinal);return source.accept({...f.candidate,artifactSha256:SOFTWARE_ARTIFACT.moduleSha256},{...f.source,genericSoftwareContext:context},f.frame);};
 const fix=(at:number,xPct:number):IndoorTrackingEvent=>({eventId:"physical-fix-"+at,receivedSessionMs:at,clock:{id:"session",epoch:"web",value:at,unit:"ms",semantics:"acquisition",mappedSessionMs:at,mappingErrorMs:0},kind:"confirm-location",physicalFloorId:"authored-floor",page:{documentId:"authored-plan",assetId:"authored-asset",pageIndex:0,xPct,yPct:.5,width:1000,height:500}});
 expect(accept(0,1)).toBe(true);engine.accept(fix(0,.1));now=200;expect(accept(1,2)).toBe(true);engine.accept(fix(100,.2));expect(engine.snapshot(100).registrationProgress).toBe("registered");now=250;expect(accept(1.5,3)).toBe(true);expect(engine.snapshot(150).pageEstimate).not.toBeNull();now=260;source.accept(null,null,null);expect(engine.snapshot(160).pageEstimate).toBeNull();expect(engine.snapshot(160).registrationProgress).toBe("source-unavailable");expect(accept(2,4)).toBe(false);expect(engine.snapshot(160).pageEstimate).toBeNull();
});


it("authored eligible generic wire registers through the real web decoder then withdraws alignment on quality loss",async()=>{
 const engine=new IndoorTrackingEngine("authored-generic-web-loss",{allowConditionalProviders:true,allowReceiptTimedProviderPoses:true});
 const url="https://viewer.test/walkthroughs/walk",requests:(NativeViewerRequest|null)[]=[],events:NativeViewerProviderEvent[]=[];
 let now=100,serial=0,tick=()=>{},listener=(data:unknown,origin:string)=>{void data;void origin;};
 const win:Record<string,unknown>={dispatchEvent:(e:{data:unknown;origin:string})=>listener(e.data,e.origin)};
 const inject=(script:string)=>runInNewContext(script,{window:win,MessageEvent:class{constructor(_kind:string,props:unknown){Object.assign(this,props);}}});
 const bridge=new NativeViewerHostBridge({viewerUrl:url,ownerId:"owner",walkthroughId:"walk",readOnly:false,providerPortAvailable:true,nonce:()=>"authored-navigation-nonce-at-least-thirty-two-characters",inject,onRequest:r=>requests.push(r)});
 bridge.beginNavigation(url);inject(bridge.loaded(url)!);
 const web=createNativeViewerProvider({scope:{ownerId:"owner",walkthroughId:"walk"},webSessionId:"authored-web",nowSessionMs:()=>now,canReceive:()=>true,onEvent:event=>{events.push(event);expect(engine.accept(event).accepted).toBe(true);},environment:{origin:"https://viewer.test",pathname:"/walkthroughs/walk",secureContext:true,descriptor:()=>win.__WALKTHU_NATIVE_VIEWER_V1__,visible:()=>true,id:()=>"authored-web-id-"+(++serial),send:text=>bridge.receive(text,url),listen:fn=>{listener=fn;return()=>{};},repeat:fn=>{tick=fn;return()=>{tick=()=>{};};}}});
 await web.start();
 const source=createOriginalFlowViewerSource({variant:"generic321a",epoch:"authored-native-source",nowMs:()=>now,onEvent:(event,diagnostic)=>{expect(bridge.publish(requests.at(-1)!,event,diagnostic)).toBe(true);}});
 const accept=(x:number,ordinal:number)=>{const f=fixture(x,ordinal),g=genericOriginalFlowViewerFixture(x,ordinal);return source.accept(g.diagnostic.raw as unknown as BasaltConditionalCandidate,g.diagnostic.sourceInput as unknown as OriginalFlowSourceEvidence,f.frame);};
 const fix=(xPct:number):IndoorTrackingEvent=>({eventId:"authored-fix-"+now,receivedSessionMs:now,clock:{id:"session",epoch:"authored-web",value:now,unit:"ms",semantics:"acquisition",mappedSessionMs:now,mappingErrorMs:0},kind:"confirm-location",physicalFloorId:"authored-floor",page:{documentId:"authored-plan",assetId:"authored-asset",pageIndex:0,xPct,yPct:.5,width:1000,height:500}});
 expect(accept(0,1)).toBe(true);expect(events.at(-1)?.kind).toBe("provider-pose");expect(engine.accept(fix(.1)).accepted).toBe(true);
 now=200;tick();expect(accept(1,2)).toBe(true);expect(engine.accept(fix(.2)).accepted).toBe(true);expect(engine.snapshot(now).registrationProgress).toBe("registered");
 now=250;tick();expect(accept(1.5,3)).toBe(true);expect(engine.snapshot(now).pageEstimate).not.toBeNull();
 now=260;source.accept(null,null,null);expect(events.some(e=>e.kind==="provider-pose"&&e.pose.tracking==="lost")).toBe(true);expect(engine.snapshot(now).pageEstimate).toBeNull();expect(engine.snapshot(now).registrationProgress).toBe("source-unavailable");
 expect(accept(2,4)).toBe(false);expect(engine.snapshot(now).pageEstimate).toBeNull();web.dispose();bridge.dispose();
});
