/** Authored analytic continuation of the EXACT original seed scene. No recording/reference input. */
import {CONFIG,frame,scene} from '../ordinal-monocular-vo/fixtures.mjs';
export {CONFIG};
export const BASELINE_NORM=Math.hypot(...scene().t);
export const WORLD=Object.freeze(Array.from({length:60},(_,id)=>{
  const row=Math.floor(id/10),col=id%10;
  return Object.freeze([(col-4.5)*.45,(row-2.5)*.45,4+((col*7+row*3)%11)*.32]);
}));
export function view(step=2,{rotateInPlace=false}={}) {
  const yaw=step===0 ? 0 : rotateInPlace ? .07 : .035+Math.max(0,step-1)*.0003;
  const c=Math.cos(yaw),s=Math.sin(yaw),R=[c,0,s,0,1,0,-s,0,c];
  let t=step===0 ? [0,0,0] : [.7+Math.max(0,step-1)*.0035,.04,.03];
  if(rotateInPlace) {
    const a=.035,ca=Math.cos(a),sa=Math.sin(a),initial=[.7,.04,.03];
    const center=[-ca*initial[0]+sa*initial[2],-initial[1],-sa*initial[0]-ca*initial[2]];
    t=[-c*center[0]-s*center[2],-center[1],s*center[0]-c*center[2]];
  }
  const allFeatures=WORLD.map((X,id)=>{
    const q=[c*X[0]+s*X[2]+t[0],X[1]+t[1],-s*X[0]+c*X[2]+t[2]];
    return {id,point:[400*q[0]/q[2]+320,410*q[1]/q[2]+240]};
  });
  const features=allFeatures.filter(p=>p.point[0]>=0&&p.point[0]<640&&p.point[1]>=0&&p.point[1]<480);
  return {R,t,features,currentFromAnchor:{R,t:t.map(x=>x/BASELINE_NORM)}};
}
export function packet(modelKey,step,options) {return frame(modelKey,view(step,options).features,step+1);}
export function geometryPairs(step=2,options) {
  return view(step,options).features.map(p=>({id:p.id,world:WORLD[p.id].map(x=>x/BASELINE_NORM),image:[...p.point]}));
}
