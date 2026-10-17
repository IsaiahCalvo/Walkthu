import {ORIGINAL_FLOW_BACKEND_SHA256} from "./native-provider-original-flow";
import { originalFlowViewerFixture, genericOriginalFlowViewerFixture } from "./native-provider-original-flow-fixture";
import { describe, expect, it } from "vitest";
import { IndoorTrackingEngine, IndoorSessionJournal, type IndoorDecision } from "@walkthrough/shared";
import { createNativeViewerProvider, type NativeViewerEnvironment, type NativeViewerProviderEvent } from "./native-provider";
import { NATIVE_VIEWER_PULL_MS, NATIVE_VIEWER_SCHEMA } from "./native-provider-protocol";
import { basaltViewerFixture } from "./native-provider-basalt-fixture";
import { nativeProviderFixture } from "./native-provider-fixture";
import { nativeAuxiliaryFixture } from "./native-auxiliary-fixture";
import { appendNativeAuxiliaryBatch } from "./native-auxiliary-decoder";

function setup(overrides: Partial<NativeViewerEnvironment> = {}, auxiliary = false) {
  let now = 10, ids = 0, active = true, visible = true;
  let listener: (data: unknown, origin: string) => void = () => {};
  let tick = () => {};
  const sent: Record<string, unknown>[] = [], events: NativeViewerProviderEvent[] = [];
  const descriptor = { schema: NATIVE_VIEWER_SCHEMA, origin: "https://viewer.test", ownerId: "owner", walkthroughId: "walk", navigationNonce: "current-navigation" };
  const env: NativeViewerEnvironment = { origin: "https://viewer.test", pathname: "/walkthroughs/walk", secureContext: true,
    descriptor: () => descriptor, visible: () => visible, id: () => `id-${++ids}`, send: text => sent.push(JSON.parse(text)),
    listen: callback => { listener = callback; return () => { listener = () => {}; }; }, repeat: callback => { tick = callback; return () => { tick = () => {}; }; }, ...overrides };
  const engine = new IndoorTrackingEngine("web", { allowConditionalProviders: true, allowReceiptTimedProviderPoses: true });
  const auxiliaryDecisions:IndoorDecision[]=[],journal=new IndoorSessionJournal("web");
  const provider = createNativeViewerProvider({ scope: { ownerId: "owner", walkthroughId: "walk" }, webSessionId: "web", nowSessionMs: () => now,
    onAuxiliary:auxiliary?batch=>appendNativeAuxiliaryBatch(batch,event=>{const decision=engine.accept(event);auxiliaryDecisions.push(decision);return decision;},(raw,decision)=>journal.append(raw,decision)):undefined,
    canReceive: () => active, environment: env, onEvent: event => { events.push(event); engine.accept(event); } });
  const packet = (extra: Record<string, unknown> = {}) => ({ ...sent[0], ...sent.at(-1), kind: "event", nativeSessionEpoch: "native-session", ...nativeProviderFixture(), ...extra });
  return { provider, sent, events, descriptor, engine, auxiliaryDecisions,journal,packet, tick: () => tick(), receive: (data: unknown, origin = env.origin) => listener(typeof data === "string" ? data : JSON.stringify(data), origin),
    now: (value: number) => { now = value; }, active: (value: boolean) => { active = value; }, visible: (value: boolean) => { visible = value; } };
}

