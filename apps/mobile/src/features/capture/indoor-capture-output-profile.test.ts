import { Buffer } from "node:buffer";
import { describe, expect, it, vi } from "vitest";
import { IndoorCaptureController, decodeCaptureGray, type NativeCaptureFrame } from "./indoor-capture-controller";
import { DEFAULT_NATIVE_CAPTURE_OUTPUT_PROFILE, NATIVE_CAPTURE_OUTPUT_PROFILES, type NativeCaptureOutputProfile } from "../../../modules/walkthu-indoor-capture/capture-output-profile";

const epoch = "authored-profile-session";
function frame(profile?: NativeCaptureOutputProfile, width = 160, height = 120) {
  return { protocol: "walkthu-android-capture-v1", kind: "camera-frame-candidate", token: `${epoch}:frame-transport:callback-1`,
    sessionEpoch: epoch, frameId: `${epoch}:image-coordinates`, frameEpoch: "7", nativeFrameId: null,
    ...(profile ? { outputProfile: profile } : {}),
    sourceClock: { id: "android-camera-imageinfo", epoch, value: "1234567890123456789", unit: "ns", semantics: "api-image-timestamp", timestampSource: "unknown" },
    receiptClock: { id: "android-elapsed-realtime", epoch, value: "9007199254740993", unit: "ns", semantics: "receipt-only" },
    outputWidth: width, outputHeight: height, outputRowStride: width, format: "gray8", rotationDegreesToUpright: 270, rotationAppliedToPixels: false,
    sourceDimensions: [640, 480], cropRect: [0, 0, 640, 480], sourceRowStride: 640, sourcePixelStride: 1,
    pixelTransform: "sourceX=left+floor((2*x+1)*cropWidth/(2*outputWidth));sourceY=top+floor((2*y+1)*cropHeight/(2*outputHeight));no-rotation",
    pixelsBase64: Buffer.alloc(width * height, 37).toString("base64"),
    captureResultMatched: false, captureResult: null, captureResultFrameNumber: null, mappingErrorNs: null,
    intrinsics: null, extrinsics: null, mirroring: "unknown", acquisitionQualification: "unknown", backendCalibrationEligible: false };
}
async function session(outputProfile?: NativeCaptureOutputProfile) {
  const processed: NativeCaptureFrame[] = [];
  const processor = { processFrame: vi.fn((packet: NativeCaptureFrame) => { processed.push(packet); return { state: "unknown" as const, featureCount: 0, reason: "authored-no-estimator" }; }), reset: vi.fn() };
  const controller = new IndoorCaptureController({ available: true, requestPermission: async () => ({ granted: true }), outputProfile, processor });
  controller.setMounted(true); await controller.start(); const ticket = controller.snapshot().generation;
  const transport = { acknowledgeFrame: vi.fn(async () => true), acknowledgeImu: vi.fn(async () => true) };
  controller.setTransport(ticket, transport); controller.status(ticket, { protocol: "walkthu-android-capture-v1", sessionEpoch: epoch, state: "warming" });
  return { controller, ticket, processor, processed, transport };
}
describe("explicit native capture output budget", () => {
  it("retains the default and accepts legacy diagnostic envelopes without a claimed new profile", async () => {
    expect(DEFAULT_NATIVE_CAPTURE_OUTPUT_PROFILE).toBe("diagnostic-160x120");
    const s = await session(); await s.controller.receiveFrame(s.ticket, frame());
    expect(s.processed[0].outputProfile).toBe(DEFAULT_NATIVE_CAPTURE_OUTPUT_PROFILE);
    expect(s.controller.snapshot()).toMatchObject({ active: true, framesProcessed: 1, metricPose: null, cameraCalibration: null });
    s.controller.stop();
  });
  it("passes the full opt-in 76800-byte / 102400-character budget and exact original provenance", async () => {
    const raw = frame("tracking-320x240", 320, 240), s = await session("tracking-320x240");
    expect(raw.pixelsBase64.length).toBe(102400); await s.controller.receiveFrame(s.ticket, raw);
    const packet = s.processed[0]; expect(packet).toMatchObject({ outputProfile: "tracking-320x240", outputWidth: 320, outputHeight: 240, frameEpoch: "7", sourceClock: raw.sourceClock, receiptClock: { value: "9007199254740993" }, pixelTransform: raw.pixelTransform, captureResult: null });
    expect(decodeCaptureGray(packet.pixelsBase64!, packet.outputWidth * packet.outputHeight)).toEqual(new Uint8Array(76800).fill(37));
    expect(s.transport.acknowledgeFrame).toHaveBeenCalledOnce();
    expect(s.controller.snapshot()).toMatchObject({ metricPose: null, backendConsumedWatermark: null, cameraCalibration: null }); s.controller.stop();
  });
  it.each([
    [undefined, "tracking-320x240", 320, 240],
    ["tracking-320x240", undefined, 160, 120],
    ["tracking-320x240", "diagnostic-160x120", 160, 120],
    ["diagnostic-160x120", "diagnostic-160x120", 320, 240],
    ["tracking-320x240", "tracking-320x240", 160, 120],
    ["tracking-320x240", "tracking-320x240", 320, 200],
    ["tracking-320x240", "tracking-320x240", 321, 240],
    ["tracking-320x240", "tracking-320x240", 320, 241],
  ] as const)("rejects mismatched profile/bounds %s %s %s %s before processing/ACK", async (expected, actual, width, height) => {
    const s = await session(expected); await s.controller.receiveFrame(s.ticket, frame(actual, width, height));
    expect(s.processor.processFrame).not.toHaveBeenCalled(); expect(s.transport.acknowledgeFrame).not.toHaveBeenCalled();
    expect(s.controller.snapshot()).toMatchObject({ active: false, phase: "failed", reason: "invalid-frame-envelope" });
  });
  it("rejects oversize transport, invented profile and malformed canonical base64", async () => {
    for (const mutate of [(raw: Record<string, unknown>) => { raw.pixelsBase64 = "A".repeat(102404); }, (raw: Record<string, unknown>) => { raw.outputProfile = "tracking-1280x720"; }, (raw: Record<string, unknown>) => { raw.outputProfile = undefined; }, (raw: Record<string, unknown>) => { raw.outputProfile = null; }]) {
      const s = await session("tracking-320x240"), raw = frame("tracking-320x240", 320, 240); mutate(raw);
      await s.controller.receiveFrame(s.ticket, raw); expect(s.processed).toHaveLength(0); expect(s.controller.snapshot().phase).toBe("failed");
    }
    expect(() => decodeCaptureGray("A".repeat(102404), 76801)).toThrow("gray-size");
    expect(() => decodeCaptureGray("!" + "A".repeat(102399), 76800)).toThrow("gray-base64");
    expect(NATIVE_CAPTURE_OUTPUT_PROFILES["tracking-320x240"].maxPixels).toBe(76800);
  });
  it("rejects invalid caller profile before permission or native mount", () => {
    const permission = vi.fn(); expect(() => new IndoorCaptureController({ available: true, requestPermission: permission, outputProfile: "unsafe" as NativeCaptureOutputProfile })).toThrow(RangeError);
    expect(permission).not.toHaveBeenCalled();
  });
});
