import type { NativeCaptureFrame } from "./indoor-capture-controller";

export type OwnedCameraScope = Pick<NativeCaptureFrame, "sessionEpoch" | "frameId" | "frameEpoch" | "outputProfile" | "outputWidth" | "outputHeight" | "outputRowStride" | "rotationDegreesToUpright" | "sourceDimensions" | "cropRect" | "sourceRowStride" | "sourcePixelStride" | "pixelTransform">;
export type OwnedCameraContext = Readonly<{ owner: object; profileKey: string; sequence: number }>;
export type OwnedCameraSnapshot = Readonly<{
  phase: "active" | "retired"; reason: string;
  offered: number; copied: number; replaced: number; discardedOnRetire: number;
  ownershipAcksRequested: number; ownershipAcksFulfilled: number; ackFailures: number;
  processingStarted: number; processingFulfilled: number; completionCallbacks: number; lateResultsSuppressed: number;
  processingSequence: number | null; pendingSequence: number | null; retainedFrames: number; ackInFlight: boolean;
  backendConsumedWatermark: null; nativeImageRelease: "independent-of-packet-ack"; metricPose: null;
}>;
export type OwnedCameraMailbox = Readonly<{
  /** Accepts a canonical capture-controller packet, not an unvalidated native event. */
  offer(owner: object, profileKey: string, frame: NativeCaptureFrame): Readonly<{
    accepted: boolean; sequence?: number; ownership?: "independent-immutable-gray-packet"; reason: string;
  }>;
  stop(reason?: string): void;
  /** Caller must retain an external lifetime deadline for actual outstanding owners. */
  close(reason?: string): Promise<OwnedCameraSnapshot>;
  snapshot(): OwnedCameraSnapshot;
}>;
export function createOwnedCameraMailbox<Result>(options: {
  owner: object; profileKey: string; scope: OwnedCameraScope;
  isCurrent(owner: object, profileKey: string): boolean;
  acknowledgeFrame(token: string): boolean | Promise<boolean>;
  processFrame(frame: NativeCaptureFrame, context: OwnedCameraContext): Result | Promise<Result>;
  /** Synchronous bounded journal hook, before native publication ACK; no disk durability is inferred. */
  onOwned(frame: NativeCaptureFrame, sequence: number): void;
  /** Exact selected packet, never the latest arriving packet. Must be synchronous. */
  onCompleted(frame: NativeCaptureFrame, result: Result, context: OwnedCameraContext): void;
  /** Must synchronously withdraw/reset the processor generation before returning. */
  onRetire(reason: string): void;
  dispose(): void | Promise<void>;
}): OwnedCameraMailbox;
