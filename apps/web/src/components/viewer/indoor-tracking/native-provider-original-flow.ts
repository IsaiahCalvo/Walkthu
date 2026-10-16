import type { NativeSourceEvent } from "./native-provider-protocol";
import { nativeId, nativeRecord } from "./native-provider-protocol";

export const ORIGINAL_FLOW_BACKEND_SHA256 = "659bc07edfef93fc786cd1c6314c1374b0053ae24c8fc8f88aaf70b23b63e701";
export const ORIGINAL_FLOW_FRONTEND_SHA256 = "fd7751a110df17204dc2b1e346b93679c679a2f0770aa9417bf12df2d1f74bd9";
const ns = (value: unknown): value is string => typeof value === "string" && /^(0|[1-9][0-9]{0,18})$/.test(value) && BigInt(value) <= BigInt("9223372036854775807");
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
export type OriginalFlowViewerEvidence = { target: bigint; consumed: bigint; emission: bigint; captureId: string; context: string };

function sourceContext(value: unknown, raw: Record<string, unknown>): string | null {
  const input = nativeRecord(value), camera = nativeRecord(input?.rawCameraSourceClock), receipt = nativeRecord(input?.rawCameraReceiptClock), scope = nativeRecord(input?.metadataScope);
  if (input?.protocol !== "original-flow-native-source-evidence/v1" || input.nativeQualified !== false || input.sourceToHostMapping !== null ||
      input.consumptionMeaning !== "dependencies-of-actual-consumed-derived-grid-not-raw-ABI-pop" || input.captureId !== raw.captureId ||
      input.profileRestartKey !== raw.profileRestartKey || input.actualBackendConsumedNs !== raw.consumedImuNs || !scope ||
      input.rawCameraFrameId !== `${raw.clockEpoch}:image-coordinates` || !ns(input.rawCameraFrameEpoch)) return null;
  const session = raw.clockEpoch;
  if (camera?.id !== "android-camera-imageinfo" || camera.epoch !== session || camera.unit !== "ns" || camera.value !== raw.targetNs ||
      camera.semantics !== "api-image-timestamp" || camera.timestampSource !== "api-reported-realtime" ||
      receipt?.id !== "android-elapsed-realtime" || receipt.epoch !== session || receipt.unit !== "ns" || !ns(receipt.value) ||
      receipt.semantics !== "receipt-only" || BigInt(receipt.value) < BigInt(raw.targetNs as string) ||
      !(receipt.timestampSource === undefined || receipt.timestampSource === null) ||
      scope.sessionEpoch !== session || scope.cameraBindingEpoch !== `${session}:camera-binding` ||
      scope.opticalFrameId !== `${session}:logical-camera-output` || scope.opticalEpoch !== input.rawCameraFrameEpoch) return null;
  const grid = input.backendConsumedGridTimes, sources = input.contributingNativeSources;
  if (!Array.isArray(grid) || grid.length < 1 || grid.length > 64 || !grid.every(ns) ||
      !Array.isArray(sources) || sources.length < 2 || sources.length > 192) return null;
  const consumed = BigInt(raw.consumedImuNs as string), target = BigInt(raw.targetNs as string);
  let previousGrid = BigInt(0), previousOrdinal = 0;
  const gyroTimes = new Set<string>(), kinds = new Set<string>(), registrations = new Set<string>();
  for (const time of grid) {
    const stamp = BigInt(time);
    if (stamp <= previousGrid || stamp > consumed) return null;
    previousGrid = stamp;
  }
  for (const value of sources) {
    const row = nativeRecord(value);
    if (!row || (row.kind !== "accelerometer" && row.kind !== "gyroscope") || !ns(row.rawSensorTimestampNs) || !ns(row.rawReceiptElapsedRealtimeNs) ||
        BigInt(row.rawSensorTimestampNs) <= BigInt(0) || BigInt(row.rawReceiptElapsedRealtimeNs) < BigInt(row.rawSensorTimestampNs) ||
        BigInt(row.rawSensorTimestampNs) > target + BigInt(20_000_000) ||
        row.registrationId !== `${session}:registered-${row.kind}` || row.registrationEpoch !== `${session}:sensor-registrations` ||
        row.unit !== (row.kind === "accelerometer" ? "m/s2" : "rad/s") || row.coordinateFrame !== "android-sensor-device" ||
        row.registrationEvidence !== "api-reported-not-physical-attestation" ||
        typeof row.observationOrdinal !== "number" || !Number.isSafeInteger(row.observationOrdinal) || row.observationOrdinal <= previousOrdinal) return null;
    previousOrdinal = row.observationOrdinal;
    kinds.add(row.kind);
    if (row.kind === "gyroscope") gyroTimes.add(row.rawSensorTimestampNs);
    registrations.add(JSON.stringify([row.kind, row.registrationId, row.registrationEpoch, row.unit, row.coordinateFrame]));
  }
  if (kinds.size !== 2 || !grid.every(time => gyroTimes.has(time))) return null;
  return JSON.stringify([input.rawCameraFrameId, input.rawCameraFrameEpoch, camera.id, camera.epoch, receipt.id, receipt.epoch,
    scope.sessionEpoch, scope.cameraBindingEpoch, scope.opticalFrameId, scope.opticalEpoch, [...registrations].sort()]);
}

/** The owned native adapter already validates the current camera model and actual
 * reactor emission. This bounded wire check retains that declaration and raw
 * source provenance; it cannot attest hardware, matrices or acquisition age. */
