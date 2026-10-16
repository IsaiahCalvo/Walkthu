// Original MIT. Explicit experimental model serialization; no TUMVI/device fallback.
import { own, text, finite, integer, tuple, ns, copyData, freeze, object } from './data.mjs';
export function createNativeProfile(cameraPrior, declaration, configText) {
 const prior=copyData(cameraPrior),d=copyData(declaration), get=k=>own(d,k);
 if(own(prior,'status')!=='experimental-prior'||own(prior,'estimatorAdmission')!==false||own(prior,'sourceQualifiedHardware')!==false||own(prior,'nativeHardwareQualification')!==null)throw Error('explicit-camera-prior-required');
 if(get('kind')!=='native-worker-vio-experimental-profile/v1'||get('acceptUnmeasuredPhysicalErrors')!==true||get('automaticFallback')!==false)throw Error('explicit-native-profile-required');
 const scope=own(prior,'scope'),cal=own(prior,'calibration'),camera=own(cal,'camera');
 for(const k of ['sessionEpoch','cameraBindingEpoch','opticalFrameId','opticalEpoch'])if(text(get(k))!==text(own(scope,k)))throw Error('profile-current-optical-scope');
 const worldEpoch=text(get('worldEpoch')),declarationId=text(get('declarationId')),sessionEpoch=text(get('sessionEpoch'));
 const resolution=tuple(own(cal,'resolution'),2);integer(resolution[0],64,512);integer(resolution[1],64,480);
 if(own(cal,'pixelConvention')!=='integer-output-pixel-centers'||own(cal,'requiresRestartOnCalibrationChange')!==true)throw Error('camera-pixel-convention');
 const restartKey=own(cal,'restartKey');if(typeof restartKey!=='string'||restartKey.length<1||restartKey.length>16384)throw Error('camera-restart-key-cap');
 const type=own(camera,'camera_type');if(!['pinhole','pinhole-radtan8'].includes(type))throw Error('unsupported-camera-prior');
 const intrinsics=own(camera,'intrinsics'),keys=type==='pinhole'?['fx','fy','cx','cy']:['fx','fy','cx','cy','k1','k2','p1','p2','k3','k4','k5','k6','rpmax'];
 if(Object.keys(intrinsics).length!==keys.length)throw Error('camera-parameter-shape');
 for(const k of keys)finite(own(intrinsics,k));if(intrinsics.fx<=0||intrinsics.fy<=0)throw Error('positive-focal-required');
 const clock=own(d,'clock');
 if(own(clock,'kind')!=='declared-api-realtime-common-timebase/v1'||own(clock,'cameraSourceId')!=='android-camera-imageinfo'||own(clock,'cameraSemantics')!=='api-image-timestamp'||own(clock,'imuSourceId')!=='android-elapsed-realtime'||own(clock,'timeOffsetNs')!=='0'||own(clock,'acceptUnmeasuredSynchronizationError')!==true)throw Error('unsupported-clock-assumption');
 const extrinsics=own(d,'extrinsics');if(own(extrinsics,'kind')!=='experimental-declared-camera-to-device-body/v1'||own(extrinsics,'bodyAxes')!=='android-sensor-device'||own(extrinsics,'bodyOrigin')!=='selected-accelerometer-center-declared'||own(extrinsics,'acceptSelectedGyroRigidToBody')!==true||own(extrinsics,'acceptUnmeasuredRigidityAndLeverArm')!==true)throw Error('explicit-extrinsic-prior-required');
 const q=tuple(own(extrinsics,'rotationCameraToBodyXyzw'),4),t=tuple(own(extrinsics,'cameraPositionInBodyM'),3);
 if(Math.abs(Math.hypot(...q)-1)>1e-10)throw Error('declared-unit-quaternion-required');
 const imu=own(d,'imu');if(own(imu,'kind')!=='declared-native-values-backend-affine-once/v1'||own(imu,'bodyAxes')!=='android-sensor-device'||own(imu,'acceptUnmeasuredNoiseAndBias')!==true)throw Error('explicit-imu-model-required');
 const rate=finite(own(imu,'updateRateHz'),10000);if(rate<=0)throw Error('positive-imu-rate');
 const accelAffine=tuple(own(imu,'accelAffineParameters'),9),gyroAffine=tuple(own(imu,'gyroAffineParameters'),12);
 const positive=k=>{const a=tuple(own(imu,k),3);if(a.some(v=>v<=0))throw Error('positive-noise-required');return a;};
 const policy=own(d,'interpolation');
 if(own(policy,'kind')!=='linear-accel-brackets-at-raw-gyro-time/v1'||own(policy,'bootstrapUnbracketed')!=='explicit-unknown-no-extrapolation')throw Error('explicit-interpolation-policy');
 const gap=ns(own(policy,'maxSourceGapNs')),lag=ns(own(policy,'maxFirstLaterLagNs'));if(gap<1n||gap>20000000n||lag<1n||lag>10000000n)throw Error('interpolation-gap-cap');
 const registration=own(d,'registration');for(const k of ['epoch','accelerometerId','gyroscopeId'])text(own(registration,k));if(registration.accelerometerId===registration.gyroscopeId)throw Error('distinct-sensor-registrations');
 if(typeof configText!=='string'||new TextEncoder().encode(configText).length>65536)throw Error('explicit-config-cap');copyData(object(JSON.parse(configText)),65536);
 const calibration={value0:{T_imu_cam:[{px:t[0],py:t[1],pz:t[2],qx:q[0],qy:q[1],qz:q[2],qw:q[3]}],intrinsics:[camera],resolution:[resolution],calib_accel_bias:accelAffine,calib_gyro_bias:gyroAffine,imu_update_rate:rate,accel_noise_std:positive('accelNoiseStd'),gyro_noise_std:positive('gyroNoiseStd'),accel_bias_std:positive('accelBiasStd'),gyro_bias_std:positive('gyroBiasStd'),cam_time_offset_ns:0,vignette:[]}};
 return freeze({protocol:'native-worker-vio-profile/v1',declarationId,sessionEpoch,worldEpoch,resolution,scope:{source_clock:'android-api-common-timebase-explicit-prior',clock_epoch:sessionEpoch,frame_epoch:worldEpoch},cameraScope:{sessionEpoch,cameraBindingEpoch:d.cameraBindingEpoch,opticalFrameId:d.opticalFrameId,opticalEpoch:d.opticalEpoch},cameraRestartKey:restartKey,cameraPrior:prior,registration,interpolation:policy,files:{'calibration.json':JSON.stringify(calibration),'config.json':configText},declaration:d,qualification:'unqualified-source',nativeQualified:false,metricPose:null,graphHealth:null,continuityQualified:null});
}
