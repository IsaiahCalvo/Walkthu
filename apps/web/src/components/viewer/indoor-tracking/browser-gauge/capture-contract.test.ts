import { expect, it, vi } from "vitest";
import { createBrowserGaugeRuntime, BROWSER_GAUGE_PROTOCOL } from "./runtime.mjs";
import { BROWSER_KERNEL_SHA256 } from "./processing-id.mjs";
import { createCameraObservations, type CameraObservationSource } from "../camera-observations";
import type { BrowserCameraFrame, BrowserCameraFrameEnvironment, BrowserCameraVideo, BrowserVideoFrameMetadata } from "../browser-camera-frames";
import type { FeatureObservationResult } from "../../../../../../../experiments/visual-features/feature-observations.js";

// Authored pixel/readback environment. This exercises the actual capture/frontend
// handoff, without claiming hardware permission, native acquisition or Worker load.
function capture(outputProfile?: "tracking320-v1", observer?: {
  source(value: CameraObservationSource): void;
  frame(value: Omit<BrowserCameraFrame,"data">, observations: FeatureObservationResult): void;
}) {
  const callbacks = new Map<number, (now: number, metadata: BrowserVideoFrameMetadata) => void>(); let serial = 0, at = 1000, offsetX = 0, offsetY = 0;
  const track = Object.assign(new EventTarget(), { muted: false, readyState: "live", getSettings: () => ({ deviceId: "authored" }), stop: vi.fn() });
  const video: BrowserCameraVideo = Object.assign(new EventTarget(), { muted: false, playsInline: false, srcObject: null,
    videoWidth: 640, videoHeight: 480, currentTime: 0, readyState: 2, play: async () => {}, pause: () => {},
    requestVideoFrameCallback: (callback: (now: number, metadata: BrowserVideoFrameMetadata) => void) => { callbacks.set(++serial, callback); return serial; },
    cancelVideoFrameCallback: (id: number) => { callbacks.delete(id); } });
  const environment: BrowserCameraFrameEnvironment = { secureContext: true, getUserMedia: async () => ({ getTracks: () => [track], getVideoTracks: () => [track] }),
    createVideo: () => video, createCanvas: () => ({ width: 0, height: 0, getContext: () => ({ clearRect() {}, drawImage() {}, getImageData: (_x, _y, w, h) => {
      const data = new Uint8ClampedArray(w*h*4);
      for (let y=0;y<h;y++)for(let x=0;x<w;x++){const v=((Math.floor((x-offsetX)/5)*73856093^Math.floor((y-offsetY)/5)*19349663)>>>0)%220+15;data.set([v,v,v,255],4*(y*w+x));}
      return { data };
    } }) }), performanceNow: () => at, requestAnimationFrame: () => 0, cancelAnimationFrame() {}, document: Object.assign(new EventTarget(), { hidden: false }) };
  const sources: CameraObservationSource[] = [], frames: Array<{ frame: Omit<BrowserCameraFrame,"data">; observations: FeatureObservationResult }> = [], order: string[] = [];
  const source = createCameraObservations({ outputProfile, environment, nowSessionMs: () => at-900, timeOriginPerformanceMs: 900,
    onEvent() {}, onSource: scope => { sources.push(scope); order.push("source"); observer?.source(scope); },
    onFeatureFrame: (frame, observations) => { frames.push({frame,observations}); order.push("frame"); observer?.frame(frame,observations); } });
  const fire = (dx = 0, dy = 0, elapsed = 100) => { at+=elapsed; offsetX=dx; offsetY=dy; const [id,callback]=callbacks.entries().next().value!;callbacks.delete(id);callback(at-1,{mediaTime:at/1000,presentationTime:at-4,expectedDisplayTime:at+10,captureTime:at-20}); };
  return { source, sources, frames, order, video, fire };
}
it("default640 remains distinct from explicit320 and source construction precedes the actual frontend handoff", async () => {
  for (const [profile,width,height] of [[undefined,640,480],["tracking320-v1",320,240]] as const) {
    const h=capture(profile);expect(await h.source.start()).toBe(true);h.fire();
    expect(h.order).toEqual(["source","frame"]);expect(h.sources[0]).toMatchObject({width,height,receiptClockId:"browser-performance-receipt",ordinalOrigin:"browser-callback-sequence-minus-one"});
    const {frame,observations}=h.frames[0];expect(frame).not.toHaveProperty("data");expect(frame.pixelTransform.scale).toBe(width/640);
    expect(observations.streamId).toBe(h.sources[0].featureStreamId);expect(observations.provenance).toMatchObject({epoch:frame.epoch,frameId:frame.frameId,imageTransformId:frame.imageTransformId,callbackSequence:frame.callbackSequence});
    expect(observations.provenance?.captureClock).toEqual(frame.captureClock);expect(frame.captureClock?.acquisitionQualified).toBe(false);
    expect(frame.intrinsics).toBeNull();expect(observations.metricPose).toBeNull();await h.source.stop();
  }
});
it("explicit320 preserves portrait aspect ratio and new dimensions announce a new source before new-frame delivery", async () => {
  const h=capture("tracking320-v1");h.video.videoWidth=1080;h.video.videoHeight=1920;await h.source.start();h.fire();
  expect(h.sources[0]).toMatchObject({width:135,height:240,sourceWidth:1080,sourceHeight:1920,pixelTransform:{scale:.125}});
  h.video.videoWidth=640;h.video.videoHeight=480;h.fire();expect(h.sources).toHaveLength(2);
  expect(h.sources[1].epoch).not.toBe(h.sources[0].epoch);expect(h.order).toEqual(["source","frame","source","frame"]);
  expect(h.frames[1].frame.epoch).toBe(h.sources[1].epoch);expect(h.frames[1].observations.streamId).toBe(h.sources[1].featureStreamId);await h.source.stop();
});

