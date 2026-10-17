import { beforeAll, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { PhoneLabAdapter } from "./phone-lab";
import type { PhoneLabCameraPixelObservation } from "./phone-lab-camera";

// Execute the committed native controller and actual pinned FAST/LK frontend on authored pixels.
// Fake GL validates its JS readback/call boundary only; no native hardware or camera accuracy claim.
const require = createRequire(import.meta.url);
const { createCameraObservationPipeline } = require("../../../../experiments/iphone-motion-check/camera-observations/pipeline.js");
const { buildCameraStatus } = require("../../../../experiments/iphone-motion-check/camera-observations/status.js");
let summaries: PhoneLabCameraPixelObservation[];
const sessionKey = "authored-camera-session";
const adapter = () => new PhoneLabAdapter({ sessionId: "test", epoch: "recording", platform: "ios" });
const event = (data: unknown, elapsedMs = 10000, type = "camera-observation") => ({ type, data, elapsedMs });
const status = (state: string, reason: string, receiptMs: number | null = 3000, receivedSessionMs: number | null = 3000) =>
  buildCameraStatus({ sessionKey, status: state, reason, receiptMs, receivedSessionMs });
const clone = <T>(value: T): T => structuredClone(value);
const cameraStatus = (result: ReturnType<PhoneLabAdapter["accept"]>) => result.trackingEvents[0];

beforeAll(async () => {
  const { VisualFeatureTracker } = await import("../../../../experiments/visual-features/tracker.js");
  let time = 100, nextHandle = 0, frame = 0;
  const timers = new Map<number, { callback: () => void; delay: number }>();
  const gl: Record<string, unknown> = {};
  for (const key of ["VERTEX_SHADER", "FRAGMENT_SHADER", "COMPILE_STATUS", "LINK_STATUS", "ARRAY_BUFFER", "STATIC_DRAW", "TEXTURE_2D",
    "TEXTURE_MIN_FILTER", "TEXTURE_MAG_FILTER", "LINEAR", "TEXTURE_WRAP_S", "TEXTURE_WRAP_T", "CLAMP_TO_EDGE", "RGBA", "UNSIGNED_BYTE",
    "FRAMEBUFFER", "COLOR_ATTACHMENT0", "FRAMEBUFFER_COMPLETE", "FLOAT", "TEXTURE0", "TRIANGLE_STRIP", "NO_ERROR"]) gl[key] = ++nextHandle;
  for (const name of ["Shader", "Program", "Buffer", "Texture", "Framebuffer"]) { gl[`create${name}`] = () => ({ name }); gl[`delete${name}`] = () => {}; }
  for (const name of ["shaderSource", "compileShader", "attachShader", "linkProgram", "bindBuffer", "bufferData", "bindTexture", "texParameteri", "texImage2D",
    "bindFramebuffer", "framebufferTexture2D", "viewport", "useProgram", "enableVertexAttribArray", "vertexAttribPointer", "activeTexture", "uniform1i", "drawArrays",
    "flush", "endFrameEXP"]) gl[name] = () => {};
  gl.getShaderParameter = gl.getProgramParameter = () => true;
  gl.checkFramebufferStatus = () => gl.FRAMEBUFFER_COMPLETE; gl.getAttribLocation = () => 0;
  gl.getUniformLocation = () => ({}); gl.getError = () => gl.NO_ERROR;
  gl.readPixels = (_x: number, _y: number, width: number, height: number, _format: unknown, _type: unknown, bytes: Uint8Array) => {
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const sx = Math.max(0, x - frame % 3), sy = height - 1 - y;
      const value = ((Math.floor(sx / 5) * 73856093 ^ Math.floor(sy / 5) * 19349663) >>> 0) % 220 + 15;
      bytes.set([value, value, value, 255], 4 * (y * width + x));
    }
    frame++; time += 2;
  };
  summaries = [];
  const pipeline = createCameraObservationPipeline({ gl, Tracker: VisualFeatureTracker, sessionKey,
    createCameraTextureAsync: async () => ({}), destroyCameraTextureAsync: async () => {},
    nowPerformance: () => time, nowSessionMs: () => time - 100, onSummary: (summary: PhoneLabCameraPixelObservation) => summaries.push(summary),
    onFailure: (reason: string) => { throw Error(reason); },
    schedule: (callback: () => void, delay: number) => { const handle = ++nextHandle; timers.set(handle, { callback, delay }); return handle; },
    cancel: (handle: number) => timers.delete(handle) });
  expect(await pipeline.start()).toBe(true);
  for (let i = 0; i < 17; i++) {
    const [handle, task] = timers.entries().next().value!;
    timers.delete(handle); time += task.delay; task.callback();
  }
  pipeline.dispose();
  expect(summaries).toHaveLength(3); expect(timers.size).toBe(0);
});

