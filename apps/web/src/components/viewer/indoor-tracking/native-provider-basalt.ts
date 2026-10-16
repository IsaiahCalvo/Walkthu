import type { NativeSourceEvent } from "./native-provider-protocol";
import { nativeId, nativeRecord } from "./native-provider-protocol";

const ns = (value: unknown): value is string => typeof value === "string" && /^(0|[1-9][0-9]{0,18})$/.test(value) && BigInt(value) <= BigInt("9223372036854775807");
function sourceInputContext(value: unknown, raw: Record<string, unknown>): string | null {
  const input = nativeRecord(value), camera = nativeRecord(input?.rawCameraSourceClock), receipt = nativeRecord(input?.rawCameraReceiptClock), scope = nativeRecord(input?.metadataScope);
  if (input?.protocol !== "native-worker-source-evidence/v1" || input.nativeQualified !== false || input.sourceToHostMapping !== null ||
    input.consumptionMeaning !== "dependencies-of-actual-consumed-derived-grid-not-raw-ABI-pop" ||
    input.captureId !== raw.captureId || input.profileRestartKey !== raw.profileRestartKey || input.actualBackendConsumedNs !== raw.consumedImuNs ||
    camera?.value !== raw.targetNs || !nativeId(input.rawCameraFrameId) || !nativeId(input.rawCameraFrameEpoch) || !scope) return null;
  for (const clock of [camera, receipt]) {
    if (!clock || !nativeId(clock.id) || !nativeId(clock.epoch) || clock.unit !== "ns" || !ns(clock.value) || !nativeId(clock.semantics) ||
      !(clock.timestampSource === undefined || clock.timestampSource === null || nativeId(clock.timestampSource))) return null;
  }
  for (const field of ["sessionEpoch", "cameraBindingEpoch", "opticalFrameId", "opticalEpoch"]) if (!nativeId(scope[field])) return null;
  if (scope.sessionEpoch !== raw.clockEpoch) return null;
  if (!Array.isArray(input.backendConsumedGridTimes) || input.backendConsumedGridTimes.length === 0 || input.backendConsumedGridTimes.length > 4096 || !input.backendConsumedGridTimes.every(ns) ||
    !Array.isArray(input.contributingNativeSources) || input.contributingNativeSources.length === 0 || input.contributingNativeSources.length > 192) return null;
  const registrations = new Set<string>();
  for (const value of input.contributingNativeSources) {
    const row = nativeRecord(value);
    if (!row || !["accelerometer", "gyroscope"].includes(String(row.kind)) || !ns(row.rawSensorTimestampNs) || !ns(row.rawReceiptElapsedRealtimeNs) ||
      !nativeId(row.registrationId) || !nativeId(row.registrationEpoch) || !nativeId(row.unit) ||
      row.coordinateFrame !== "android-sensor-device" || row.registrationEvidence !== "api-reported-not-physical-attestation" ||
      typeof row.observationOrdinal !== "number" || !Number.isSafeInteger(row.observationOrdinal) || row.observationOrdinal < 0) return null;
    registrations.add(JSON.stringify([row.kind, row.registrationId, row.registrationEpoch, row.unit, row.coordinateFrame]));
  }
  return JSON.stringify([input.rawCameraFrameId, input.rawCameraFrameEpoch, camera!.id, camera!.epoch, receipt!.id, receipt!.epoch,
    scope.sessionEpoch, scope.cameraBindingEpoch, scope.opticalFrameId, scope.opticalEpoch, [...registrations].sort()]);
}
/** Validate the bounded output of the owned mobile/shared state, not graph
 * convergence or hardware attestation in the browser. Keep native provenance;
 * none of these clocks is converted to the web session clock. */
