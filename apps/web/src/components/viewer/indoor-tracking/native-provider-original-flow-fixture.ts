import type { NativeSourceEvent } from "./native-provider-protocol";
import { ORIGINAL_FLOW_BACKEND_SHA256, ORIGINAL_FLOW_FRONTEND_SHA256 } from "./native-provider-original-flow";

/** Authored current-adapter output, never a native or optimizer qualification. */
export function originalFlowViewerFixture(xM = 1, ordinal = 1) {
  const target = BigInt("1000000000123456789") + BigInt(ordinal) * BigInt(100_000_000);
  const nativeEvent: NativeSourceEvent = { eventId: `original-flow-receipt:${ordinal}`, receivedSessionMs: ordinal*100,
    clock: { id: "original-flow-js-receipt", epoch: "original-flow-js-run", value: ordinal*100, unit: "ms", semantics: "receipt-only", mappedSessionMs: null, mappingErrorMs: null },
    kind: "provider-pose", pose: { providerId: "original-flow-observer-conditional", frameId: "OriginalFlow-configured-world-XY-Z", frameEpoch: "backend-world-one",
      horizontalHandedness: "right-handed-up", xM, yM: 0, upM: 0, reportedErrorM: null, tracking: "tracking", qualification: "conditional",
      qualificationEvidenceId: "explicit-unmeasured-Basalt-model-and-current-graph-lineage", nativeBuildId: null,
      providerVersion: `OriginalFlow-observed-reactor:${ORIGINAL_FLOW_BACKEND_SHA256}`, correlationGroups: ["Basalt-internal-camera-IMU-fusion"] } };
  const raw = { source: "walkthu-original-flow-viewer-source-v1", sessionEpoch: "native-session", lineagePolicy: "rolling-four-mature-sets-v1",
    xM, yM: 0, upM: 0, quaternionWxyz: [1,0,0,0], qualification: "conditional",
    qualificationBasis: "explicit-unmeasured-Basalt-model-and-current-graph-lineage",
    coordinateBasis: "Basalt-world-XY-and-positive-Z-from-configured-gravity-model", physicalUp: null,
    reportedErrorM: null, walkingHeading: null, physicalFloor: null, nativeQualified: false,
    geometricInlierVerification: null, visualObservability: null, sameWorldRecoveryQualified: null,
    sourceClock: "android-api-common-timebase-explicit-prior", clockEpoch: "native-session", frameEpoch: "backend-world-one", worldEpoch: "backend-world-one",
    profileId: "developer-camera2-back-facing-sensor-orientation-prior/v1", profileRestartKey: "opaque-current-native-camera-model-config",
    artifactSha256: ORIGINAL_FLOW_BACKEND_SHA256, reactorHandle: 1, observerInstanceEpoch: "18446744073709551615",
    targetNs: target.toString(), consumedImuNs: (target+BigInt(1_000_000)).toString(),
    emissionSteadyNs: (target+BigInt(2_000_000)).toString(), receiptSteadyNs: (target+BigInt(2_000_001)).toString(),
    captureId: `native-session:frame-transport:${ordinal}`, continuousLandmarks: 8, consecutiveSupportedEmissions: 3 };
  return { nativeEvent, diagnostic: { state: "conditional", reason: "actual-current-graph-lineage", nativeQualified: false, physicalAccuracy: null,
    frontendArtifactSha256: ORIGINAL_FLOW_FRONTEND_SHA256, numericalParity: "failed", geometricVerification: null,
    raw, sourceInput: { protocol: "original-flow-native-source-evidence/v1", captureId: raw.captureId, profileRestartKey: raw.profileRestartKey,
      actualBackendConsumedNs: raw.consumedImuNs, rawCameraFrameId: "native-session:image-coordinates", rawCameraFrameEpoch: "1",
      rawCameraSourceClock: { id: "android-camera-imageinfo", epoch: "native-session", value: raw.targetNs, unit: "ns", semantics: "api-image-timestamp", timestampSource: "api-reported-realtime" },
      rawCameraReceiptClock: { id: "android-elapsed-realtime", epoch: "native-session", value: raw.receiptSteadyNs, unit: "ns", semantics: "receipt-only", timestampSource: null },
      metadataScope: { sessionEpoch: "native-session", cameraBindingEpoch: "native-session:camera-binding", opticalFrameId: "native-session:logical-camera-output", opticalEpoch: "1" },
      backendConsumedGridTimes: [raw.consumedImuNs], contributingNativeSources: [
        { kind: "accelerometer", rawSensorTimestampNs: raw.consumedImuNs, rawReceiptElapsedRealtimeNs: raw.receiptSteadyNs, registrationId: "native-session:registered-accelerometer", registrationEpoch: "native-session:sensor-registrations", observationOrdinal: ordinal*2,
          unit: "m/s2", coordinateFrame: "android-sensor-device", registrationEvidence: "api-reported-not-physical-attestation" },
        { kind: "gyroscope", rawSensorTimestampNs: raw.consumedImuNs, rawReceiptElapsedRealtimeNs: raw.receiptSteadyNs, registrationId: "native-session:registered-gyroscope", registrationEpoch: "native-session:sensor-registrations", observationOrdinal: ordinal*2+1,
          unit: "rad/s", coordinateFrame: "android-sensor-device", registrationEvidence: "api-reported-not-physical-attestation" } ],
      consumptionMeaning: "dependencies-of-actual-consumed-derived-grid-not-raw-ABI-pop", sourceToHostMapping: null, nativeQualified: false },
    projectionEvidence: { basis: "conditional-configured-basalt-gravity-model", physicalUp: "unknown" } } };
}
