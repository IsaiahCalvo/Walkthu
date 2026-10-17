// SPDX-License-Identifier: MIT
// Camera-axis diagnostic only. No physical up, pedestrian heading or pose authority.
export type Vec3=readonly[number,number,number];
export type Quat=readonly[number,number,number,number];
export type XY=readonly[number,number];
export type Scope=Readonly<{owner:string;sourceClock:string;clockEpoch:string;frameEpoch:string}>;
export type Row=Scope&Readonly<{index:number;sourceNs:string;eligible:boolean;position:Vec3|null;quaternionWxyz:Quat|null}>;
export type MapRow=Readonly<{index:number;xy:XY|null}>;
export type Fix=Readonly<{index:number;referenceX:number;referenceY:number}>;
export const POLICY=Object.freeze({version:'camera-axis-is-not-travel-heading/v1',queries:601,first:33,second:173,sourceChordM:.5,
 horizontalProjectionMinimum:.1,quaternionNormTolerance:.001,distanceAgreementRelative:1e-9,
 maximumSourceGapNs:'1000000000',scale:'same-causal-two-position-similarity',step:'actual-shipped-VIO-map-XY-distance',
 integration:'current-camera-optical-axis-heading-plus-frozen-second-fix-offset',sourcePose:'T_world_imu',cameraExtrinsic:'T_imu_cam-camera-to-IMU',
 opticalAxis:'+Z-camera',plane:'declared-Basalt-world-XY-configured-gravity-model',physicalUp:null,physicalPhoneHeading:null,pedestrianHeading:null,
 referenceOrientationUsed:false,futureFit:false,reseed:false,unknownProjection:'sticky-no-path-rejoin',forcedAnchorsScored:false});
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const vector=(v:unknown,n:number):v is readonly number[]=>Array.isArray(v)&&v.length===n&&v.every(finite);
function unit(q:Quat):Quat|null{
 if(!vector(q,4))return null;const n=Math.hypot(...q);if(!finite(n)||Math.abs(n-1)>POLICY.quaternionNormTolerance)return null;
 return q.map(v=>v/n)as unknown as Quat;
}
/** Active rotation: q rotates a direction from the input frame into its parent. */
export function rotate(q:Quat,v:Vec3):Vec3|null{
 const a=unit(q);if(!a||!vector(v,3))return null;const[w,x,y,z]=a,[vx,vy,vz]=v;
 const tx=2*(y*vz-z*vy),ty=2*(z*vx-x*vz),tz=2*(x*vy-y*vx);
 return[vx+w*tx+y*tz-z*ty,vy+w*ty+z*tx-x*tz,vz+w*tz+x*ty-y*tx];
}
export function opticalHeading(worldFromImu:Quat,imuFromCamera:Quat){
 const imu=rotate(imuFromCamera,[0,0,1]),world=imu&&rotate(worldFromImu,imu);
 if(!world)return{status:'failed' as const,reason:'invalid-model-or-source-unit-quaternion',yawRad:null,horizontalNorm:null};
 const norm=Math.hypot(world[0],world[1]);
 if(!finite(norm)||norm<POLICY.horizontalProjectionMinimum)return{status:'unknown' as const,reason:'optical-axis-near-model-vertical',yawRad:null,horizontalNorm:norm};
 return{status:'available' as const,reason:'declared-camera-axis-projection-only',yawRad:Math.atan2(world[1],world[0]),horizontalNorm:norm};
}
export type BaselineRecord=Readonly<{index:number;status:'waiting'|'conditional'|'unknown';reason:string;xy:XY|null;
 opticalYawRad:number|null;horizontalNorm:number|null;stepMapM:number|null;stepSourceScaledM:number|null;twoFixScale:number|null}>;
/** The second fix, offset and scale are read only at that current source ordinal.
 * A missing interval never becomes zero distance and never resumes a broken path. */