describe("native viewer bridge (authored transport, no native qualification)", () => {
  it("keeps the native clock/envelope while the real engine receives a distinct receipt-only clock", async () => {
    const h = setup(); expect(await h.provider.start()).toBe(true); h.now(20); h.receive(h.packet());
    expect(h.events).toHaveLength(1);
    expect(h.events[0].clock).toMatchObject({ id: "native-viewer-web-receipt", value: 20, mappedSessionMs: null, mappingErrorMs: null });
    expect(h.events[0].nativeViewer.sourceEvent?.clock).toMatchObject({ id: "arcore-js-receipt", value: 7 });
    expect(h.events[0].nativeViewer.diagnostic?.raw).toMatchObject({ sourceTimestampNs: "1000000001", clockMapping: null });
    expect(h.events[0]).toMatchObject({ kind: "provider-pose", pose: { qualification: "conditional", frameEpoch: h.sent[0].requestId } });
    expect(h.engine.snapshot(20).availableProviderIds).toContain("android-arcore-conditional");
    expect(h.engine.snapshot(20).registrationProgress).toBe("needs-first-fix");
    expect(h.engine.snapshot(20).localPose).toBeNull(); expect(h.engine.snapshot(20).lastConfirmedFix).toBeNull(); h.provider.dispose();
  });
  it.each(["ownerId", "walkthroughId", "navigationNonce", "requestId", "webSessionId", "pullId", "pullSequence"])("rejects a stale/mismatched %s", async key => {
    const h = setup(); await h.provider.start(); h.receive(h.packet({ [key]: "foreign" })); expect(h.events).toHaveLength(0); h.provider.dispose();
  });
  it("rejects a foreign origin, oversized packet, privileged event, or claimed qualification", async () => {
    const h = setup(); await h.provider.start(); h.receive(h.packet(), "https://foreign.test"); h.receive("x".repeat(32769));
    h.receive(h.packet({ nativeEvent: { ...nativeProviderFixture().nativeEvent, kind: "confirm-location" } }));
    const claimed = nativeProviderFixture(); if (claimed.nativeEvent.kind !== "provider-pose") throw new Error("fixture");
    h.receive(h.packet({ nativeEvent: { ...claimed.nativeEvent, pose: { ...claimed.nativeEvent.pose, qualification: "qualified" } } }));
    expect(h.events).toHaveLength(0); h.provider.dispose();
  });
  it("requires a new web pull and drops replayed native timestamps/ordinals", async () => {
    const h = setup(); await h.provider.start(); h.receive(h.packet()); h.receive(h.packet()); expect(h.events).toHaveLength(1);
    h.now(30); h.tick(); h.receive(h.packet()); expect(h.engine.snapshot(30).localPose).toBeNull();
    expect(h.events.some(event => event.kind === "signal-status" && event.reason === "native-viewer-source-replayed")).toBe(true); h.provider.dispose();
  });
  it("retains the explicit engineering pull-expiry bound without claiming source acquisition age", async () => {
    const h = setup(); await h.provider.start(); const old = h.packet(); h.now(10+NATIVE_VIEWER_PULL_MS+1); h.receive(old);
    expect(h.events).toHaveLength(0); h.tick(); h.receive(old); expect(h.events.every(event => event.kind !== "provider-pose")).toBe(true); h.provider.dispose();
  });
  it.each(["inactive", "hidden", "navigation"])("retires the live pose on %s and never silently restores it", async reason => {
    const h = setup(); await h.provider.start(); h.receive(h.packet()); const old = h.packet();
    if (reason === "inactive") h.active(false); else if (reason === "hidden") h.visible(false); else h.descriptor.navigationNonce = "new-navigation";
    h.tick(); expect(h.provider.isRunning()).toBe(false); expect(h.engine.snapshot(10).localPose).toBeNull();
    h.receive(old); expect(h.engine.snapshot(10).localPose).toBeNull(); h.provider.dispose();
  });
  it("retires native session changes and stale stopped/disposed callbacks", async () => {
    const h = setup(); await h.provider.start(); h.receive(h.packet()); h.now(30); h.tick(); h.receive(h.packet({ nativeSessionEpoch: "new-native" }));
    expect(h.provider.isRunning()).toBe(false); expect(h.engine.snapshot(30).localPose).toBeNull(); const n=h.events.length;
    h.provider.dispose(); h.receive(h.packet()); expect(h.events).toHaveLength(n);
  });
  it.each([{ secureContext: false }, { origin: "http://viewer.test" }, { pathname: "/shared/public" }, { descriptor: () => null }])("does not start outside the current secure editable descriptor", async env => {
    const h=setup(env); expect(h.provider.available()).toBe(false); expect(await h.provider.start()).toBe(false); expect(h.sent).toHaveLength(0); h.provider.dispose();
  });
});