export function originalFlowViewerEvidence(source: NativeSourceEvent, diagnostic: Record<string, unknown> | null, nativeSessionEpoch: string): OriginalFlowViewerEvidence | null {
  const raw = nativeRecord(diagnostic?.raw), projection = nativeRecord(diagnostic?.projectionEvidence);
  if (source.kind !== "provider-pose" || source.pose.providerId !== "original-flow-observer-conditional" || source.pose.frameId !== "OriginalFlow-configured-world-XY-Z" ||
      source.pose.qualification !== "conditional" || source.pose.horizontalHandedness !== "right-handed-up" || source.pose.physicalFloorId != null ||
      source.pose.qualificationEvidenceId !== "explicit-unmeasured-Basalt-model-and-current-graph-lineage" ||
      source.pose.providerVersion !== `OriginalFlow-observed-reactor:${ORIGINAL_FLOW_BACKEND_SHA256}` ||
      source.clock.id !== "original-flow-js-receipt" || !nativeId(source.clock.epoch) || source.clock.semantics !== "receipt-only" || source.clock.unit !== "ms" ||
      !finite(source.clock.value) || source.clock.value < 0 || source.clock.mappedSessionMs !== null || source.clock.mappingErrorMs !== null ||
      diagnostic?.state !== "conditional" || diagnostic.nativeQualified !== false || diagnostic.physicalAccuracy !== null ||
      diagnostic.frontendArtifactSha256 !== ORIGINAL_FLOW_FRONTEND_SHA256 || diagnostic.numericalParity !== "failed" || diagnostic.geometricVerification !== null ||
      raw?.source !== "walkthu-original-flow-viewer-source-v1" || raw.artifactSha256 !== ORIGINAL_FLOW_BACKEND_SHA256 || raw.lineagePolicy !== "rolling-four-mature-sets-v1" ||
      raw.sessionEpoch !== nativeSessionEpoch || raw.clockEpoch !== nativeSessionEpoch || source.pose.frameEpoch !== raw.frameEpoch ||
      raw.qualification !== "conditional" || raw.qualificationBasis !== "explicit-unmeasured-Basalt-model-and-current-graph-lineage" ||
      raw.coordinateBasis !== "Basalt-world-XY-and-positive-Z-from-configured-gravity-model" || raw.nativeQualified !== false ||
      raw.sourceClock !== "android-api-common-timebase-explicit-prior" || raw.frameEpoch !== raw.worldEpoch ||
      raw.profileId !== "developer-camera2-back-facing-sensor-orientation-prior/v1" ||
      projection?.basis !== "conditional-configured-basalt-gravity-model" || projection.physicalUp !== "unknown") return null;
  for (const field of ["physicalUp", "reportedErrorM", "walkingHeading", "physicalFloor", "geometricInlierVerification", "visualObservability", "sameWorldRecoveryQualified"])
    if (raw[field] !== null) return null;
  for (const field of ["clockEpoch", "frameEpoch", "worldEpoch", "profileId", "captureId"]) if (!nativeId(raw[field])) return null;
  if (typeof raw.profileRestartKey !== "string" || !raw.profileRestartKey.length || raw.profileRestartKey.length > 16384 ||
      typeof raw.reactorHandle !== "number" || !Number.isSafeInteger(raw.reactorHandle) || raw.reactorHandle < 1 || raw.reactorHandle > 2147483647 ||
      typeof raw.observerInstanceEpoch !== "string" || !/^[1-9][0-9]{0,19}$/.test(raw.observerInstanceEpoch) || BigInt(raw.observerInstanceEpoch) > BigInt("18446744073709551615") ||
      !["targetNs", "consumedImuNs", "emissionSteadyNs", "receiptSteadyNs"].every(field => ns(raw[field])) ||
      ![raw.xM, raw.yM, raw.upM].every(finite) || raw.xM !== source.pose.xM || raw.yM !== source.pose.yM || raw.upM !== source.pose.upM ||
      typeof raw.continuousLandmarks !== "number" || !Number.isSafeInteger(raw.continuousLandmarks) || raw.continuousLandmarks < 8 || raw.continuousLandmarks > 4096 || raw.consecutiveSupportedEmissions !== 3 ||
      !Array.isArray(raw.quaternionWxyz) || raw.quaternionWxyz.length !== 4 || !raw.quaternionWxyz.every(finite) || Math.abs(Math.hypot(...raw.quaternionWxyz)-1) > .001) return null;
  const target = BigInt(raw.targetNs as string), consumed = BigInt(raw.consumedImuNs as string), emission = BigInt(raw.emissionSteadyNs as string);
  if (target <= BigInt(0) || consumed < target || consumed-target > BigInt(10_000_000) || BigInt(raw.receiptSteadyNs as string) < emission) return null;
  const inputContext = sourceContext(diagnostic.sourceInput, raw);
  if (inputContext === null) return null;
  return { target, consumed, emission, captureId: raw.captureId as string,
    context: JSON.stringify([source.pose.providerId, source.pose.frameId, source.pose.frameEpoch, source.clock.epoch,
      raw.sourceClock, raw.clockEpoch, raw.frameEpoch, raw.worldEpoch, raw.profileId, raw.profileRestartKey,
      raw.artifactSha256, raw.reactorHandle, raw.observerInstanceEpoch, inputContext]) };
}
