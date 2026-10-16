// SPDX-License-Identifier: MIT
export const PROFILES=Object.freeze({
 reference320:Object.freeze({width:320,height:240,kind:'uint16-INTER_AREA-floor-div256',nativeOutputProfile:null}),
 tracking240:Object.freeze({width:240,height:240,kind:'native-floor-nearest-center-full512square-div256',nativeOutputProfile:'tracking-320x240'}),
 diagnostic120:Object.freeze({width:120,height:120,kind:'native-floor-nearest-center-full512square-div256',nativeOutputProfile:'diagnostic-160x120'})
});
export const COUNTS=Object.freeze({nominal:201,prefix:101,empty:1,frozen:2});
export function calibration(original,profile){
 const p=PROFILES[profile];if(!p)throw Error('fixed-profile');const result=structuredClone(original),v=result.value0;
 if(v.resolution[0][0]!==512||v.resolution[0][1]!==512||v.intrinsics[0].camera_type!=='ds')throw Error('provided-DS-geometry');const k=v.intrinsics[0].intrinsics;
 if(Object.keys(k).sort().join()!=='alpha,cx,cy,fx,fy,xi'||!Object.values(k).every(Number.isFinite))throw Error('provided-DS-intrinsics');
 k.fx*=p.width/512;k.fy*=p.height/512;k.cx=(k.cx+.5)*p.width/512-.5;k.cy=(k.cy+.5)*p.height/512-.5;
 v.intrinsics=v.intrinsics.slice(0,1);v.T_imu_cam=v.T_imu_cam.slice(0,1);v.resolution=[[p.width,p.height]];
 if(v.calib_accel_bias.length!==9||v.calib_gyro_bias.length!==12)throw Error('provided-affine-shape');v.calib_accel_bias.fill(0);v.calib_gyro_bias.fill(0);return result;
}
