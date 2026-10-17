/** Original MIT. Six-point calibrated DLT + left-SE3 refinement; NOT OpenCV EPnP. */
import {array, finite, integer, owned, freeze} from '/workspace/scratch/indoor-runtime/experiments/ordinal-monocular-public-replay/streaming320/backend/ordinal-monocular-vo/contract.mjs';
import {covarianceRankPreflight} from '/workspace/scratch/indoor-runtime/experiments/ordinal-monocular-public-replay/streaming320/backend/ordinal-monocular-tracking-v2/covariance-rank.mjs';
import {svd12,solve6,transpose,mul,mat3,vec3,det3,inverse3,norm,median,normalizePoints} from '/workspace/scratch/indoor-runtime/experiments/ordinal-monocular-public-replay/streaming320/backend/ordinal-monocular-tracking-v2/linalg12.mjs';
export const PNP_POLICY=freeze({protocol:'walkthu-fixed-map-pnp/experimental-support12-v1',maxMatches:80,minMatches:12,
  minInliers:12,minInlierRatio:.7,ransacTrials:128,sampleSize:6,maxReprojectionPx:2,minDepth:.01,
  minGridCells:6,minBoundingAreaFraction:.1,minWorldShapeRatio:1e-3,minDesignRankRatio:1e-5,
  maxDesignNullRatio:.5,maxRotationAnisotropy:.25,maxGaugeNorm:1000,refinementIterations:12,
  refinementTrials:6,minPoseNormalRankRatio:1e-9,maxStepRotationRad:.25,maxStepTranslationGauge:10});