describe("owned conditional Basalt output in the actual viewer provider", () => {
  it("retains source world/frame/clock/actual consumption with an independent web receipt", async () => {
    const h=setup();await h.provider.start();h.now(20);const source=basaltViewerFixture();h.receive(h.packet(source));
    expect(h.events).toHaveLength(1);expect(h.events[0]).toMatchObject({kind:"provider-pose",pose:{providerId:"basalt-observer-conditional",frameEpoch:"backend-frame-one",physicalFloorId:null},clock:{semantics:"receipt-only",value:20,mappedSessionMs:null,mappingErrorMs:null}});
    expect(h.events[0].nativeViewer.sourceEvent).toEqual(source.nativeEvent);expect(h.events[0].nativeViewer.diagnostic).toEqual(source.diagnostic);
    expect(h.events[0].nativeViewer.diagnostic?.raw).toMatchObject({targetNs:"8100000000",consumedImuNs:"8100000001",clockEpoch:"native-session",worldEpoch:"backend-world-one"});
    expect(h.events[0].nativeViewer.diagnostic?.sourceInput).toEqual(source.diagnostic.sourceInput);
    expect(h.engine.snapshot(20).registrationProgress).toBe("needs-first-fix");expect(h.engine.snapshot(20).localPose).toBeNull();h.provider.dispose();
  });
  it("preserves an omitted native receipt timestampSource as unknown without inventing one",async()=>{
    const h=setup();await h.provider.start();const source=basaltViewerFixture();Reflect.deleteProperty(source.diagnostic.sourceInput.rawCameraReceiptClock,"timestampSource");
    h.receive(h.packet(source));expect(h.events).toHaveLength(1);expect(h.events[0].nativeViewer.diagnostic).toEqual(source.diagnostic);h.provider.dispose();
  });
  it.each(["worldEpoch","profileRestartKey","frameEpoch","observerInstanceEpoch","reactorHandle"])("retires same-native-session %s changes instead of collapsing backend resets into a request", async field => {
    const h=setup();await h.provider.start();h.receive(h.packet(basaltViewerFixture()));h.now(30);h.tick();
    const changed=basaltViewerFixture(2,2);Object.assign(changed.diagnostic.raw,{[field]:field==="reactorHandle"?2:field==="observerInstanceEpoch"?"2":"changed"});
    changed.diagnostic.sourceInput.profileRestartKey=changed.diagnostic.raw.profileRestartKey;
    if(field==="frameEpoch"&&changed.nativeEvent.kind==="provider-pose")changed.nativeEvent.pose.frameEpoch=changed.diagnostic.raw.frameEpoch;
    h.receive(h.packet(changed));expect(h.provider.isRunning()).toBe(false);expect(h.engine.snapshot(30).pageEstimate).toBeNull();
    expect(h.events.some(e=>e.kind==="provider-pose"&&e.pose.tracking==="lost")).toBe(true);h.provider.dispose();
  });
  it.each(["targetNs","consumedImuNs","captureId"] as const)("rejects replayed Basalt %s and clears a live registration", async field => {
    const h=setup();await h.provider.start();const old=basaltViewerFixture();h.receive(h.packet(old));h.now(30);h.tick();
    const next=basaltViewerFixture(2,2);Object.assign(next.diagnostic.raw,{[field]:old.diagnostic.raw[field]});
    if(field==="consumedImuNs")next.diagnostic.raw.targetNs=old.diagnostic.raw.consumedImuNs;
    Object.assign(next.diagnostic.sourceInput,{captureId:next.diagnostic.raw.captureId,actualBackendConsumedNs:next.diagnostic.raw.consumedImuNs});
    next.diagnostic.sourceInput.rawCameraSourceClock.value=next.diagnostic.raw.targetNs;h.receive(h.packet(next));
    expect(h.events.some(e=>e.kind==="signal-status"&&e.reason==="native-viewer-basalt-source-replayed")).toBe(true);expect(h.engine.snapshot(30).localPose).toBeNull();h.provider.dispose();
  });
  it.each(["reportedErrorM","physicalUp","visualObservability","sameWorldRecoveryQualified"])("rejects unsupported %s authority on Basalt output", async field => {
    const h=setup();await h.provider.start();const source=basaltViewerFixture();Object.assign(source.diagnostic.raw,{[field]:true});h.receive(h.packet(source));
    expect(h.events.every(e=>e.kind!=="provider-pose"||e.pose.tracking!=="tracking")).toBe(true);h.provider.dispose();
  });
  it.each(["captureId","actualBackendConsumedNs","profileRestartKey"])("requires sourceInput %s to match the exact candidate",async field=>{
    const h=setup();await h.provider.start();const source=basaltViewerFixture();Object.assign(source.diagnostic.sourceInput,{[field]:"different"});h.receive(h.packet(source));
    expect(h.events.every(e=>e.kind!=="provider-pose"||e.pose.tracking!=="tracking")).toBe(true);h.provider.dispose();
  });
  it("retains actual native provenance and retires an optical or IMU registration change",async()=>{
    for(const change of ["optical","imu"]){
      const h=setup();await h.provider.start();h.receive(h.packet(basaltViewerFixture()));h.now(30);h.tick();const source=basaltViewerFixture(2,2);
      if(change==="optical")source.diagnostic.sourceInput.metadataScope.opticalEpoch="new-optical-context";
      else source.diagnostic.sourceInput.contributingNativeSources[0].registrationEpoch="new-sensor-registration";
      h.receive(h.packet(source));expect(h.provider.isRunning()).toBe(false);expect(h.events.at(-1)?.nativeViewer.diagnostic).toEqual(source.diagnostic);h.provider.dispose();
    }
  });
  it("does not accept feature/count/convergence-only output, mismatched coordinates or noncanonical clocks",async()=>{
    for(const mutate of [(f:ReturnType<typeof basaltViewerFixture>)=>{Object.assign(f.diagnostic.raw,{qualificationBasis:"optimizer-converged"});},
      (f:ReturnType<typeof basaltViewerFixture>)=>{f.diagnostic.raw.xM=999;},(f:ReturnType<typeof basaltViewerFixture>)=>{f.diagnostic.raw.targetNs="08100000000";}]) {
      const h=setup();await h.provider.start();const source=basaltViewerFixture();mutate(source);h.receive(h.packet(source));
      expect(h.events.every(e=>e.kind!=="provider-pose"||e.pose.tracking!=="tracking")).toBe(true);h.provider.dispose();
    }
  });
});