describe("phone-lab native camera candidate boundary", () => {
  it("accepts a declared320 output summary without claiming source dimensions or calibration", () => {
    const raw = clone(summaries[0]);
    const higher = { ...raw, width: 320, height: 240,
      textureUvAtOutputPixelCenter: { u: "(x+0.5)/320", v: "1-(y+0.5)/240", origin: "output-top-left-pixel-indices" } };
    const result = adapter().accept(event(higher), 0);
    expect(result.accepted).toBe(true);
    expect(result.cameraCandidate?.observation).toEqual(higher);
    expect(result.cameraCandidate?.observation).toMatchObject({ rawSourceWidth: null, rawSourceHeight: null,
      intrinsics: null, extrinsics: null, metricPose: null, walkingHeadingRad: null, acquisitionQualification: "unknown" });
  });

  it("rejects mixed output grids and an old UV mapping attached to a320 summary", () => {
    for (const patch of [
      { width: 320 }, { height: 240 }, { width: 640, height: 480 },
      { width: 320, height: 240, textureUvAtOutputPixelCenter: summaries[0].textureUvAtOutputPixelCenter },
    ]) {
      const result = adapter().accept(event({ ...clone(summaries[0]), ...patch }), 0);
      expect(result.cameraCandidate).toBeNull();
      expect(result.reason).toBe("invalid-camera-pixel-profile");
    }
  });

  it("rejects a changed pixel grid within one epoch and leaves its last valid grid held", () => {
    const a = adapter();
    expect(a.accept(event(summaries[0]), 0).accepted).toBe(true);
    const changed = { ...clone(summaries[1]), width: 320, height: 240,
      textureUvAtOutputPixelCenter: { u: "(x+0.5)/320", v: "1-(y+0.5)/240", origin: "output-top-left-pixel-indices" } };
    const rejected = a.accept(event(changed, 10001), 1);
    expect(rejected.cameraCandidate).toBeNull();
    expect(rejected.reason).toBe("camera-output-grid-changed-within-epoch");
    expect(a.accept(event(summaries[1], 10002), 2).accepted).toBe(true);
  });

  it("accepts a new output grid only when a new capture epoch owns its pixel frame", () => {
    const a = adapter();
    expect(a.accept(event(summaries[0]), 0).accepted).toBe(true);
    const epoch = summaries[0].epoch.replace(/([1-9][0-9]*)$/, value => String(Number(value) + 1));
    const next = { ...clone(summaries[0]), epoch, frameId: `${epoch}:gl-output-pixel-frame`, width: 320, height: 240,
      receiptClock: { ...summaries[0].receiptClock, epoch },
      textureUvAtOutputPixelCenter: { u: "(x+0.5)/320", v: "1-(y+0.5)/240", origin: "output-top-left-pixel-indices" } };
    const accepted = a.accept(event(next, 10001), 1);
    expect(accepted.accepted).toBe(true);
    expect(accepted.cameraCandidate?.observation).toEqual(next);
  });

  it("consumes real native-controller summaries without turning pixel tracks into pose, activity or heading", () => {
    const a = adapter();
    const results = summaries.map((summary, i) => a.accept(event(summary, 10000 + i), i));
    expect(results.every(result => result.accepted)).toBe(true);
    expect(summaries[0].state).toBe("seeded");
    expect(summaries.slice(1).some(summary => summary.statesSinceSummary.tracked > 0)).toBe(true);
    for (const [i, result] of results.entries()) {
      expect(result.observations).toEqual([]); expect(result.activityInput).toBeNull();
      expect(result.trackingEvents).toHaveLength(1);
      expect(cameraStatus(result)).toMatchObject({ kind: "signal-status", signal: "camera" });
      expect(result.cameraCandidate).toMatchObject({ qualification: "conditional-api-profile", nativeBuildId: null,
        recordingEventIndex: i, receivedSessionMs: 10000 + i, unobservedReadAttempts: 0,
        observation: { captureTimestamp: null, nativeFrameId: null, acquisitionQualification: "unknown", intrinsics: null, extrinsics: null,
          metricPose: null, walkingHeadingRad: null, coordinateUnit: "pixels", physicalSensorOrientation: "unknown", mirroring: "unknown",
          receiptClock: { value: summaries[i].readbackPerformance.afterMs, mappedSessionMs: null, mappingErrorMs: null, acquisitionQualified: false } } });
      expect(result.cameraCandidate?.observation).toEqual(summaries[i]);
      expect(JSON.stringify(result.cameraCandidate)).not.toMatch(/"(?:tracks|pixels|rgba|data|deviceId)":/);
    }
  });

  it.each([["off", "default-off"], ["requesting", "requesting-camera"], ["warming", "permission-granted"],
    ["suspended", "app-background"], ["unknown", "status-limit"], ["denied", "camera-denied"], ["unsupported", "native-module-unavailable"],
    ["failed", "camera-preview-unavailable"]])("preserves actual status builder %s and never invents availability from permission", (state, reason) => {
    const raw = status(state, reason);
    const result = adapter().accept(event(raw, 10000, "camera-status"), 0);
    expect(result.accepted).toBe(true);
    expect(result.cameraCandidate?.observation).toEqual(raw);
    expect(cameraStatus(result)).toMatchObject({ signal: "camera", status: ["denied", "unsupported", "failed"].includes(state) ? state : "unknown" });
    expect(result.activityInput).toBeNull(); expect(result.observations).toEqual([]);
  });

  it("retains unavailable status clocks as null without substituting recording receipt or zero", () => {
    const result = adapter().accept(event(status("unknown", "unknown", null, null), 40, "camera-status"), 0);
    expect(result.accepted).toBe(true);
    expect(result.cameraCandidate).toMatchObject({ receiptClock: { value: 40 }, observation: { receivedSessionMs: null, receiptClock: { value: null } } });
    expect(cameraStatus(result)).toMatchObject({ clock: { value: 40, semantics: "receipt-only" }, status: "unknown" });
  });

  it("copies all retained bounded objects so raw mutation cannot rewrite previous results", () => {
    const raw = clone(summaries[0]), result = adapter().accept(event(raw), 0);
    raw.quality.seeded = 0; raw.receiptClock.value = 9; raw.statesSinceSummary.seeded = 500;
    raw.readbackPerformance.afterMs = 10; raw.textureUvAtOutputPixelCenter.u = "bad" as never;
    expect(result.cameraCandidate?.observation).toEqual(summaries[0]);
  });

  it("preserves distinct capture epochs and status epochs; rejects retired capture after off even after warming", () => {
    const a = adapter(); expect(a.accept(event(summaries[0], 100), 0).accepted).toBe(true);
    expect(a.accept(event(status("off", "explicit-off", 200, 100), 101, "camera-status"), 1).accepted).toBe(true);
    expect(a.accept(event(status("warming", "permission-granted", 201, 101), 102, "camera-status"), 2).accepted).toBe(true);
    const old = a.accept(event(summaries[1], 3000), 3);
    expect(old.reason).toBe("retired-camera-frame-epoch"); expect(old.accepted).toBe(false);
    const fresh = clone(summaries[0]); const ordinal = Number(fresh.epoch.split("camera-observation-")[1]);
    fresh.epoch = `${sessionKey}:camera-observation-${ordinal + 1}`; fresh.frameId = `${fresh.epoch}:gl-output-pixel-frame`;
    fresh.receiptClock.epoch = fresh.epoch; fresh.receivedSessionMs = 200;
    const valid = a.accept(event(fresh, 3001), 4); expect(valid.accepted).toBe(true);
    expect(valid.cameraCandidate?.observation.receiptClock.epoch).toBe(fresh.epoch);
    expect(a.accept(event(summaries[2], 3002), 5).reason).toBe("retired-camera-frame-epoch");
  });

  it("rejects same-epoch callback and source-clock rollback without accepting their later recording receipt", () => {
    for (const change of [(value: PhoneLabCameraPixelObservation) => { value.receiptClock.value = summaries[0].receiptClock.value; value.readbackPerformance.afterMs = value.receiptClock.value!; value.readbackPerformance.beforeMs = value.receiptClock.value!; },
      (value: PhoneLabCameraPixelObservation) => { value.readAttempts = 1; value.callbackSequence = 0;
        value.statesSinceSummary = { unknown: 0, seeded: 0, tracked: 0 }; value.statesSinceSummary[value.state] = 1; }]) {
      const a = adapter(); a.accept(event(summaries[0]), 0); const raw = clone(summaries[1]); change(raw);
      const invalid = a.accept(event(raw, 10001), 1); expect(invalid.reason).toBe("camera-callback-or-clock-rollback");
      expect(cameraStatus(invalid)).toMatchObject({ signal: "camera", status: "unknown" });
      expect(a.accept(event(summaries[1], 10002), 2).accepted).toBe(true);
    }
  });

  it("tracks status source-clock rollback and null does not erase a watermark", () => {
    const a = adapter(); a.accept(event(status("warming", "permission-granted", 500, 5), 100, "camera-status"), 0);
    expect(a.accept(event(status("unknown", "unknown", null, null), 101, "camera-status"), 1).accepted).toBe(true);
    expect(a.accept(event(status("off", "explicit-off", 499, 6), 102, "camera-status"), 2).reason).toBe("camera-status-clock-rollback");
    expect(a.accept(event(status("off", "explicit-off", 501, 4), 103, "camera-status"), 3).reason).toBe("camera-source-session-clock-rollback");
  });

  it("reports missing summary coverage numerically without reconstructing unseen frames", () => {
    const a = adapter(); a.accept(event(summaries[0]), 0);
    const result = a.accept(event(summaries[2], 10001), 1);
    expect(result.accepted).toBe(true);
    expect(result.cameraCandidate?.unobservedReadAttempts).toBe(summaries[2].readAttempts - summaries[0].readAttempts -
      Object.values(summaries[2].statesSinceSummary).reduce((sum, value) => sum + value, 0));
    expect(result.cameraCandidate!.unobservedReadAttempts).toBeGreaterThan(0);
  });

  it("preserves real unknown candidate state instead of promoting pixels to camera pose", () => {
    const raw = clone(summaries[0]); raw.state = "unknown"; raw.reason = "repeated-pixels-capture-freshness-unknown";
    raw.statesSinceSummary = { unknown: 1, seeded: 0, tracked: 0 }; raw.quality = { seeded: 0, previous: 0, forwardAccepted: 0, retained: 0, retainedRatio: null };
    const result = adapter().accept(event(raw), 0); expect(result.accepted).toBe(true);
    expect(cameraStatus(result)).toMatchObject({ signal: "camera", status: "unknown" }); expect(result.cameraCandidate?.observation.state).toBe("unknown");
  });

  it.each([
    ["unsafe callback", (d: any) => { d.callbackSequence = Number.MAX_SAFE_INTEGER; d.readAttempts = d.callbackSequence + 1; }],
    ["unsafe interval count", (d: any) => { d.statesSinceSummary.seeded = Number.MAX_SAFE_INTEGER + 1; }],
    ["fractional count", (d: any) => { d.quality.seeded = 8.5; }],
    ["array state coercion", (d: any) => { d.state = ["tracked"]; d.reason = "invalid-frame";
      d.statesSinceSummary = { unknown: 0, seeded: 0, tracked: 1 };
      d.quality = { seeded: 0, previous: 0, forwardAccepted: 0, retained: 0, retainedRatio: null }; }],
    ["array unknown state", (d: any) => { d.state = ["unknown"]; }],
    ["numeric state", (d: any) => { d.state = 0; }],
    ["too many features", (d: any) => { d.quality.seeded = 81; }],
    ["impossible interval", (d: any) => { d.statesSinceSummary.seeded = 2; }],
    ["nan receipt", (d: any) => { d.receiptClock.value = NaN; }],
    ["unsafe receipt precision", (d: any) => { d.receiptClock.value = Number.MAX_SAFE_INTEGER + 1; d.readbackPerformance.afterMs = d.receiptClock.value; }],
    ["unbounded session receipt", (d: any) => { d.receivedSessionMs = 1e100; }],
    ["null capture receipt", (d: any) => { d.receiptClock.value = null; }],
    ["false acquisition", (d: any) => { d.receiptClock.semantics = "acquisition"; }],
    ["false mapping", (d: any) => { d.receiptClock.mappingErrorMs = 0; }],
    ["reversed readback", (d: any) => { d.readbackPerformance.beforeMs = d.readbackPerformance.afterMs + 1; }],
    ["mismatched clock epoch", (d: any) => { d.receiptClock.epoch = "different"; }],
    ["malformed frame epoch", (d: any) => { d.epoch = "camera-observation-1"; }],
    ["false native frame id", (d: any) => { d.nativeFrameId = "callback-1"; }],
    ["unqualified calibration", (d: any) => { d.intrinsics = [1, 2, 3]; }],
    ["wrong coordinate unit", (d: any) => { d.coordinateUnit = "metres"; }],
    ["false physical up", (d: any) => { d.physicalSensorOrientation = "portrait"; }],
    ["unknown field", (d: any) => { d.futureProvider = "metric"; }],
    ["pixel payload", (d: any) => { d.rgba = [1, 2, 3]; }],
    ["track payload", (d: any) => { d.tracks = []; }],
    ["device id", (d: any) => { d.deviceId = "not-retained"; }],
  ])("rejects malformed/expanded pixel profile: %s", (_label, mutate) => {
    const raw = clone(summaries[0]); mutate(raw);
    const result = adapter().accept(event(raw), 0);
    expect(result.accepted).toBe(false); expect(result.cameraCandidate).toBeNull();
    expect(cameraStatus(result)).toMatchObject({ kind: "signal-status", signal: "camera", status: "failed" });
    expect(result.reason).not.toBe("non-sensor-event-ignored"); expect(result.activityInput).toBeNull();
  });

  it.each([null, {}, { ...status("unknown", "unknown"), status: "available" }, { ...status("unknown", "unknown"), reason: "raw error or image" },
    status("unknown", "unknown", -1), { ...status("unknown", "unknown"), metricPose: { x: 2 } }])("recognizes invalid status data as camera failure", raw => {
    const result = adapter().accept(event(raw, 10000, "camera-status"), 0);
    expect(result.accepted).toBe(false); expect(result.cameraCandidate).toBeNull();
    expect(cameraStatus(result)).toMatchObject({ signal: "camera", status: "failed" });
  });

  it("rejects foreign sessions and unknown profile versions without growing an identity map", () => {
    const a = adapter(); a.accept(event(summaries[0]), 0);
    const foreign = buildCameraStatus({ sessionKey: "other", status: "unknown", reason: "unknown", receiptMs: 1000, receivedSessionMs: 1000 });
    expect(a.accept(event(foreign, 10001, "camera-status"), 1).reason).toBe("camera-session-conflict");
    const raw = clone(summaries[1]); (raw as any).version = 2;
    expect(a.accept(event(raw, 10002), 2).accepted).toBe(false);
  });
});