const I=[1,0,0,0,1,0,0,0,1], diagonal=(a,b,c)=>[a,0,0,0,b,0,0,0,c];
const EXPECTED=new Set(['pnp-planar-or-collinear-map','pnp-degenerate-design','pnp-anisotropic-camera','singular-matrix']);
const currentPoint=(pose,X)=>vec3(pose.R,X).map((v,i)=>v+pose.t[i]);
function projection(K,q) {return q[2]>PNP_POLICY.minDepth ? [K[0]*q[0]/q[2]+K[2],K[4]*q[1]/q[2]+K[5]] : null;}
function residuals(pose,pairs,K) {return pairs.map(p=>{
  const q=currentPoint(pose,p.world), uv=projection(K,q);
  return uv && q.every(Number.isFinite) && norm(q)<=PNP_POLICY.maxGaugeNorm ? Math.hypot(uv[0]-p.image[0],uv[1]-p.image[1]) : Infinity;
});}
function spread(points,model) {
  const cells=new Set(points.map(([x,y])=>Math.min(3,Math.floor(x/model.width*4))+4*Math.min(2,Math.floor(y/model.height*3))));
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  return {cells:cells.size,area:(Math.max(...xs)-Math.min(...xs))*(Math.max(...ys)-Math.min(...ys))/(model.width*model.height)};
}
function shape(points) {
  const {center,covariance:C,...preflight}=covarianceRankPreflight(points);
  // No failed factorization is reclassified. A source-geometric predicate runs first.
  if(preflight.abstain) return {center,ratio:0,preflight};
  const {s}=svd12(C,3,3);return {center,ratio:s[0]>0 ? s[2]/s[0] : 0,preflight};
}
function fitDLT(pairs,K) {
  const geometry=shape(pairs.map(p=>p.world));
  if(geometry.ratio<PNP_POLICY.minWorldShapeRatio) throw Error('pnp-planar-or-collinear-map');
  const average=pairs.reduce((sum,p)=>sum+norm(p.world.map((x,i)=>x-geometry.center[i])),0)/pairs.length;
  if(!(average>1e-10)) throw Error('pnp-degenerate-design');
  const scale=Math.sqrt(3)/average, c=geometry.center, inverseK=inverse3(K);
  const image=normalizePoints(pairs.map(p=>vec3(inverseK,[...p.image,1]))), rows=[];
  pairs.forEach((p,i)=>{
    const X=p.world.map((x,k)=>scale*(x-c[k])).concat(1),[u,v]=image.points[i];
    rows.push([...X,0,0,0,0,...X.map(x=>-u*x)], [0,0,0,0,...X,...X.map(x=>-v*x)]);
  });
  const design=svd12(rows.flat(),rows.length,12);
  if(!(design.s[0]>0) || design.s[10]/design.s[0]<PNP_POLICY.minDesignRankRatio ||
     design.s[11]>design.s[10]*PNP_POLICY.maxDesignNullRatio) throw Error('pnp-degenerate-design');
  const P=Array.from({length:12},(_,i)=>design.v[i*12+11]);
  const T=[scale,0,0,-scale*c[0],0,scale,0,-scale*c[1],0,0,scale,-scale*c[2],0,0,0,1];
  const calibrated=mul(mul(inverse3(image.T),P,3,3,4),T,3,4,4), result=[];
  for(const sign of [1,-1]) {
    const signed=calibrated.map(v=>v*sign), M=[signed[0],signed[1],signed[2],signed[4],signed[5],signed[6],signed[8],signed[9],signed[10]];
    const {u,v,s}=svd12(M,3,3), vt=transpose(v,3,3), mean=(s[0]+s[1]+s[2])/3;
    if(!(mean>1e-12) || (s[0]-s[2])/mean>PNP_POLICY.maxRotationAnisotropy) continue;
    const R=mat3(mat3(u,diagonal(1,1,det3(mat3(u,vt))<0 ? -1 : 1)),vt), t=[signed[3],signed[7],signed[11]].map(x=>x/mean);
    if([...R,...t].every(Number.isFinite) && Math.abs(det3(R)-1)<1e-4 && norm(t)<=PNP_POLICY.maxGaugeNorm) result.push({R,t,projectiveSign:sign});
  }
  if(!result.length) throw Error('pnp-anisotropic-camera');return result;
}
function sample(n,random) {
  const order=Array.from({length:n},(_,i)=>i);
  for(let i=0;i<6;i++) {const j=i+random()%(n-i);[order[i],order[j]]=[order[j],order[i]];}
  return order.slice(0,6);
}
function hypothesis(pose,pairs,K) {
  const errors=residuals(pose,pairs,K), indices=errors.flatMap((e,i)=>e<=PNP_POLICY.maxReprojectionPx ? [i] : []);
  return {pose,indices,medianPx:median(indices.map(i=>errors[i]))};
}
function better(a,b) {return !b || a.indices.length>b.indices.length || a.indices.length===b.indices.length && a.medianPx<b.medianPx;}
function exponential(w) {
  const theta=norm(w), S=[0,-w[2],w[1],w[2],0,-w[0],-w[1],w[0],0], S2=mat3(S,S);
  const a=theta<1e-8 ? 1-theta*theta/6 : Math.sin(theta)/theta;
  const b=theta<1e-8 ? .5-theta*theta/24 : (1-Math.cos(theta))/(theta*theta);
  return I.map((x,i)=>x+a*S[i]+b*S2[i]);
}
function linearize(pose,pairs,K) {
  const H=Array(36).fill(0),g=Array(6).fill(0);let cost=0;
  for(const p of pairs) {
    const q=currentPoint(pose,p.world),[x,y,z]=q, uv=projection(K,q);
    if(!uv) throw Error('pnp-refinement-cheirality');
    const fx=K[0],fy=K[4],z2=z*z;
    const J=[[fx/z,0,-fx*x/z2,-fx*x*y/z2,fx+fx*x*x/z2,-fx*y/z],
             [0,fy/z,-fy*y/z2,-fy-fy*y*y/z2,fy*x*y/z2,fy*x/z]];
    for(let k=0;k<2;k++) {const e=p.image[k]-uv[k];cost+=e*e;
      for(let r=0;r<6;r++) {g[r]+=J[k][r]*e;for(let c=0;c<6;c++) H[r*6+c]+=J[k][r]*J[k][c];}
    }
  }
  if([...H,...g,cost].some(x=>!Number.isFinite(x))) throw Error('pnp-refinement-nonfinite');
  const singular=svd12(H,6,6).s;
  if(!(singular[0]>0) || singular[5]/singular[0]<PNP_POLICY.minPoseNormalRankRatio) throw Error('pnp-refinement-rank');
  return {H,g,cost};
}
function refine(initial,pairs,K) {
  let pose=initial,lambda=1e-3,acceptedSteps=0;
  for(let iteration=0;iteration<PNP_POLICY.refinementIterations;iteration++) {
    const {H,g,cost}=linearize(pose,pairs,K);
    const scaledGradient=Math.max(...g.map((x,i)=>Math.abs(x)/Math.sqrt(Math.max(1,H[i*6+i]))));
    if(cost<1e-12 || scaledGradient<1e-6) return {pose,converged:true,iterations:iteration,acceptedSteps,cost};
    let improved=false;
    for(let trial=0;trial<PNP_POLICY.refinementTrials;trial++) {
      const damped=H.map((x,i)=>i%7===0 ? x+lambda*Math.max(1,H[i]) : x),step=solve6(damped,g);
      if(step.some(x=>!Number.isFinite(x))) throw Error('pnp-refinement-nonfinite-step');
      // Large damping can make any step tiny. It is not a convergence certificate.
      if(norm(step)<1e-12) return {pose,converged:false,iterations:iteration,acceptedSteps,cost,reason:'stalled-nonstationary-step'};
      if(norm(step.slice(0,3))>PNP_POLICY.maxStepTranslationGauge || norm(step.slice(3))>PNP_POLICY.maxStepRotationRad) {lambda*=10;continue;}
      const update=exponential(step.slice(3)), next={R:mat3(update,pose.R),t:vec3(update,pose.t).map((x,i)=>x+step[i])};
      const errors=residuals(next,pairs,K), after=errors.reduce((s,x)=>s+x*x,0);
      if(Number.isFinite(after) && after<cost) {
        pose=next;lambda=Math.max(1e-12,lambda/3);acceptedSteps++;improved=true;
        break;
      }
      lambda*=10;
    }
    if(!improved) return {pose,converged:false,iterations:iteration+1,acceptedSteps,cost,reason:'no-decreasing-step'};
  }
  return {pose,converged:false,iterations:PNP_POLICY.refinementIterations,acceptedSteps,reason:'iteration-budget'};
}