export function evaluateHeadingBaseline(rows:readonly Row[],maps:readonly MapRow[],fixes:readonly Fix[],imuFromCamera:Quat,scope:Scope,
 selection:Readonly<{first:number;second:number}>={first:POLICY.first,second:POLICY.second}):readonly BaselineRecord[]{
 if(rows.length!==maps.length||rows.length>601||fixes.length!==2||!Number.isInteger(selection.first)||selection.first<0||selection.second<=selection.first||
 fixes[0].index!==selection.first||fixes[1].index!==selection.second)throw Error('fixed-source-and-two-fix-contract');
 let priorNs:bigint|null=null,prior:Row|null=null,priorMap:MapRow|null=null,first:Row|null=null,position:XY|null=null;
 let scale:number|null=null,offset:number|null=null,fatal:string|null=null;
 const records:BaselineRecord[]=[];
 for(let i=0;i<rows.length;i++){
  const r=rows[i],m=maps[i];let ns:bigint|null=null;
  if(!/^(0|[1-9][0-9]{0,18})$/.test(r.sourceNs))fatal??='source-clock-invalid';else ns=BigInt(r.sourceNs);
  if(r.index!==i||m.index!==i)fatal??='source-or-map-ordinal-mismatch';
  if(ns!==null&&priorNs!==null&&(ns<=priorNs||ns-priorNs>BigInt(POLICY.maximumSourceGapNs)))fatal??='source-clock-stale-or-gap';
  if(r.owner!==scope.owner||r.sourceClock!==scope.sourceClock||r.clockEpoch!==scope.clockEpoch||r.frameEpoch!==scope.frameEpoch)fatal??='source-owner-or-frame-clock-changed';
  if(ns!==null)priorNs=ns;
  const heading=r.eligible&&r.quaternionWxyz?opticalHeading(r.quaternionWxyz,imuFromCamera):null;
  const valid=r.eligible&&vector(r.position,3);
  if(i===selection.first&&valid)first=r;
  let stepMap:number|null=null,stepSource:number|null=null,reason=i<selection.second?'waiting-for-second-position-fix':'baseline-not-activated';
  if(i===selection.second&&!fatal){
   const f=fixes[0],s=fixes[1];
   if(!first||!valid||!vector(m.xy,2))fatal='source-or-VIO-map-missing-at-second-fix';
   else if(!heading||heading.status!=='available')fatal=heading?.reason??'source-orientation-missing-at-second-fix';
   else if([f,s].some(v=>Object.keys(v).sort().join('|')!=='index|referenceX|referenceY'||!finite(v.referenceX)||!finite(v.referenceY)))fatal='two-position-fix-invalid';
   else{
    const sourceChord=Math.hypot(r.position![0]-first.position![0],r.position![1]-first.position![1]);
    const dx=s.referenceX-f.referenceX,dy=s.referenceY-f.referenceY,referenceChord=Math.hypot(dx,dy);
    if(!(sourceChord>0&&referenceChord>0))fatal='coincident-two-position-fix';
    else if(Math.hypot(m.xy[0]-s.referenceX,m.xy[1]-s.referenceY)>1e-9*Math.max(1,referenceChord))fatal='actual-VIO-map-does-not-match-second-anchor';
    else{scale=referenceChord/sourceChord;offset=Math.atan2(dy,dx)-heading.yawRad;position=[s.referenceX,s.referenceY];reason='second-position-fix-activation';}
   }
  }else if(i>selection.second&&!fatal){
   if(!valid||!prior?.eligible||!vector(prior.position,3)||!vector(m.xy,2)||!vector(priorMap?.xy,2)||position===null||scale===null||offset===null)fatal='source-or-VIO-map-interval-missing';
   else if(!heading||heading.status!=='available')fatal=heading?.reason??'source-orientation-interval-missing';
   else{
    stepMap=Math.hypot(m.xy[0]-priorMap!.xy![0],m.xy[1]-priorMap!.xy![1]);
    stepSource=Math.hypot(r.position![0]-prior.position[0],r.position![1]-prior.position[1])*scale;
    if(Math.abs(stepMap-stepSource)>POLICY.distanceAgreementRelative*Math.max(1,stepMap,stepSource))fatal='actual-map-distance-not-source-distance-times-fixed-scale';
    else{const h=heading.yawRad+offset;position=[position[0]+stepMap*Math.cos(h),position[1]+stepMap*Math.sin(h)];reason='conditional-camera-axis-distance-integration';}
   }
  }
  records.push(Object.freeze({index:i,status:fatal?'unknown':position&&i>=selection.second?'conditional':'waiting',reason:fatal??reason,
   xy:!fatal&&position&&i>=selection.second?Object.freeze([...position])as XY:null,opticalYawRad:heading?.yawRad??null,horizontalNorm:heading?.horizontalNorm??null,
   stepMapM:stepMap,stepSourceScaledM:stepSource,twoFixScale:scale}));
  prior=r;priorMap=m;
 }
 return Object.freeze(records);
}
