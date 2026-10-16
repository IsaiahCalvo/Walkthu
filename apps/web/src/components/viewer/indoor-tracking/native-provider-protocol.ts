import type { IndoorTrackingEvent } from "@walkthrough/shared";

export const NATIVE_VIEWER_SCHEMA = "walkthu-native-viewer/v1" as const;
export const NATIVE_VIEWER_PACKET_BYTES = 32 * 1024;
/** Transport engineering bound at the engine's default receipt-age scale;
 * never an acquisition-age/physical-clock bound or owner performance requirement. */
export const NATIVE_VIEWER_PULL_MS = 1000;
export type NativeSourceEvent = Extract<IndoorTrackingEvent, { kind: "provider-pose" } | { kind: "signal-status" }>;
export type NativeViewerScope = { ownerId: string; walkthroughId: string };
export type NativeViewerDescriptor = NativeViewerScope & {
  schema: typeof NATIVE_VIEWER_SCHEMA; origin: string; navigationNonce: string;
};
export type NativeViewerAddress = NativeViewerScope & {
  schema: typeof NATIVE_VIEWER_SCHEMA; navigationNonce: string; requestId: string; webSessionId: string;
};
export type NativeViewerCommand = NativeViewerAddress & (
  { kind: "start" | "stop" } | { kind: "pull"; pullId: string; pullSequence: number }
);
export type NativeViewerPacket = NativeViewerAddress & (
  { kind: "ready"; state: "unknown" | "unsupported"; reason: string } |
  { kind: "ended" | "loss"; reason: string; nativeEvent?: NativeSourceEvent; diagnostic?: Record<string, unknown> | null } |
  { kind: "event"; pullId: string; pullSequence: number; nativeSessionEpoch: string;
    nativeEvent: NativeSourceEvent; diagnostic: Record<string, unknown> | null }
);
export const nativeRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
export const nativeId = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= 256;
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const nullableFinite = (value: unknown) => value === null || finite(value);
export function nativeSourceEvent(value: unknown): value is NativeSourceEvent {
  const event = nativeRecord(value), clock = nativeRecord(event?.clock);
  if (!event || !clock || !nativeId(event.eventId) || !finite(event.receivedSessionMs) || event.receivedSessionMs < 0 ||
      !nativeId(clock.id) || !nativeId(clock.epoch) || !["s", "ms", "ns", "unix-ms", "sample-index", "unknown"].includes(String(clock.unit)) ||
      !["acquisition", "receipt-only", "nominal-index", "prediction"].includes(String(clock.semantics)) ||
      !(clock.value === null || finite(clock.value) || (typeof clock.value === "string" && /^-?\d+(\.\d+)?$/.test(clock.value) && clock.value.length <= 128)) ||
      !nullableFinite(clock.mappedSessionMs) || !nullableFinite(clock.mappingErrorMs)) return false;
  if (event.kind === "signal-status") return event.signal === "vio" && nativeId(event.reason) &&
    ["available", "unknown", "denied", "failed", "unsupported"].includes(String(event.status));
  const pose = nativeRecord(event.pose);
  return event.kind === "provider-pose" && !!pose && nativeId(pose.providerId) && nativeId(pose.frameId) && nativeId(pose.frameEpoch) &&
    ["right-handed-up", "left-handed-up", "unknown"].includes(String(pose.horizontalHandedness)) && finite(pose.xM) && finite(pose.yM) &&
    nullableFinite(pose.upM) && pose.reportedErrorM === null && pose.nativeBuildId === null &&
    ["tracking", "limited", "lost"].includes(String(pose.tracking)) &&
    (pose.qualification === "conditional" || (pose.tracking !== "tracking" && pose.qualification === "unknown")) &&
    (pose.qualificationEvidenceId === null || nativeId(pose.qualificationEvidenceId)) &&
    (pose.providerVersion === null || nativeId(pose.providerVersion)) && Array.isArray(pose.correlationGroups) &&
    pose.correlationGroups.length <= 16 && pose.correlationGroups.every(nativeId) &&
    (pose.physicalFloorId === undefined || pose.physicalFloorId === null || nativeId(pose.physicalFloorId));
}
export function nativeJson(data: unknown): Record<string, unknown> | null {
  if (typeof data !== "string" || data.length > NATIVE_VIEWER_PACKET_BYTES || new TextEncoder().encode(data).length > NATIVE_VIEWER_PACKET_BYTES) return null;
  try { return nativeRecord(JSON.parse(data)); } catch { return null; }
}
export function nativeAddressMatches(row: Record<string, unknown>, address: NativeViewerAddress): boolean {
  return row.schema === NATIVE_VIEWER_SCHEMA && row.ownerId === address.ownerId && row.walkthroughId === address.walkthroughId &&
    row.navigationNonce === address.navigationNonce && row.requestId === address.requestId && row.webSessionId === address.webSessionId;
}