export function basaltViewerEvidence(source: NativeSourceEvent, diagnostic: Record<string, unknown> | null, nativeSessionEpoch: string): {
  target: bigint; consumed: bigint; emission: bigint; captureId: string; context: string;
} | null {
  const raw = nativeRecord(diagnostic?.raw), projection = nativeRecord(diagnostic?.projectionEvidence);
  if (source.kind !== "provider-pose" || source.pose.providerId !== "basalt-observer-conditional" || source.pose.frameId !== "Basalt-configured-world-XY-Z" || source.pose.qualification !== "conditional" ||
    source.clock.id !== "basalt-js-receipt" || source.clock.semantics !== "receipt-only" || source.clock.unit !== "ms" ||
    typeof source.clock.value !== "number" || source.clock.value < 0 || source.clock.mappedSessionMs !== null || source.clock.mappingErrorMs !== null ||
    source.pose.horizontalHandedness !== "right-handed-up" || source.pose.physicalFloorId != null ||
    diagnostic?.state !== "conditional" || diagnostic.nativeQualified !== false || diagnostic.physicalAccuracy !== null ||
    raw?.source !== "walkthu-basalt-viewer-source-v1" || source.pose.frameEpoch !== raw.frameEpoch || raw.sessionEpoch !== nativeSessionEpoch || raw.clockEpoch !== nativeSessionEpoch ||
    raw.qualification !== "conditional" || raw.qualificationBasis !== "explicit-unmeasured-Basalt-model-and-current-graph-lineage" ||
    raw.coordinateBasis !== "Basalt-world-XY-and-positive-Z-from-configured-gravity-model" || raw.nativeQualified !== false ||
    projection?.basis !== "conditional-configured-basalt-gravity-model" || projection.physicalUp !== "unknown") return null;
  for (const field of ["physicalUp", "reportedErrorM", "walkingHeading", "physicalFloor", "geometricInlierVerification", "visualObservability", "sameWorldRecoveryQualified"])
    if (raw[field] !== null) return null;
  for (const field of ["sourceClock", "clockEpoch", "frameEpoch", "worldEpoch", "profileId", "captureId"])
    if (!nativeId(raw[field])) return null;
  if (typeof raw.profileRestartKey !== "string" || !raw.profileRestartKey.length || raw.profileRestartKey.length > 16384 ||
    typeof raw.artifactSha256 !== "string" || !/^[a-f0-9]{64}$/.test(raw.artifactSha256) ||
    typeof raw.reactorHandle !== "number" || !Number.isSafeInteger(raw.reactorHandle) || raw.reactorHandle < 1 || raw.reactorHandle > 2147483647 ||
    typeof raw.observerInstanceEpoch !== "string" || !/^[1-9][0-9]{0,19}$/.test(raw.observerInstanceEpoch) || BigInt(raw.observerInstanceEpoch) > BigInt("18446744073709551615") ||
    !["targetNs", "consumedImuNs", "emissionSteadyNs", "receiptSteadyNs"].every(field => ns(raw[field])) ||
    ![raw.xM, raw.yM, raw.upM].every(value => typeof value === "number" && Number.isFinite(value)) ||
    ![raw.continuousLandmarks, raw.consecutiveSupportedEmissions].every(value => typeof value === "number" && Number.isSafeInteger(value) && value >= 0) ||
    !Array.isArray(raw.quaternionWxyz) || raw.quaternionWxyz.length !== 4 || !raw.quaternionWxyz.every(value => typeof value === "number" && Number.isFinite(value)) ||
    raw.xM !== source.pose.xM || raw.yM !== source.pose.yM || raw.upM !== source.pose.upM) return null;
  const sourceContext = sourceInputContext(diagnostic.sourceInput, raw);
  if (sourceContext === null) return null;
  const target = BigInt(raw.targetNs as string), consumed = BigInt(raw.consumedImuNs as string), emission = BigInt(raw.emissionSteadyNs as string);
  if (target <= BigInt(0) || consumed < target || BigInt(raw.receiptSteadyNs as string) < emission) return null;
  return { target, consumed, emission, captureId: raw.captureId as string,
    context: JSON.stringify([source.pose.providerId, source.pose.frameId, source.pose.frameEpoch,
      raw.sourceClock, raw.clockEpoch, raw.frameEpoch, raw.worldEpoch, raw.profileId, raw.profileRestartKey,
      raw.artifactSha256, raw.reactorHandle, raw.observerInstanceEpoch, sourceContext]) };
}
