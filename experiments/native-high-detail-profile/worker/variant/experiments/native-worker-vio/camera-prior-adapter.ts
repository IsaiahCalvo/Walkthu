/** Original MIT. Exact shared declared-prior leaf, metadata only; not a native pose provider. */
import { deriveDeclaredCamera2CalibrationPrior } from '../../packages/shared/src/indoor/android-camera-calibration-prior';
import type { DeclaredCamera2Calibration } from '../../packages/shared/src/indoor/android-camera-calibration-prior';
import type { AndroidCaptureQualification } from '../../packages/shared/src/indoor/android-capture-qualification';
import { createNativeProfile } from './profile.mjs';
export function createFrameProfileDeriver(options: {
  cameraDeclaration: DeclaredCamera2Calibration;
  backendDeclaration: unknown;
  configText: string;
}) {
  return (frame: { metadataQualification: AndroidCaptureQualification | null }) => {
    const metadata=frame.metadataQualification;
    if (!metadata?.scope || !metadata.raw || metadata.status==='failed') throw new Error('current-native-camera-metadata-required');
    const cameraPrior=deriveDeclaredCamera2CalibrationPrior(metadata.raw,metadata.scope,options.cameraDeclaration);
    return createNativeProfile(cameraPrior,options.backendDeclaration,options.configText);
  };
}

/** Scope IDs are bound from the capture owner's admitted current metadata, not declared as physical calibration.
 * All numerical/physical assumptions still come from the explicitly enabled policy. */
export function createScopedFrameProfileDeriver(options: {
  cameraPolicy: Omit<DeclaredCamera2Calibration,'sessionEpoch'|'cameraBindingEpoch'|'opticalFrameId'|'opticalEpoch'>;
  backendPolicy: Record<string,unknown>;
  worldEpoch: string;
  configText: string;
}) {
  return (frame: {metadataQualification: AndroidCaptureQualification|null}) => {
    const metadata=frame.metadataQualification,scope=metadata?.scope;
    if (!metadata?.raw || !scope || metadata.status==='failed' || !scope.accelerometerRegistrationId || !scope.gyroscopeRegistrationId) throw new Error('current-native-scoped-sensors-and-camera-required');
    const sharedScope={sessionEpoch:scope.sessionEpoch,cameraBindingEpoch:scope.cameraBindingEpoch,opticalFrameId:scope.opticalFrameId,opticalEpoch:scope.opticalEpoch};
    const cameraPrior=deriveDeclaredCamera2CalibrationPrior(metadata.raw,scope,{...options.cameraPolicy,...sharedScope});
    const backend={...options.backendPolicy,...sharedScope,worldEpoch:options.worldEpoch,
      registration:{epoch:scope.sensorRegistrationEpoch,accelerometerId:scope.accelerometerRegistrationId,gyroscopeId:scope.gyroscopeRegistrationId}};
    return createNativeProfile(cameraPrior,backend,options.configText);
  };
}
