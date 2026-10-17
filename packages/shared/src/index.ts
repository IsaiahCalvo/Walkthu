export * from "./audio";
export * from "./notes";
export * from "./naming";
export * from "./storage";
export * from "./sync";
export * from "./types";
export * from "./coords";
export * from "./outbox";
export * from "./transcription";
export * from "./transcript-cues";
export * from "./meeting-intelligence";
export * from "./recording-lifecycle";
export * from "./anchors";
export * from "./anchor-adapters";
export * from "./ai-jobs";
export * from "./indoor/types";
export * from "./indoor/registration";
export * from "./indoor/engine";

export * from "./indoor/activity";
export * from "./indoor/activity-time-bin";
export * from "./indoor/phone-lab";
export * from "./indoor/phone-lab-camera";
export * from "./indoor/journal";
export * from "./indoor/clock-bracket";

export {
  qualifyAndroidVideoCalibration,
  projectCameraRay as projectAndroidCameraRay,
  zeroDistortionCameraRay as zeroDistortionAndroidCameraRay,
} from "./indoor/android-video-calibration";
export type {
  CalibrationDecision as AndroidVideoCalibrationDecision,
  Matrix3 as AndroidVideoCalibrationMatrix3,
} from "./indoor/android-video-calibration";

export { deriveCameraImuBinding } from "./indoor/android-camera-imu-binding";
export type {
  AndroidCameraImuScope, AndroidCameraImuSnapshot, AndroidCameraImuBindingDecision,
  AndroidCameraImuTransform, AndroidBindingSensor, AndroidSensorPlacementBatch,
} from "./indoor/android-camera-imu-binding";

export { qualifyAndroidCaptureFrame } from "./indoor/android-capture-qualification";
export { ownFactoryCameraBinding } from "./indoor/android-factory-camera-rotation";
export type { FactoryCameraBinding } from "./indoor/android-factory-camera-rotation";
export type {
  AndroidCaptureOwner, AndroidCaptureQualification,
} from "./indoor/android-capture-qualification";

export { deriveDeclaredCamera2CalibrationPrior } from "./indoor/android-camera-calibration-prior";
export type {
  DeclaredCamera2Calibration, DeclaredBasaltCamera, DeclaredCamera2CalibrationPrior,
} from "./indoor/android-camera-calibration-prior";

export { IndoorTranslationDirection } from "./indoor/translation-direction";
export type { TranslationDirection, TranslationDirectionOptions } from "./indoor/translation-direction";

export { createBasaltProviderState, BASALT_OBSERVED_MODULE_SHA256, BASALT_PROVIDER_POLICY } from "./indoor/basalt-provider-state";
export type { BasaltProviderOwner, BasaltExperimentalDeclaration, BasaltConditionalCandidate, BasaltProviderResult } from "./indoor/basalt-provider-state";

export { createBasaltGeometricQuality, BASALT_GEOMETRIC_QUALITY_POLICIES } from "./indoor/basalt-geometric-quality";
export type {
  BasaltGeometricQualityPolicy, BasaltGeometricQualityContext, BasaltGeometricCurrentInput,
  BasaltGeometricProviderOwner, BasaltGeometricQualityInput, BasaltGeometricQualityResult,
} from "./indoor/basalt-geometric-quality";
