// Original MIT. Explicit provided-calibration profile only; no native calibration fallback.
import {isRotation} from './rotation-seed.mjs';
export function declaredProfile(calibration, calibrationId, frame) {
 const v=calibration?.value0,camera=v?.intrinsics?.[0],q=v?.T_imu_cam?.[0];
 if(camera?.camera_type!=='ds'||v.resolution?.length!==1||v.resolution[0][0]!==frame.width||v.resolution[0][1]!==frame.height||typeof calibrationId!=='string'||! /^[0-9a-f]{64}$/.test(calibrationId)||!q)throw Error('matched-provided-DS-profile-required');
 const {qx:x,qy:y,qz:z,qw:w}=q;
 if(![x,y,z,w].every(Number.isFinite)||Math.abs(x*x+y*y+z*z+w*w-1)>1e-8)throw Error('provided-unit-extrinsic-quaternion-required');
 const r=[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w),2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w),2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)];
 if(!isRotation(r))throw Error('provided-camera-to-IMU-rotation-required');
 return {scope:{calibrationId,cameraFrame:frame.frameId,clockEpoch:'room1-author-export-1',clockId:'TUMVI-author-common-nanoseconds',imuFrame:'TUMVI-author-corrected-IMU-coordinate-frame',imageTransformId:frame.imageTransformId},camera:structuredClone(camera.intrinsics),imageWidth:frame.width,imageHeight:frame.height,rotationImuFromCamera:r,biasPrior:{kind:'declared-zero-residual-bias',vector:[0,0,0]},qualification:'provided-public-profile-unmeasured-rotation-initialization-only'};
}