describe("native auxiliary request restart",()=>{
  it("keeps unique actual core decisions across stop/start in one engine/web session",async()=>{
    const h=setup({},true);
    const deliver=(epoch:string)=>{
      const reverse=[...h.sent].reverse(),request=reverse.find(row=>row.kind==="start")!,credit=reverse.find(row=>row.schema==="walkthu-native-auxiliary/v1"&&row.kind==="credit")!;
      h.receive({...request,schema:"walkthu-native-auxiliary/v1",kind:"batch",creditId:credit.creditId,creditSequence:credit.creditSequence,nativeSessionEpoch:epoch,delivery:nativeAuxiliaryFixture(request.requestId as string,0,epoch),transport:{dropped:0,failed:0,unknown:0}});
      return request.requestId;
    };
    expect(await h.provider.start()).toBe(true);const first=deliver("native-first");await h.provider.stop();h.now(20);
    expect(await h.provider.start()).toBe(true);const second=deliver("native-second");
    expect(second).not.toBe(first);expect(h.auxiliaryDecisions.map(decision=>decision.accepted)).toEqual([true,true]);
    expect(new Set(h.auxiliaryDecisions.map(decision=>decision.eventId)).size).toBe(2);expect(h.auxiliaryDecisions.map(decision=>decision.reason)).not.toContain("duplicate-event");
    expect(h.journal.export().counts.appendedEvents).toBe(2);expect(h.engine.snapshot(20).pressureHint).toBeNull();expect(h.engine.snapshot(20).localPose).toBeNull();
    expect(h.provider.isRunning()).toBe(true);expect(h.events.some(event=>event.kind==="provider-pose")).toBe(false);h.provider.dispose();
  });
});


