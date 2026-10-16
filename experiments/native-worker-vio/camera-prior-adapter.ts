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
