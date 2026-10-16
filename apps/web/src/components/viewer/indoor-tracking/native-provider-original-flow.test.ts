import { describe, expect, it } from "vitest";
import { IndoorTrackingEngine } from "@walkthrough/shared";
import { createNativeViewerProvider, type NativeViewerEnvironment, type NativeViewerProviderEvent } from "./native-provider";
import { NATIVE_VIEWER_SCHEMA } from "./native-provider-protocol";
import { originalFlowViewerEvidence } from "./native-provider-original-flow";
import { originalFlowViewerFixture } from "./native-provider-original-flow-fixture";
import { basaltViewerFixture } from "./native-provider-basalt-fixture";

type Fixture = ReturnType<typeof originalFlowViewerFixture>;
function setup() {
  let now=10, serial=0, active=true;
  let listen: (data: unknown, origin: string) => void=()=>{}, tick=()=>{};
  const sent: Record<string, unknown>[]=[], events: NativeViewerProviderEvent[]=[];
  const descriptor={schema:NATIVE_VIEWER_SCHEMA,origin:"https://viewer.test",ownerId:"owner",walkthroughId:"walk",navigationNonce:"navigation"};
  const environment: NativeViewerEnvironment={origin:descriptor.origin,pathname:"/walkthroughs/walk",secureContext:true,descriptor:()=>descriptor,
    visible:()=>true,id:()=>`request-${++serial}`,send:text=>sent.push(JSON.parse(text)),listen:fn=>{listen=fn;return()=>{listen=()=>{};};},repeat:fn=>{tick=fn;return()=>{tick=()=>{};};}};
  const engine=new IndoorTrackingEngine("web",{allowConditionalProviders:true,allowReceiptTimedProviderPoses:true});
  const provider=createNativeViewerProvider({scope:{ownerId:"owner",walkthroughId:"walk"},webSessionId:"web",nowSessionMs:()=>now,
    canReceive:()=>active,environment,onEvent:event=>{events.push(event);engine.accept(event);}});
  const packet=(fixture:Fixture,overrides:Record<string,unknown>={})=>({...sent[0],...sent.at(-1),kind:"event",nativeSessionEpoch:"native-session",...fixture,...overrides});
  const receive=(value:unknown)=>listen(JSON.stringify(value),descriptor.origin);
  const deliver=(fixture:Fixture,at=now)=>{now=at;tick();receive(packet(fixture));};
  const fix=(xPct:number)=>engine.accept({eventId:`fix-${now}`,receivedSessionMs:now,clock:{id:"web",epoch:"web",value:now,unit:"ms",semantics:"receipt-only",mappedSessionMs:null,mappingErrorMs:null},
    kind:"confirm-location",physicalFloorId:"ground",page:{documentId:"real-upload",assetId:"current-asset",pageIndex:0,width:1000,height:500,xPct,yPct:.5}});
  return {provider,engine,events,sent,packet,receive,deliver,fix,descriptor,tick:()=>tick(),now:(value:number)=>{now=value;},active:(value:boolean)=>{active=value;}};
}
const rejects: [string,(f:Fixture)=>void][]=[
  ["old source discriminator",f=>{f.diagnostic.raw.source="walkthu-basalt-viewer-source-v1";}],
  ["old source-input protocol",f=>{f.diagnostic.sourceInput.protocol="native-worker-source-evidence/v1";}],
  ["old backend artifact",f=>{f.diagnostic.raw.artifactSha256="a".repeat(64);}],
  ["unbound frontend",f=>{f.diagnostic.frontendArtifactSha256="a".repeat(64);}],
  ["public calibration profile",f=>{f.diagnostic.raw.profileId="provided-TUMVI-room1-calibration-no-phone-authority";}],
  ["old lineage",f=>{f.diagnostic.raw.lineagePolicy="fixed-four-first-sets";}],
  ["claimed numerical parity",f=>{f.diagnostic.numericalParity="passed";}],
  ["claimed geometry",f=>{Object.assign(f.diagnostic,{geometricVerification:true});}],
  ["camera clock guess",f=>{f.diagnostic.sourceInput.rawCameraSourceClock.timestampSource="unknown";}],
  ["foreign camera clock epoch",f=>{f.diagnostic.sourceInput.rawCameraSourceClock.epoch="foreign";}],
  ["foreign optical owner",f=>{f.diagnostic.sourceInput.metadataScope.opticalFrameId="foreign";}],
  ["different source target",f=>{f.diagnostic.sourceInput.rawCameraSourceClock.value="1";}],
  ["different consumed watermark",f=>{f.diagnostic.sourceInput.actualBackendConsumedNs=f.diagnostic.raw.targetNs;}],
  ["grid beyond consumed watermark",f=>{f.diagnostic.sourceInput.backendConsumedGridTimes=[(BigInt(f.diagnostic.raw.consumedImuNs)+BigInt(1)).toString()];}],
  ["missing actual grid dependency",f=>{f.diagnostic.sourceInput.contributingNativeSources[1].rawSensorTimestampNs=f.diagnostic.raw.targetNs;}],
  ["duplicate source ordinal",f=>{f.diagnostic.sourceInput.contributingNativeSources[1].observationOrdinal=f.diagnostic.sourceInput.contributingNativeSources[0].observationOrdinal;}],
  ["foreign IMU registration",f=>{f.diagnostic.sourceInput.contributingNativeSources[0].registrationEpoch="foreign";}],
  ["wrong physical unit",f=>{f.diagnostic.sourceInput.contributingNativeSources[0].unit="g";}],
  ["invented source-host mapping",f=>{Object.assign(f.diagnostic.sourceInput,{sourceToHostMapping:{offset:0}});}],
  ["mismatched coordinates",f=>{f.diagnostic.raw.xM+=1;}],
  ["invalid quaternion",f=>{f.diagnostic.raw.quaternionWxyz=[0,0,0,0];}],
  ["noncanonical target",f=>{f.diagnostic.raw.targetNs="0"+f.diagnostic.raw.targetNs;}],
  ["claimed walking heading",f=>{Object.assign(f.diagnostic.raw,{walkingHeading:0});}],
];

