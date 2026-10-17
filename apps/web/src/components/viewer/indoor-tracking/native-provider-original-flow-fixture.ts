import type { NativeSourceEvent } from "./native-provider-protocol";
import { ORIGINAL_FLOW_BACKEND_SHA256, ORIGINAL_FLOW_FRONTEND_SHA256, GENERIC_ORIGINAL_FLOW_BACKEND_SHA256, GENERIC_ORIGINAL_FLOW_HOST_SHA256, GENERIC_ORIGINAL_FLOW_QUALIFICATION_SHA256, GENERIC_ORIGINAL_FLOW_PROCESSING_SHA256 } from "./native-provider-original-flow";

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

/** Authored wire witness for the separately selected software-only generic source.
 * Digest-shaped DTOs here are test inputs, not independent artifact/hardware proof. */
export function genericOriginalFlowViewerFixture(xM=1,ordinal=1){
  const original=originalFlowViewerFixture(xM,ordinal),raw=original.diagnostic.raw;
  const genericSoftwareContext={protocol:"walkthu-generic-native-software-context/v1",source:"actual-owned-worker-create-before-frame",softwareQualificationScope:"compiled-public-two-model-context-parity-and-lifecycle",moduleSha256:GENERIC_ORIGINAL_FLOW_BACKEND_SHA256,hostSha256:GENERIC_ORIGINAL_FLOW_HOST_SHA256,qualificationReceiptSha256:GENERIC_ORIGINAL_FLOW_QUALIFICATION_SHA256,
    creationContext:{schema:"basalt-owned-model-context-v1",trust_boundary:"owned-worker-verified-immutable-wasi-files",calibration_sha256:"a".repeat(64),config_sha256:"b".repeat(64),image_processing_identity:"android-capture-gray8-floor-nearest-originalflow-v1",processing_implementation_sha256:GENERIC_ORIGINAL_FLOW_PROCESSING_SHA256,profile_restart_key:"native-restart-sha256:"+"c".repeat(64),module_instance_token:"11111111-1111-4111-8111-111111111111",owner_binding:"22222222-2222-4222-8222-222222222222",loader_generation:"1",module_sha256:GENERIC_ORIGINAL_FLOW_BACKEND_SHA256,host_sha256:GENERIC_ORIGINAL_FLOW_HOST_SHA256,source_clock:raw.sourceClock,clock_epoch:raw.clockEpoch,frame_epoch:raw.frameEpoch,physical_accuracy:null,native_qualified:false}};
  const imuLossAdmission={protocol:"native-imu-retained-window-evidence/v1",authority:"RN-observed-unadmitted-history/current-profile-not-native-attestation",
    scope:{profileId:raw.profileId,sessionEpoch:raw.clockEpoch,worldEpoch:raw.worldEpoch,registration:{epoch:`${raw.clockEpoch}:sensor-registrations`,accelerometerId:`${raw.clockEpoch}:registered-accelerometer`,gyroscopeId:`${raw.clockEpoch}:registered-gyroscope`}},
    runtimeBinding:Object.fromEntries(["module_instance_token","owner_binding","loader_generation","calibration_sha256","config_sha256","profile_restart_key","processing_implementation_sha256"].map(key=>[key,genericSoftwareContext.creationContext[key as keyof typeof genericSoftwareContext.creationContext]])),
    rawCounterBaseline:{droppedSamples:"62",droppedBatchesForUnacknowledgedImu:"36"},startupWitness:{observedBatches:3,counters:{droppedSamples:"62",droppedBatchesForUnacknowledgedImu:"36"},lastOrdinal:1,lastReceiptNs:"1000000000023456790",lastSourceNs:{accelerometer:"1000000000023456789",gyroscope:"1000000000023456789"}},historicalLossUnknown:true,losslessNativeAcquisition:null};
  if(original.nativeEvent.kind!=="provider-pose")throw Error("authored generic fixture");
  return {nativeEvent:{...original.nativeEvent,pose:{...original.nativeEvent.pose,providerId:"generic-original-flow-observer-conditional",providerVersion:`OriginalFlow-generic-observed-reactor:${GENERIC_ORIGINAL_FLOW_BACKEND_SHA256}`}},
    diagnostic:{...original.diagnostic,raw:{...raw,artifactSha256:GENERIC_ORIGINAL_FLOW_BACKEND_SHA256},genericSoftwareContext,
      sourceInput:{...original.diagnostic.sourceInput,imuLossAdmission,genericSoftwareContext:JSON.parse(JSON.stringify(genericSoftwareContext)) as typeof genericSoftwareContext}}};
}