describe("explicit generic native software provenance",()=>{
  it("admits the exact321a/dc47/594b source while keeping native clocks and physical unknowns",async()=>{
    const h=setup();await h.provider.start();const value=genericOriginalFlowViewerFixture();h.receive(h.packet(value));
    expect(h.events).toHaveLength(1);expect(h.events[0]).toMatchObject({kind:"provider-pose",pose:{providerId:"generic-original-flow-observer-conditional",qualification:"conditional",physicalFloorId:null,reportedErrorM:null},clock:{mappedSessionMs:null,mappingErrorMs:null}});
    expect(h.events[0].nativeViewer.diagnostic).toEqual(value.diagnostic);expect(h.engine.snapshot(10).localPose).toBeNull();expect(h.engine.snapshot(10).lastConfirmedFix).toBeNull();h.provider.dispose();
  });
  it.each(["moduleSha256","hostSha256","qualificationReceiptSha256","softwareQualificationScope","source"])("rejects a generic %s mismatch",async key=>{
    const h=setup();await h.provider.start();const v=genericOriginalFlowViewerFixture();Object.assign(v.diagnostic.genericSoftwareContext,{[key]:"foreign"});h.receive(h.packet(v));expect(h.events.filter(e=>e.kind==="provider-pose")).toHaveLength(0);h.provider.dispose();
  });
  it.each(["module_sha256","host_sha256","processing_implementation_sha256","image_processing_identity","clock_epoch","frame_epoch","source_clock","trust_boundary","physical_accuracy","native_qualified","profile_restart_key","calibration_sha256","config_sha256","module_instance_token","owner_binding","loader_generation"])("rejects unsupported generic creation %s",async key=>{
    const h=setup();await h.provider.start();const v=genericOriginalFlowViewerFixture();Object.assign(v.diagnostic.genericSoftwareContext.creationContext,{[key]:"foreign"});h.receive(h.packet(v));expect(h.events.filter(e=>e.kind==="provider-pose")).toHaveLength(0);h.provider.dispose();
  });
  it.each(["missing","unknown-field","witness-mismatch","old-version","old-artifact","old-provider","same-owner-token"])("refuses generic masquerade or incomplete witness: %s",async kind=>{
    const h=setup();await h.provider.start();const v=genericOriginalFlowViewerFixture();
    if(kind==="missing")Reflect.deleteProperty(v.diagnostic,"genericSoftwareContext");
    if(kind==="unknown-field")Object.assign(v.diagnostic.genericSoftwareContext.creationContext,{unverifiedHardware:true});
    if(kind==="witness-mismatch")v.diagnostic.sourceInput.genericSoftwareContext.creationContext.config_sha256="d".repeat(64);
    if(kind==="old-version")v.nativeEvent.pose.providerVersion=`OriginalFlow-observed-reactor:${ORIGINAL_FLOW_BACKEND_SHA256}`;
    if(kind==="old-artifact")v.diagnostic.raw.artifactSha256=ORIGINAL_FLOW_BACKEND_SHA256;
    if(kind==="old-provider")v.nativeEvent.pose.providerId="original-flow-observer-conditional";
    if(kind==="same-owner-token")v.diagnostic.genericSoftwareContext.creationContext.owner_binding=v.diagnostic.genericSoftwareContext.creationContext.module_instance_token;
    h.receive(h.packet(v));expect(h.events.filter(e=>e.kind==="provider-pose")).toHaveLength(0);h.provider.dispose();
  });
  it.each(["calibration_sha256","config_sha256","profile_restart_key","module_instance_token","owner_binding","loader_generation"])("retires a live source after generic %s changes even with unchanged raw world scope",async key=>{
    const h=setup();await h.provider.start();h.receive(h.packet(genericOriginalFlowViewerFixture()));expect(h.events.filter(e=>e.kind==="provider-pose")).toHaveLength(1);h.now(30);h.tick();const v=genericOriginalFlowViewerFixture(2,2);
    const replacement=key==="profile_restart_key"?"native-restart-sha256:"+"e".repeat(64):key==="loader_generation"?"2":["module_instance_token","owner_binding"].includes(key)?"33333333-3333-4333-8333-333333333333":"e".repeat(64);
    Object.assign(v.diagnostic.genericSoftwareContext.creationContext,{[key]:replacement});Object.assign(v.diagnostic.sourceInput.genericSoftwareContext.creationContext,{[key]:replacement});h.receive(h.packet(v));
    expect(h.provider.isRunning()).toBe(false);expect(h.events.some(e=>e.kind==="provider-pose"&&e.pose.tracking==="lost")).toBe(true);expect(h.engine.snapshot(30).localPose).toBeNull();h.provider.dispose();
  });
  it("preserves baseline659 without a generic marker and rejects attaching one to it",async()=>{
    const h=setup();await h.provider.start();h.receive(h.packet(originalFlowViewerFixture()));expect(h.events.filter(e=>e.kind==="provider-pose")).toHaveLength(1);h.provider.dispose();
    const other=setup();await other.provider.start();const old=originalFlowViewerFixture();Object.assign(old.diagnostic,{genericSoftwareContext:genericOriginalFlowViewerFixture().diagnostic.genericSoftwareContext});other.receive(other.packet(old));expect(other.events.filter(e=>e.kind==="provider-pose")).toHaveLength(0);other.provider.dispose();
  });
});


