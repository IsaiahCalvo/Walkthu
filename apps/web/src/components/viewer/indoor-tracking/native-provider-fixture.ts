import type { NativeSourceEvent } from "./native-provider-protocol";

/** Authored transport fixture only; not a native broker, hardware or clock qualification. */
export function nativeProviderFixture(xM = 1, ordinal = 1) {
  const nativeEvent: NativeSourceEvent = { eventId: `native:${ordinal}`, receivedSessionMs: 7,
    clock: { id: "arcore-js-receipt", epoch: "native-consumer", value: 7, unit: "ms", semantics: "receipt-only", mappedSessionMs: null, mappingErrorMs: null },
    kind: "provider-pose", pose: { providerId: "android-arcore-conditional", frameId: "native:reference:basis", frameEpoch: "native-consumer",
      horizontalHandedness: "right-handed-up", xM, yM: 0, upM: 0, reportedErrorM: null, tracking: "tracking", qualification: "conditional",
      qualificationEvidenceId: "opt-in-current-sdk-upward-plane-assumption-not-physical-gravity", nativeBuildId: null,
      providerVersion: "authored-native-fixture", correlationGroups: ["ARCore-internal-camera-IMU-fusion"] } };
  const diagnostic = { state: "conditional", raw: { source: "walkthu-arcore-pose-v1", sessionEpoch: "native-session",
    sourceTimestampNs: String(1_000_000_000+ordinal), validTrackedUpdateOrdinal: String(ordinal),
    estimatorAdmission: false, hardwareQualified: false, clockMapping: null },
    projectionEvidence: { basis: "conditional-sdk-upward-plane-assumption", maximumHoldMs: 500 } };
  return { nativeEvent, diagnostic };
}
