// SPDX-License-Identifier: MIT
import { createDeveloperFrameProfile } from "../../../../../experiments/native-worker-vio/developer-profile";
import { createOriginalFlowNativeController } from "../../../../../experiments/original-flow-native-runtime/controller.mjs";
import type { OriginalFlowFactory, OriginalFlowNativeState, OriginalFlowSourceEvidence } from "../../../../../experiments/original-flow-native-runtime/controller.mjs";
import type { BasaltConditionalCandidate } from "../../../../../experiments/basalt-frontend-pipeline/rolling/provider";

/** Explicitly selected source only. No camera permission, Worker, engine, plan or
 * default provider is mounted here. A fresh factory/world is required after loss. */
export function createOriginalFlowNativeSource(options: {
  enabled: boolean;
  worldEpoch: string;
  configText: string;
  factory: OriginalFlowFactory;
  nowMs?(): number;
  maxFeatureCount?: 80 | 512;
  onState?(state: OriginalFlowNativeState): void;
  onCandidate?(candidate: BasaltConditionalCandidate | null, source: OriginalFlowSourceEvidence | null): void;
}) {
  if (!options.enabled) return null;
  if (!/^[\x21-\x7e]{1,128}$/.test(options.worldEpoch)) throw Error("explicit-native-flow-world-required");
  const worldEpoch = options.worldEpoch, configText = options.configText;
  const deriveProfile = (frame: Parameters<typeof createDeveloperFrameProfile>[0]["frame"]) => {
    // The actual capture controller owns these namespaces. Unknown metadata may
    // contain an observed foreign scope; re-deriving from that raw scope alone
    // cannot supply independent ownership.
    const scope = frame.metadataQualification?.scope, session = frame.sessionEpoch;
    if (!scope || scope.sessionEpoch !== session || scope.cameraBindingEpoch !== `${session}:camera-binding` ||
        scope.opticalFrameId !== `${session}:logical-camera-output` || scope.opticalEpoch !== frame.frameEpoch ||
        scope.frameId !== frame.frameId || scope.frameEpoch !== frame.frameEpoch ||
        scope.sensorRegistrationEpoch !== `${session}:sensor-registrations` ||
        scope.accelerometerRegistrationId !== `${session}:registered-accelerometer` ||
        scope.gyroscopeRegistrationId !== `${session}:registered-gyroscope` ||
        ["id", "epoch", "value", "unit", "semantics"].some(key =>
          scope.sourceClock[key as keyof typeof scope.sourceClock] !== frame.sourceClock[key as keyof typeof frame.sourceClock])) {
      throw Error("current-owned-native-source-required");
    }
    return createDeveloperFrameProfile({ enabled: true, frame, worldEpoch, configText });
  };
  return createOriginalFlowNativeController({ factory: options.factory, nowMs: options.nowMs, maxFeatureCount: options.maxFeatureCount,
    deriveProfile,
    onState: options.onState, onCandidate: options.onCandidate });
}
