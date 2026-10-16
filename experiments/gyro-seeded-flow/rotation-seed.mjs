// Original MIT except DoubleSphere projection formulas adapted from Basalt headers BSD3.
// See BASALT-HEADERS-LICENSE; copyright2019 Vladyslav Usenko and Nikolaus Demmel.
const finite = n => typeof n === 'number' && Number.isFinite(n);
const vector = (v,n) => Array.isArray(v) && v.length===n && v.every(finite);
const same = (a,b) => a && b && Object.keys(a).sort().join()===Object.keys(b).sort().join() && Object.keys(a).every(k=>a[k]===b[k]);
const ID=[1,0,0,0,1,0,0,0,1];
export const transpose = a => [a[0],a[3],a[6],a[1],a[4],a[7],a[2],a[5],a[8]];
export const multiply = (a,b) => Array.from({length:9},(_,i)=>{const r=Math.floor(i/3),c=i%3;return a[3*r]*b[c]+a[3*r+1]*b[c+3]+a[3*r+2]*b[c+6];});
const apply=(a,b)=>[0,1,2].map(r=>a[3*r]*b[0]+a[3*r+1]*b[1]+a[3*r+2]*b[2]);
export function isRotation(a) {
 if(!vector(a,9))return false;
 const t=multiply(transpose(a),a),d=a[0]*(a[4]*a[8]-a[5]*a[7])-a[1]*(a[3]*a[8]-a[5]*a[6])+a[2]*(a[3]*a[7]-a[4]*a[6]);
 return t.every((v,i)=>Math.abs(v-ID[i])<=1e-8)&&Math.abs(d-1)<=1e-8;
}
export function expRotation(v) {
 if(!vector(v,3))return null;
 const t=Math.hypot(...v);if(!finite(t))return null;
 const a=t<1e-8?1-t*t/6:Math.sin(t)/t,b=t<1e-8?.5-t*t/24:(1-Math.cos(t))/(t*t),[x,y,z]=v;
 const k=[0,-z,y,z,0,-x,-y,x,0],k2=multiply(k,k);
 return ID.map((n,i)=>n+a*k[i]+b*k2[i]);
}
export function exactNs(s) {
 if(typeof s!=='string'||! /^(0|[1-9][0-9]{0,18})$/.test(s)||BigInt(s)>9223372036854775807n)throw Error('exact-source-nanoseconds-required');
 return BigInt(s);
}
export function validCamera(c) {
 return c && Object.keys(c).sort().join()==='alpha,cx,cy,fx,fy,xi' && Object.values(c).every(finite)&&c.fx>0&&c.fy>0&&c.alpha>=0&&c.alpha<=1&&c.xi>=-1&&c.xi<=1;
}
export function unprojectDS(c,p) {
 if(!validCamera(c)||!vector(p,2))return null;
 const mx=(p[0]-c.cx)/c.fx,my=(p[1]-c.cy)/c.fy,r2=mx*mx+my*my;
 if(c.alpha>.5&&r2>=1/(2*c.alpha-1))return null;
 const rad=1-(2*c.alpha-1)*r2;if(rad<0)return null;
 const den=c.alpha*Math.sqrt(rad)+1-c.alpha;if(!(den>0))return null;
 const mz=(1-c.alpha*c.alpha*r2)/den,den1=mz*mz+r2,rad1=mz*mz+(1-c.xi*c.xi)*r2;
 if(!(den1>0)||rad1<0)return null;
 const k=(mz*c.xi+Math.sqrt(rad1))/den1,v=[k*mx,k*my,k*mz-c.xi];
 return v.every(finite)&&Math.hypot(...v)>0?v:null;
}
export function projectDS(c,v) {
 if(!validCamera(c)||!vector(v,3))return null;
 const [x,y,z]=v,r2=x*x+y*y,d1=Math.sqrt(r2+z*z);if(!(d1>0))return null;
 const w1=c.alpha>.5?(1-c.alpha)/c.alpha:c.alpha/(1-c.alpha),rad=2*w1*c.xi+c.xi*c.xi+1;
 if(!(rad>0))return null;const w2=(w1+c.xi)/Math.sqrt(rad);if(!(z>-w2*d1))return null;
 const k=c.xi*d1+z,d2=Math.sqrt(r2+k*k),den=c.alpha*d2+(1-c.alpha)*k;if(!(den>0))return null;
 const p=[c.fx*x/den+c.cx,c.fy*y/den+c.cy];return p.every(finite)?p:null;
}
export function projectRotation(c,r,xy,width,height,border=12) {
 if(!validCamera(c)||!isRotation(r)||!(xy instanceof Float32Array)||xy.length>160||xy.length%2||!Array.from(xy).every(finite)||!Number.isInteger(width)||!Number.isInteger(height)||width<64||height<64||width>640||height>480)throw Error('bounded-seed-projection');
 const predicted=new Float32Array(xy);let used=0;
 for(let i=0;i<xy.length;i+=2){
  const ray=unprojectDS(c,[xy[i],xy[i+1]]),p=ray===null?null:projectDS(c,apply(r,ray));
  if(p&&p[0]>=border&&p[0]<width-border&&p[1]>=border&&p[1]<height-border){predicted[i]=p[0];predicted[i+1]=p[1];used++;}
 }
 return {points:predicted,used,fallback:xy.length/2-used};
}
const unavailable=(state,reason)=>({state,reason,rotation:null,physicalPosition:null,walkingHeading:null,acquisitionQualification:'unknown'});
export function causalRotation({previousNs,currentNs,samples,scope,expectedScope,rotationImuFromCamera,biasPrior}) {
 try {
  if(!same(scope,expectedScope)||!scope||Object.keys(scope).sort().join()!==['calibrationId','cameraFrame','clockEpoch','clockId','imuFrame','imageTransformId'].sort().join()||Object.values(scope).some(v=>typeof v!=='string'||!v.trim()||v.length>256))return unavailable('unavailable','source-scope-unknown-or-changed');
  if(!isRotation(rotationImuFromCamera))return unavailable('unavailable','camera-IMU-rotation-unknown');
  if(!biasPrior||biasPrior.kind!=='declared-zero-residual-bias'||!vector(biasPrior.vector,3)||biasPrior.vector.some(v=>v!==0))return unavailable('unavailable','residual-bias-prior-unknown');
  const a=exactNs(previousNs),b=exactNs(currentNs);
  if(b<=a||b-a>250000000n)return unavailable('invalid','source-time-order-or-gap');
  if(!Array.isArray(samples)||!samples.length||samples.length>128)return unavailable('invalid','bounded-IMU-window-required');
  let prev=-1n,held=null,d=[...ID],cursor=a;const usable=[];
  for(const sample of samples){
   const t=exactNs(sample.source_ns);
   if(t<=prev)return unavailable('invalid','IMU-source-time-order');
   prev=t;
   // Never inspect a future angular rate, even when an already-ingested row is present.
   if(t>b)continue;
   if(!vector(sample.gyro,3)||sample.gyro.some(v=>Math.abs(v)>100)||sample.gyro_unit!=='rad/s'||sample.source_vector_frame!==scope.imuFrame)return unavailable('invalid','IMU-unit-or-frame');
   usable.push({t,w:sample.gyro});
  }
  for(const sample of usable)if(sample.t<=a)held=sample;
  if(held===null||a-held.t>10000000n)return unavailable('unavailable','prior-endpoint-not-covered');
  let segments=0,lastIntegrated=null;
  const integrate=end=>{const dt=Number(end-cursor)/1e9;d=multiply(d,expRotation(held.w.map(v=>v*dt)));cursor=end;lastIntegrated=held.t;segments++;};
  for(const sample of usable){
   if(sample.t<=a)continue;
   if(sample.t-held.t>10000000n)return unavailable('unavailable','IMU-sample-gap');
   integrate(sample.t);held=sample;
  }
  if(b-held.t>10000000n)return unavailable('unavailable','current-endpoint-not-covered');
  if(cursor<b)integrate(b);
  const r=multiply(multiply(transpose(rotationImuFromCamera),transpose(d)),rotationImuFromCamera);
  if(!isRotation(r))return unavailable('invalid','nonfinite-rotation-integration');
  return {state:'available',reason:'declared-calibrated-causal-rotation-guess',rotation:r,segments,previousNs,currentNs,lastUsedGyroNs:lastIntegrated.toString(),lastReadAtOrBeforeImageNs:held.t.toString(),usedFutureGyro:false,residualBiasPrior:biasPrior.kind,physicalPosition:null,walkingHeading:null,acquisitionQualification:'unknown'};
 } catch {return unavailable('invalid','malformed-raw-motion-contract');}
}
