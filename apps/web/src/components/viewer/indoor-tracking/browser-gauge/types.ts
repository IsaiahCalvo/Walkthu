import type { IndoorPagePoint } from "@walkthrough/shared";
import type { BrowserCameraFrame } from "../browser-camera-frames";
import type { FeatureObservationResult } from "../../../../../../../experiments/visual-features/feature-observations.js";
import type { CameraObservationSource } from "../camera-observations";
export type BrowserGaugeOwner = Readonly<{ ownerId: string; walkthroughId: string; sessionId: string; ownerEpoch: string }>;
export type BrowserGaugeSourceReference = Readonly<{
  epoch: string; imageFrameId: string; sourceReadOrdinal: number; callbackSequence: number;
  /** Browser Worker ingress count; the private plan uses a separate numerical delivery domain. */
  requestSequence: number; receiptPerformanceMs: number;
}>;
export type BrowserGaugeState = Readonly<{
  state: "off" | "waiting" | "tracking" | "withdrawn";
  reason: string; canConfirmCurrent: boolean;
  currentSource: BrowserGaugeSourceReference | null;
  point: IndoorPagePoint | null;
  anchorCount: number; registrationStatus: string;
  droppedWhileBusy: number; staleResults: number;
}>;
export type BrowserGaugeWorker = {
  postMessage(message: unknown): void;
  terminate(): void;
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
};
export type BrowserGaugeOptions = {
  owner: BrowserGaugeOwner;
  isCurrent(): boolean;
  nowPerformance(): number;
  createWorker?(): BrowserGaugeWorker;
  onChange(state: BrowserGaugeState): void;
  schedule?(callback: () => void, ms: number): ReturnType<typeof setTimeout>;
  cancel?(handle: ReturnType<typeof setTimeout>): void;
};
export type BrowserGaugeController = {
  captureSource(source: CameraObservationSource): void;
  deliver(frame: Omit<BrowserCameraFrame, "data">, observations: FeatureObservationResult): void;
  setPhysicalLevel(level: string | null): void;
  confirmHere(page: IndoorPagePoint, fixEventId: string): boolean;
  resetRegistration(): void;
  sourceLost(reason: string): void;
  invalidateCurrent(reason: string): void;
  snapshot(): BrowserGaugeState;
  close(): void;
};
