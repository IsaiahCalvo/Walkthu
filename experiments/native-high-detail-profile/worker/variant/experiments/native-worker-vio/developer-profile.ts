/** Original MIT. One explicit engineering prior, not a measured camera/IMU calibration. */
import { createScopedFrameProfileDeriver } from './camera-prior-adapter';
import type { NativeCaptureFrame } from '../../apps/mobile/src/features/capture/indoor-capture-controller';
const MODEL='developer-camera2-back-facing-sensor-orientation-prior/v1';
/** The app's developer experimental opt-in supplies `enabled`; the owner is not asked to invent numbers. */
export function createDeveloperFrameProfile(options:{enabled:boolean;frame:NativeCaptureFrame;worldEpoch:string;configText:string}) {
 if(!options.enabled)throw new Error('developer-experimental-model-not-enabled');
 const metadata=options.frame.metadataQualification,raw=metadata?.raw;
 if(!metadata?.scope || !raw || metadata.status==='failed')throw new Error('current-native-camera-metadata-unavailable');
 const characteristics=raw.rawCameraCharacteristics as Record<string,unknown>|null;
 const facing=characteristics?.lensFacingRaw,rotation=characteristics?.sensorOrientationDegreesRaw;
 if(facing!==1 || typeof rotation!=='number' || ![0,90,180,270].includes(rotation))throw new Error('unsupported-developer-camera-orientation-model');
 if(options.frame.sourceClock.timestampSource!=='api-reported-realtime')throw new Error('unsupported-developer-camera-IMU-clock-prior');
 // Declared unmeasured model: raw back-camera optical axes -> natural device axes = Rx(pi)*Rz(sensorOrientation).
 // Android metadata supplies orientation/facing; it does not attest rigidity, primary-sensor origin or projection error.
 const a=rotation*Math.PI/360,q=[Math.cos(a),-Math.sin(a),0,0];
 const deriver=createScopedFrameProfileDeriver({worldEpoch:options.worldEpoch,configText:options.configText,
  cameraPolicy:{kind:'experimental-camera2-logical-calibration-prior/v1',declarationId:MODEL,model:'pinhole-approximation',cropCoordinates:'selected-array-local',
   assumeLogicalIntrinsicsApplyToCurrentOpticalOutput:true,assumeReportedCropAndCenteredStreamScaling:true,assumeNoUnreportedMirrorOrWarp:true,acceptUnmeasuredProcessingResiduals:true,allowNonintegerNearestGridApproximation:false},
  backendPolicy:{providerPolicy:{allowUnmeasuredExperimentalModel:true,allowConfiguredGravityZUpAssumption:true},kind:'native-worker-vio-experimental-profile/v1',declarationId:MODEL,automaticFallback:false,acceptUnmeasuredPhysicalErrors:true,
   clock:{kind:'declared-api-realtime-common-timebase/v1',cameraSourceId:'android-camera-imageinfo',cameraSemantics:'api-image-timestamp',imuSourceId:'android-elapsed-realtime',timeOffsetNs:'0',acceptUnmeasuredSynchronizationError:true},
   extrinsics:{kind:'experimental-declared-camera-to-device-body/v1',bodyAxes:'android-sensor-device',bodyOrigin:'selected-accelerometer-center-declared',acceptSelectedGyroRigidToBody:true,rotationCameraToBodyXyzw:q,cameraPositionInBodyM:[0,0,0],acceptUnmeasuredRigidityAndLeverArm:true,
    provenance:'unmeasured-back-facing-sensor-orientation-zero-lever-arm-model',rawLensFacing:facing,rawSensorOrientationDegrees:rotation,rawReportedPoseNotUsed:(raw.captureResult as Record<string,unknown>|null)?.poseRotationXyzw??null},
   imu:{kind:'declared-native-values-backend-affine-once/v1',bodyAxes:'android-sensor-device',updateRateHz:200,accelAffineParameters:Array(9).fill(0),gyroAffineParameters:Array(12).fill(0),
    accelNoiseStd:[.5,.5,.5],gyroNoiseStd:[.1,.1,.1],accelBiasStd:[.1,.1,.1],gyroBiasStd:[.01,.01,.01],acceptUnmeasuredNoiseAndBias:true,provenance:'fixed-engineering-assumptions-not-measured-device-noise-or-cadence'},
   interpolation:{kind:'linear-accel-brackets-at-raw-gyro-time/v1',bootstrapUnbracketed:'explicit-unknown-no-extrapolation',maxSourceGapNs:'20000000',maxFirstLaterLagNs:'10000000'}}});
 return deriver(options.frame);
}
