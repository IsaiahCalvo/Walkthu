/** Raw clock identity is retained even when no acquisition-to-session mapping exists. */
export type IndoorClock = {
  id: string;
  epoch: string;
  value: number | string | null;
  unit: "s" | "ms" | "ns" | "unix-ms" | "sample-index" | "unknown";
  semantics: "acquisition" | "receipt-only" | "nominal-index" | "prediction";
  mappedSessionMs: number | null;
  mappingErrorMs: number | null;
};

export type IndoorEnvelope = {
  eventId: string;
  receivedSessionMs: number;
  clock: IndoorClock;
};

export type IndoorPagePoint = {
  documentId: string;
  assetId: string;
  pageIndex: number;
  xPct: number;
  yPct: number;
  /** Unrotated source-page dimensions; fractional axes alone are not isotropic. */
  width: number;
  height: number;
};

export type IndoorPose = {
  providerId: string;
  frameId: string;
  frameEpoch: string;
  /** Relative to positive physical up; source-frame identity alone does not specify this. */
  horizontalHandedness: "right-handed-up" | "left-handed-up" | "unknown";
  xM: number;
  yM: number;
  upM: number | null;
  reportedErrorM: number | null;
  tracking: "tracking" | "limited" | "lost";
  qualification: "qualified" | "conditional" | "unknown";
  qualificationEvidenceId: string | null;
  nativeBuildId: string | null;
  providerVersion: string | null;
  correlationGroups: readonly string[];
  /** Only an actual provider floor tag; never a browsed document/storage ID. */
  physicalFloorId?: string | null;
};

export type IndoorSignal = "acceleration" | "gyroscope" | "magnetic" | "pressure" |
  "steps" | "location" | "wifi" | "ble" | "ranging" | "camera" | "vio" | "depth";

export type IndoorTrackingEvent = IndoorEnvelope & (
  | { kind: "confirm-location"; physicalFloorId: string | null; page: IndoorPagePoint }
  | { kind: "provider-pose"; pose: IndoorPose }
  | { kind: "pressure"; pressurePa: number; providerId: string }
  | { kind: "signal-status"; signal: IndoorSignal; status: "available" | "unknown" | "denied" | "failed" | "unsupported"; reason: string }
  | { kind: "tracking-control"; action: "pause" | "resume" | "stop" }
  | { kind: "plan-asset-current"; documentId: string; assetId: string }
);

export type IndoorFix = {
  eventId: string;
  atSessionMs: number;
  physicalFloorId: string | null;
  page: IndoorPagePoint;
  clock: IndoorClock;
};

export type IndoorRegistration = {
  providerKey: string;
  documentId: string;
  assetId: string;
  pageIndex: number;
  physicalFloorId: string;
  width: number;
  height: number;
  /** Pixel-space similarity: [x,y] = [a*x-b*y+tx, b*x+a*y+ty]. */
  a: number;
  b: number;
  tx: number;
  ty: number;
  providerYSign: 1 | -1;
  anchorEventIds: readonly [string, string];
  correctionEventId: string | null;
  basis: "two-explicit-location-fixes-similarity-assumption";
};

export type IndoorTrackingSnapshot = {
  sessionId: string;
  atSessionMs: number;
  mode: "tracking" | "paused" | "stopped";
  state: "no-fix" | "awaiting-provider" | "awaiting-registration" | "estimated" | "outside-sheet" | "lost";
  /** Current eligible source/tie state; a saved manual fix alone is never a source anchor. */
  registrationProgress: "source-unavailable" | "needs-first-fix" | "needs-separated-fix" | "registered";
  reason: string;
  lastConfirmedFix: IndoorFix | null;
  physicalFloorId: string | null;
  floorStatus: "confirmed-at-fix" | "conditional-continuity" | "unknown";
  localPose: (IndoorPose & { eventId: string; atSessionMs: number; timeBasis: "acquisition" | "prediction" | "receipt-only"; clock: IndoorClock }) | null;
  pageEstimate: (IndoorPagePoint & { registration: IndoorRegistration; reportedProviderErrorM: number | null }) | null;
  pressureHint: { relativeHeightM: number; referenceFixId: string; model: "standard-atmosphere-relative-height-not-floor-truth" } | null;
  uncertainty: "unknown" | "provider-reported-not-calibrated";
  signalStatus: Partial<Record<IndoorSignal, { status: string; reason: string }>>;
  availableProviderIds: readonly string[];
  agreeingProviderIds: readonly string[];
  acceptedEvents: number;
  rejectedEvents: number;
};

export type IndoorDecision = {
  accepted: boolean;
  reason: string;
  eventId: string | null;
  receivedSessionMs: number | null;
  /** The caller retains the original raw event; this is an immutable decision receipt. */
  clock: IndoorClock | null;
};
