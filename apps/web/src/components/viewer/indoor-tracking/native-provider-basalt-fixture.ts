import type { NativeSourceEvent } from "./native-provider-protocol";

/** Authored owned-output contract, not an executed native/optimizer qualification. */
export function basaltViewerFixture(xM = 1, ordinal = 1) {
  const nativeEvent: NativeSourceEvent = { eventId: `basalt-receipt:${ordinal}`, receivedSessionMs: ordinal*100,
    clock: { id: "basalt-js-receipt", epoch: "native-receipt-run", value: ordinal*100, unit: "ms", semantics: "receipt-only", mappedSessionMs: null, mappingErrorMs: null },
    kind: "provider-pose", pose: { providerId: "basalt-observer-conditional", frameId: "Basalt-configured-world-XY-Z", frameEpoch: "backend-frame-one",
      horizontalHandedness: "right-handed-up", xM, yM: 0, upM: 0, reportedErrorM: null, tracking: "tracking", qualification: "conditional",
      qualificationEvidenceId: "explicit-unmeasured-Basalt-model-and-current-graph-lineage", nativeBuildId: null,
      providerVersion: "authored-basalt-output-fixture", correlationGroups: ["Basalt-internal-camera-IMU-fusion"] } };
  const raw = { source: "walkthu-basalt-viewer-source-v1", sessionEpoch: "native-session",
    xM, yM: 0, upM: 0, quaternionWxyz: [1,0,0,0], qualification: "conditional",
    qualificationBasis: "explicit-unmeasured-Basalt-model-and-current-graph-lineage",
    coordinateBasis: "Basalt-world-XY-and-positive-Z-from-configured-gravity-model", physicalUp: null,
    reportedErrorM: null, walkingHeading: null, physicalFloor: null, nativeQualified: false,
    geometricInlierVerification: null, visualObservability: null, sameWorldRecoveryQualified: null,
    sourceClock: "actual-source-clock-id", clockEpoch: "native-session", frameEpoch: "backend-frame-one", worldEpoch: "backend-world-one",
    profileId: "explicit-unmeasured-profile", profileRestartKey: "opaque-current-model-config", artifactSha256: "a".repeat(64),
    reactorHandle: 1, observerInstanceEpoch: "18446744073709551615",
    targetNs: String(8_000_000_000+ordinal*100_000_000), consumedImuNs: String(8_000_000_001+ordinal*100_000_000),
    emissionSteadyNs: String(9_000_000_000+ordinal*100_000_000), receiptSteadyNs: String(9_000_000_001+ordinal*100_000_000),
    captureId: `actual-capture:${ordinal}`, continuousLandmarks: 8, consecutiveSupportedEmissions: 3 };
  return { nativeEvent, diagnostic: { state: "conditional", nativeQualified: false, physicalAccuracy: null,
    raw, sourceInput: { protocol: "native-worker-source-evidence/v1", captureId: raw.captureId, profileRestartKey: raw.profileRestartKey,
      actualBackendConsumedNs: raw.consumedImuNs, rawCameraFrameId: "actual-native-camera-frame", rawCameraFrameEpoch: "actual-native-camera-epoch",
      rawCameraSourceClock: { id: "native-camera-source", epoch: "native-camera-clock-epoch", value: raw.targetNs, unit: "ns", semantics: "acquisition", timestampSource: "api-reported" },
      rawCameraReceiptClock: { id: "native-camera-receipt", epoch: "native-camera-clock-epoch", value: raw.targetNs, unit: "ns", semantics: "receipt-only", timestampSource: null },
      metadataScope: { sessionEpoch: "native-session", cameraBindingEpoch: "actual-camera-binding", opticalFrameId: "api-optical-frame", opticalEpoch: "api-optical-epoch" },
      backendConsumedGridTimes: [raw.consumedImuNs], contributingNativeSources: [
        { kind: "accelerometer", rawSensorTimestampNs: raw.targetNs, rawReceiptElapsedRealtimeNs: raw.targetNs, registrationId: "actual-acceleration-registration", registrationEpoch: "actual-sensor-epoch", observationOrdinal: ordinal,
          unit: "m/s^2", coordinateFrame: "android-sensor-device", registrationEvidence: "api-reported-not-physical-attestation" },
        { kind: "gyroscope", rawSensorTimestampNs: raw.targetNs, rawReceiptElapsedRealtimeNs: raw.targetNs, registrationId: "actual-angular-registration", registrationEpoch: "actual-sensor-epoch", observationOrdinal: ordinal,
          unit: "rad/s", coordinateFrame: "android-sensor-device", registrationEvidence: "api-reported-not-physical-attestation" } ],
      consumptionMeaning: "dependencies-of-actual-consumed-derived-grid-not-raw-ABI-pop", sourceToHostMapping: null, nativeQualified: false }, projectionEvidence: { basis: "conditional-configured-basalt-gravity-model", physicalUp: "unknown" } } };
}