describe("final generic processing revision",()=>{
  it.each(["a4a10067d0c89f7be4f75bbd55695143167b1455d3590379d92e8b1876a80e46","bbcd87b2a32d19721e79684a0074d97e6488835bc963c4fe7b06d733d719aeb3","a3d0b22352b352b59b882331a3dd7eb296e89a1cfd978702e341dd1da0107d30","1c89b9131d46448b43ede609bacbeed20774d53dbb7b757142c4a6977ef7faa4","e085f45f1b7649964a62508acf8b1d6a9b8b51083d2304b5c26363669ad54cff"])("rejects historical processing %s even when both witnesses agree",async processing=>{
    const h=setup();await h.provider.start();const v=genericOriginalFlowViewerFixture();
    v.diagnostic.genericSoftwareContext.creationContext.processing_implementation_sha256=processing;
    v.diagnostic.sourceInput.genericSoftwareContext.creationContext.processing_implementation_sha256=processing;
    h.receive(h.packet(v));expect(h.events.filter(e=>e.kind==="provider-pose")).toHaveLength(0);
    expect(h.engine.snapshot(10).localPose).toBeNull();h.provider.dispose();
  });
});

describe("generic retained-window startup provenance",()=>{
  const rejected=async(change:(v:ReturnType<typeof genericOriginalFlowViewerFixture>)=>void)=>{
    const h=setup();await h.provider.start();const v=genericOriginalFlowViewerFixture();change(v);h.receive(h.packet(v));
    expect(h.events.filter(e=>e.kind==="provider-pose")).toHaveLength(0);expect(h.engine.snapshot(10).localPose).toBeNull();h.provider.dispose();
  };
  it("preserves nonzero historical raw counters and all startup boundaries inside the unchanged packet cap",async()=>{
    const h=setup();await h.provider.start();const v=genericOriginalFlowViewerFixture(),packet=h.packet(v);
    expect(new TextEncoder().encode(JSON.stringify(packet)).length).toBeLessThan(32*1024);h.receive(packet);
    expect(h.events).toHaveLength(1);expect(h.events[0].nativeViewer.diagnostic?.sourceInput).toEqual(v.diagnostic.sourceInput);
    expect(v.diagnostic.sourceInput.imuLossAdmission).toMatchObject({rawCounterBaseline:{droppedSamples:"62",droppedBatchesForUnacknowledgedImu:"36"},startupWitness:{observedBatches:3,lastOrdinal:1},historicalLossUnknown:true,losslessNativeAcquisition:null});
    expect(h.engine.snapshot(10).localPose).toBeNull();h.provider.dispose();
  });
  it("accepts only exact-zero counters when no startup witness exists",async()=>{
    const h=setup();await h.provider.start();const v=genericOriginalFlowViewerFixture();Object.assign(v.diagnostic.sourceInput.imuLossAdmission,{rawCounterBaseline:{droppedSamples:"0",droppedBatchesForUnacknowledgedImu:"0"},startupWitness:null});
    h.receive(h.packet(v));expect(h.events.filter(e=>e.kind==="provider-pose")).toHaveLength(1);h.provider.dispose();
    await rejected(v=>Object.assign(v.diagnostic.sourceInput.imuLossAdmission,{startupWitness:null}));
  });
  it.each(["missing","private-old-protocol","wrong-authority","invented-lossless","hidden-history","unknown-field"])("rejects incomplete or reinterpreted admission %s",async kind=>rejected(v=>{
    const a=v.diagnostic.sourceInput.imuLossAdmission;if(kind==="missing")Reflect.deleteProperty(v.diagnostic.sourceInput,"imuLossAdmission");
    if(kind==="private-old-protocol")a.protocol="native-imu-retained-window-admission/v1";
    if(kind==="wrong-authority")a.authority="native-HAL-lossless-attestation";
    if(kind==="invented-lossless")Object.assign(a,{losslessNativeAcquisition:true});if(kind==="hidden-history")a.historicalLossUnknown=false;
    if(kind==="unknown-field")Object.assign(a,{profileBinding:"self-appointed-full-profile"});
  }));
  it.each(["profileId","sessionEpoch","worldEpoch","epoch","accelerometerId","gyroscopeId"])("binds startup current %s to the independently retained source",async key=>rejected(v=>{
    const s=v.diagnostic.sourceInput.imuLossAdmission.scope;Object.assign(["profileId","sessionEpoch","worldEpoch"].includes(key)?s:s.registration,{[key]:"foreign"});
  }));
  it.each(["module_instance_token","owner_binding","loader_generation","calibration_sha256","config_sha256","profile_restart_key","processing_implementation_sha256"])("rejects a different actual-init runtime %s",async key=>rejected(v=>{
    Object.assign(v.diagnostic.sourceInput.imuLossAdmission.runtimeBinding,{[key]:"foreign"});
  }));
  it.each(["-1","01","9223372036854775807","9223372036854775808",1,null])("rejects malformed or saturated raw counter %s",async value=>rejected(v=>{
    Object.assign(v.diagnostic.sourceInput.imuLossAdmission.rawCounterBaseline,{droppedSamples:value});
  }));
  it.each(["missing-counter","counter-mismatch","batch-zero","ordinal-zero","ordinal-fraction","receipt-malformed","receipt-after-current","source-overlap","ordinal-overlap","no-source-history"])("rejects invalid last observed history %s",async kind=>rejected(v=>{
    const a=v.diagnostic.sourceInput.imuLossAdmission,w=a.startupWitness;
    if(kind==="missing-counter")Reflect.deleteProperty(a.rawCounterBaseline,"droppedSamples");
    if(kind==="counter-mismatch")w.counters.droppedSamples="61";if(kind==="batch-zero")w.observedBatches=0;
    if(kind==="ordinal-zero")w.lastOrdinal=0;if(kind==="ordinal-fraction")w.lastOrdinal=.5;
    if(kind==="receipt-malformed")w.lastReceiptNs="01";
    if(kind==="receipt-after-current")w.lastReceiptNs=(BigInt(v.diagnostic.raw.receiptSteadyNs)+BigInt(1)).toString();
    if(kind==="source-overlap")w.lastSourceNs.accelerometer=v.diagnostic.raw.consumedImuNs;
    if(kind==="ordinal-overlap")w.lastOrdinal=v.diagnostic.sourceInput.contributingNativeSources[0].observationOrdinal;
    if(kind==="no-source-history")Object.assign(w.lastSourceNs,{accelerometer:null,gyroscope:null});
  }));
  it("preserves unknown history for a sensor absent from the last startup window",async()=>{
    const h=setup();await h.provider.start();const v=genericOriginalFlowViewerFixture();Object.assign(v.diagnostic.sourceInput.imuLossAdmission.startupWitness.lastSourceNs,{gyroscope:null});
    h.receive(h.packet(v));expect(h.events.filter(e=>e.kind==="provider-pose")).toHaveLength(1);h.provider.dispose();
  });
  it.each(["counter-increase","counter-rollback","zero-reset","new-witness"])("retires rather than rebasing a live retained window: %s",async kind=>{
    const h=setup();await h.provider.start();h.receive(h.packet(genericOriginalFlowViewerFixture()));expect(h.events.filter(e=>e.kind==="provider-pose")).toHaveLength(1);h.now(30);h.tick();const v=genericOriginalFlowViewerFixture(2,2),a=v.diagnostic.sourceInput.imuLossAdmission;
    if(kind==="zero-reset")Object.assign(a,{rawCounterBaseline:{droppedSamples:"0",droppedBatchesForUnacknowledgedImu:"0"},startupWitness:null});
    else if(kind==="new-witness")a.startupWitness.observedBatches++;
    else{a.rawCounterBaseline.droppedSamples=kind==="counter-increase"?"63":"61";a.startupWitness.counters.droppedSamples=a.rawCounterBaseline.droppedSamples;}
    h.receive(h.packet(v));expect(h.provider.isRunning()).toBe(false);expect(h.events.some(e=>e.kind==="provider-pose"&&e.pose.tracking==="lost")).toBe(true);expect(h.engine.snapshot(30).localPose).toBeNull();h.provider.dispose();
  });
  it("keeps the 659 baseline distinct from the new startup admission",async()=>{
    const h=setup();await h.provider.start();const old=originalFlowViewerFixture();Object.assign(old.diagnostic.sourceInput,{imuLossAdmission:genericOriginalFlowViewerFixture().diagnostic.sourceInput.imuLossAdmission});h.receive(h.packet(old));expect(h.events.filter(e=>e.kind==="provider-pose")).toHaveLength(0);h.provider.dispose();
  });
});