/** Pure geometry, not source/seed admission. Caller cannot supply tracking authority. */
export function solveFixedMapPnP(input,model,seed=1) {
  const pairs=array(input,0,PNP_POLICY.maxMatches).map(p=>{
    const v=owned(p,['id','world','image']),world=array(v.world,3).map(finite),image=array(v.image,2).map(finite);
    const id=integer(v.id,0,2147483647);
    if(norm(world)>PNP_POLICY.maxGaugeNorm || image[0]<0 || image[0]>=model.width || image[1]<0 || image[1]>=model.height) throw Error('pnp-point-bound');
    return {id,world,image};
  });
  if(new Set(pairs.map(p=>p.id)).size!==pairs.length) throw Error('pnp-duplicate-map-id');
  const checks={matches:pairs.length,allCohortScored:pairs.length}, reject=reason=>({accepted:false,reason,checks});
  if(pairs.length<PNP_POLICY.minMatches) return reject('pnp-insufficient-map-matches');
  const geometry=shape(pairs.map(p=>p.world));
  checks.worldShapeRatio=geometry.ratio;checks.worldShapePreflight=geometry.preflight;
  if(checks.worldShapeRatio<PNP_POLICY.minWorldShapeRatio) return reject('pnp-planar-or-collinear-map');
  const fullSpread=spread(pairs.map(p=>p.image),model);checks.fullImageSpread=fullSpread;
  if(fullSpread.cells<PNP_POLICY.minGridCells || fullSpread.area<PNP_POLICY.minBoundingAreaFraction) return reject('pnp-insufficient-image-spread');
  let state=seed>>>0 || 1,best=null,hypotheses=0;
  const random=()=>{state^=state<<13;state^=state>>>17;state^=state<<5;return state>>>0;};
  for(let iteration=0;iteration<PNP_POLICY.ransacTrials;iteration++) {
    try {for(const pose of fitDLT(sample(pairs.length,random).map(i=>pairs[i]),model.K)) {
      const h=hypothesis(pose,pairs,model.K);hypotheses++;if(better(h,best)) best=h;
    }} catch(e) {if(!EXPECTED.has(e.message)) throw e;}
  }
  checks.projectiveSignHypothesesScored=hypotheses;checks.ransacTrials=PNP_POLICY.ransacTrials;
  checks.initialInliers=best?.indices.length ?? 0;
  if(!best || best.indices.length<PNP_POLICY.minInliers || best.indices.length/pairs.length<PNP_POLICY.minInlierRatio) return reject('pnp-insufficient-ransac-support');
  // Refit only actual inliers, then score every original match again.
  try {let chosen=null;for(const pose of fitDLT(best.indices.map(i=>pairs[i]),model.K)) {
    const h=hypothesis(pose,pairs,model.K);if(better(h,chosen)) chosen=h;
  } best=chosen;} catch(e) {if(!EXPECTED.has(e.message)) throw e;return reject('pnp-refit-degenerate');}
  if(!best || best.indices.length<PNP_POLICY.minInliers || best.indices.length/pairs.length<PNP_POLICY.minInlierRatio) return reject('pnp-refit-support');
  const refined=refine(best.pose,best.indices.map(i=>pairs[i]),model.K);
  const {pose:refinedPose,...refinement}=refined;checks.refinement=refinement;
  if(!refined.converged) return reject('pnp-refinement-not-converged');
  const current=hypothesis(refinedPose,pairs,model.K);checks.inliers=current.indices.length;checks.medianReprojectionPx=current.medianPx;
  if(current.indices.length<PNP_POLICY.minInliers || current.indices.length/pairs.length<PNP_POLICY.minInlierRatio) return reject('pnp-current-support');
  const supported=current.indices.map(i=>pairs[i]);checks.inlierImageSpread=spread(supported.map(p=>p.image),model);
  checks.inlierWorldShapeRatio=shape(supported.map(p=>p.world)).ratio;
  if(checks.inlierImageSpread.cells<PNP_POLICY.minGridCells || checks.inlierImageSpread.area<PNP_POLICY.minBoundingAreaFraction ||
    checks.inlierWorldShapeRatio<PNP_POLICY.minWorldShapeRatio) return reject('pnp-current-support-degenerate');
  if(Math.abs(det3(current.pose.R)-1)>1e-4 || norm(current.pose.t)>PNP_POLICY.maxGaugeNorm) return reject('pnp-current-pose-invalid');
  return {accepted:true,reason:'conditional-fixed-map-camera-pnp',checks,currentFromAnchor:{R:current.pose.R,t:current.pose.t},
    inlierIds:supported.map(p=>p.id)};
}

export const LOW_SUPPORT_EXPERIMENT = freeze({
  protocol: 'walkthu-fixed-map-support12-experiment/v1', experimental: true,
  kernelSampleSize: 6, declaredMultiplier: 2, minimumMatches: 12, minimumInliers: 12,
  canonicalMinimumMatches: 24, canonicalMinimumInliers: 24,
  otherNumericalGatesChanged: false, bootstrapSupportChanged: false,
  qualification: 'conditional-map-gauge-not-physical-accuracy',
});
