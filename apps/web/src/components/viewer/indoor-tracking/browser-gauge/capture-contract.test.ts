import { expect, it, vi } from "vitest";
import { createCameraObservations, type CameraObservationSource } from "../camera-observations";
import type { BrowserCameraFrame, BrowserCameraFrameEnvironment, BrowserCameraVideo, BrowserVideoFrameMetadata } from "../browser-camera-frames";
import type { FeatureObservationResult } from "../../../../../../../experiments/visual-features/feature-observations.js";

// Authored pixel/readback environment. This exercises the actual capture/frontend
// handoff, without claiming hardware permission, native acquisition or Worker load.
function capture(outputProfile?: "tracking320-v1") {
  const callbacks = new Map<number, (now: number, metadata: BrowserVideoFrameMetadata) => void>(); let serial = 0, at = 1000;
  const track = Object.assign(new EventTarget(), { muted: false, readyState: "live", getSettings: () => ({ deviceId: "authored" }), stop: vi.fn() });
  const video: BrowserCameraVideo = Object.assign(new EventTarget(), { muted: false, playsInline: false, srcObject: null,
    videoWidth: 640, videoHeight: 480, currentTime: 0, readyState: 2, play: async () => {}, pause: () => {},
    requestVideoFrameCallback: (callback: (now: number, metadata: BrowserVideoFrameMetadata) => void) => { callbacks.set(++serial, callback); return serial; },
    cancelVideoFrameCallback: (id: number) => { callbacks.delete(id); } });
  const environment: BrowserCameraFrameEnvironment = { secureContext: true, getUserMedia: async () => ({ getTracks: () => [track], getVideoTracks: () => [track] }),
    createVideo: () => video, createCanvas: () => ({ width: 0, height: 0, getContext: () => ({ clearRect() {}, drawImage() {}, getImageData: (_x, _y, w, h) => {
      const data = new Uint8ClampedArray(w*h*4);
      for (let y=0;y<h;y++)for(let x=0;x<w;x++){const v=((Math.floor(x/5)*73856093^Math.floor(y/5)*19349663)>>>0)%220+15;data.set([v,v,v,255],4*(y*w+x));}
      return { data };
    } }) }), performanceNow: () => at, requestAnimationFrame: () => 0, cancelAnimationFrame() {}, document: Object.assign(new EventTarget(), { hidden: false }) };
  const sources: CameraObservationSource[] = [], frames: Array<{ frame: Omit<BrowserCameraFrame,"data">; observations: FeatureObservationResult }> = [], order: string[] = [];
  const source = createCameraObservations({ outputProfile, environment, nowSessionMs: () => at-900, timeOriginPerformanceMs: 900,
    onEvent() {}, onSource: scope => { sources.push(scope); order.push("source"); },
    onFeatureFrame: (frame, observations) => { frames.push({frame,observations}); order.push("frame"); } });
  const fire = () => { at+=100; const [id,callback]=callbacks.entries().next().value!;callbacks.delete(id);callback(at-1,{mediaTime:at/1000,presentationTime:at-4,expectedDisplayTime:at+10,captureTime:at-20}); };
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