describe("distinct actual Original Flow wire contract in the web viewer",()=>{
  it("keeps exact large native clocks/source provenance and a separate web receipt",async()=>{
    const h=setup();await h.provider.start();const f=originalFlowViewerFixture();h.deliver(f,20);
    expect(h.events).toHaveLength(1);expect(h.events[0].nativeViewer.sourceEvent).toEqual(f.nativeEvent);expect(h.events[0].nativeViewer.diagnostic).toEqual(f.diagnostic);
    expect(h.events[0]).toMatchObject({clock:{id:"native-viewer-web-receipt",epoch:"web",value:20,mappedSessionMs:null,mappingErrorMs:null},pose:{providerId:"original-flow-observer-conditional",frameEpoch:"backend-world-one",qualification:"conditional",reportedErrorM:null,physicalFloorId:null}});
    expect(h.engine.snapshot(20).registrationProgress).toBe("needs-first-fix");expect(h.engine.snapshot(20).lastConfirmedFix).toBeNull();expect(h.engine.snapshot(20).pageEstimate).toBeNull();h.provider.dispose();
  });
  it("requires two explicit page fixes and maps later accepted source translation through the real engine",async()=>{
    const h=setup();await h.provider.start();h.deliver(originalFlowViewerFixture(1,1),20);expect(h.fix(.1).accepted).toBe(true);
    h.deliver(originalFlowViewerFixture(3,2),120);expect(h.fix(.3).accepted).toBe(true);h.deliver(originalFlowViewerFixture(4,3),220);
    const snapshot=h.engine.snapshot(220);expect(snapshot.pageEstimate).toMatchObject({documentId:"real-upload",assetId:"current-asset",pageIndex:0,width:1000,height:500});
    expect(snapshot.pageEstimate?.xPct).toBeCloseTo(.4);expect(snapshot.pageEstimate?.yPct).toBeCloseTo(.5);
    expect(snapshot.lastConfirmedFix?.page.xPct).toBe(.3);h.provider.dispose();
  });
  it.each(rejects)("rejects %s through the actual provider/engine and retires a previous pose",async(_name,mutate)=>{
    const h=setup();await h.provider.start();h.deliver(originalFlowViewerFixture(),20);const f=originalFlowViewerFixture(2,2);mutate(f);h.deliver(f,120);
    expect(h.provider.isRunning()).toBe(false);expect(h.engine.snapshot(120).pageEstimate).toBeNull();expect(h.engine.snapshot(120).localPose).toBeNull();
    expect(h.events.filter(e=>e.kind==="provider-pose"&&e.pose.tracking==="tracking")).toHaveLength(1);h.provider.dispose();
  });
  it.each(["ownerId","walkthroughId","navigationNonce","requestId","webSessionId","pullId"])("does not deliver a foreign/stale %s",async field=>{
    const h=setup();await h.provider.start();h.receive(h.packet(originalFlowViewerFixture(),{[field]:"foreign"}));expect(h.events).toHaveLength(0);h.provider.dispose();
  });
  it.each(["worldEpoch","frameEpoch","profileRestartKey","reactorHandle","observerInstanceEpoch"])("retires %s changes and requires new fixes after explicit restart",async field=>{
    const h=setup();await h.provider.start();h.deliver(originalFlowViewerFixture(1,1),20);h.fix(.1);h.deliver(originalFlowViewerFixture(3,2),120);h.fix(.3);
    const f=originalFlowViewerFixture(4,3);Object.assign(f.diagnostic.raw,{[field]:field==="reactorHandle"?2:field==="observerInstanceEpoch"?"2":"changed"});
    f.diagnostic.sourceInput.profileRestartKey=f.diagnostic.raw.profileRestartKey;
    if(f.nativeEvent.kind==="provider-pose")f.nativeEvent.pose.frameEpoch=f.diagnostic.raw.frameEpoch;
    h.deliver(f,220);expect(h.provider.isRunning()).toBe(false);expect(h.engine.snapshot(220).pageEstimate).toBeNull();
    await h.provider.start();h.deliver(originalFlowViewerFixture(5,4),320);expect(h.engine.snapshot(320).pageEstimate).toBeNull();h.provider.dispose();
  });
  it.each(["target", "consumed", "capture"])("rejects a replayed %s even with a current pull grant",async field=>{
    const h=setup();await h.provider.start();const old=originalFlowViewerFixture();h.deliver(old,20);const f=originalFlowViewerFixture(2,2);
    if(field==="capture"){f.diagnostic.raw.captureId=old.diagnostic.raw.captureId;f.diagnostic.sourceInput.captureId=old.diagnostic.raw.captureId;}
    else {
      f.diagnostic.raw.targetNs=old.diagnostic.raw.targetNs;f.diagnostic.raw.consumedImuNs=old.diagnostic.raw.consumedImuNs;
      f.diagnostic.sourceInput.rawCameraSourceClock.value=old.diagnostic.raw.targetNs;f.diagnostic.sourceInput.actualBackendConsumedNs=old.diagnostic.raw.consumedImuNs;
      f.diagnostic.sourceInput.backendConsumedGridTimes=[old.diagnostic.raw.consumedImuNs];
      for(const row of f.diagnostic.sourceInput.contributingNativeSources)row.rawSensorTimestampNs=old.diagnostic.raw.consumedImuNs;
      if(field==="consumed") {
        f.diagnostic.raw.targetNs=(BigInt(old.diagnostic.raw.targetNs)+BigInt(1)).toString();f.diagnostic.sourceInput.rawCameraSourceClock.value=f.diagnostic.raw.targetNs;
      }
      if(field==="target") {
        // Repeated target with a later, valid consumed watermark is still a replay.
        const consumed=(BigInt(old.diagnostic.raw.consumedImuNs)+BigInt(1)).toString();f.diagnostic.raw.consumedImuNs=consumed;
        f.diagnostic.sourceInput.actualBackendConsumedNs=consumed;f.diagnostic.sourceInput.backendConsumedGridTimes=[consumed];
        for(const row of f.diagnostic.sourceInput.contributingNativeSources)row.rawSensorTimestampNs=consumed;
      }
    }
    h.deliver(f,120);expect(h.provider.isRunning()).toBe(false);expect(h.events.at(-1)).toMatchObject({kind:"signal-status",reason:"native-viewer-original-flow-source-replayed"});h.provider.dispose();
  });
  it("drops a stale pull and expires registration without inventing acquisition freshness",async()=>{
    const h=setup();await h.provider.start();h.deliver(originalFlowViewerFixture(1,1),20);h.fix(.1);h.deliver(originalFlowViewerFixture(3,2),120);h.fix(.3);
    h.now(220);h.tick();const stale=h.packet(originalFlowViewerFixture(4,3));h.now(1221);h.receive(stale);h.tick();
    expect(h.events.filter(e=>e.kind==="provider-pose"&&e.pose.tracking==="tracking")).toHaveLength(2);expect(h.engine.snapshot(1221).pageEstimate).toBeNull();h.provider.dispose();
  });
  it("retires gaps, explicit loss and inactive scope instead of replaying cached source",async()=>{
    for(const kind of ["gap","loss","inactive"]){
      const h=setup();await h.provider.start();h.deliver(originalFlowViewerFixture(),20);
      if(kind==="gap")h.deliver(originalFlowViewerFixture(2,5),420);
      else if(kind==="loss")h.receive({...h.sent[0],kind:"loss",reason:"actual-source-retired"});
      else{h.active(false);h.tick();}
      expect(h.provider.isRunning()).toBe(false);expect(h.engine.snapshot(420).localPose).toBeNull();h.provider.dispose();
    }
  });
  it("cannot masquerade an old Basalt packet as this provider or swap providers in one request",async()=>{
    const old=basaltViewerFixture();if(old.nativeEvent.kind!=="provider-pose")throw Error("fixture");
    old.nativeEvent.pose.providerId="original-flow-observer-conditional";
    expect(originalFlowViewerEvidence(old.nativeEvent,old.diagnostic,"native-session")).toBeNull();
    const h=setup();await h.provider.start();h.deliver(originalFlowViewerFixture(),20);
    h.now(120);h.tick();h.receive({...h.sent[0],...h.sent.at(-1),kind:"event",nativeSessionEpoch:"native-session",...basaltViewerFixture(2,2)});
    expect(h.provider.isRunning()).toBe(false);h.provider.dispose();
  });
});