it("actual capture/frontend/adapter reasons reach bounded diagnostics without fabricating observation support or a pose", async () => {
  // Actual frontend and numerical owner behind authored synchronous transport;
  // this is not a real Worker/browser/hardware performance claim.
  const runtime=createBrowserGaugeRuntime(), owner={ownerId:"authored",walkthroughId:"walk",sessionId:"capture-contract",ownerEpoch:"e"};
  let serial=0;const replies: Array<ReturnType<typeof runtime.accept>>=[];
  const send=(op:string,body:Record<string,unknown>)=>runtime.accept({protocol:BROWSER_GAUGE_PROTOCOL,id:String(++serial),op,owner,processingImplementationSha256:BROWSER_KERNEL_SHA256,...body});
  const h=capture("tracking320-v1",{
    source(scope){const focal=Math.max(scope.width,scope.height);const initialized=send("init",{source:scope,
      model:{protocol:"walkthu-declared-ordinal-camera-model/v1",id:"authored-unmeasured",width:scope.width,height:scope.height,
        K:[focal,0,(scope.width-1)/2,0,focal,(scope.height-1)/2,0,0,1],axes:"software-image-x-right-y-down-z-forward",
        intrinsicsProvenance:"explicit-developer-intrinsics-not-measured",distortion:"declared-zero-unmeasured",physicalCameraAxes:"unknown"}});
      expect(initialized.kind).toBe("status");},
    frame(frame,observations){replies.push(send("frame",{frame,observations}));},
  });
  await h.source.start();h.fire();h.fire(3,2);h.fire(3,2);h.fire(6,4);h.fire(9,6,400);
  expect(replies.map(row=>row.diagnostics.frontend.inputReason)).toEqual([
    "source-context-seeded","pixel-correspondences-only","repeated-pixels-capture-freshness-unknown","features-reseeded","receipt-gap"]);
  expect(replies.map(row=>row.diagnostics.frontend.inputReadAttempt)).toEqual([0,1,2,3,4]);
  expect(replies[1].diagnostics.frontend.observationCount).toBeGreaterThanOrEqual(8);
  expect(replies[2].diagnostics.frontend.retiredFeatureCount).toBe(replies[1].diagnostics.frontend.observationCount);
  expect(replies[3].diagnostics.frontend.quality.seeded).toBeGreaterThanOrEqual(8);
  expect(replies[3].diagnostics.frontend.observationCount).toBe(0);
  expect(replies.every(row=>row.diagnostics.numerical.pnpCallsThisInput===0&&row.canConfirmCurrent===false&&row.conditionalPlan===null)).toBe(true);
  expect(replies.map(row=>row.currentSource.callbackSequence)).toEqual([1,2,3,4,5]);
  await h.source.stop();
});
