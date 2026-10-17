/** Original MIT. Conservative source-geometric preflight, never a factorization result. */
import {array,finite,freeze} from '../ordinal-monocular-vo/contract.mjs';
import {det3} from '../ordinal-monocular-vo/linalg.mjs';
export const COVARIANCE_RANK_PREFLIGHT=freeze({
  protocol:'walkthu-normalized-covariance-rank-preflight/v1',
  normalizedDeterminantFloor:64*Number.EPSILON,
  semantics:'machine-scale-conservative-abstention-not-exact-rank-or-physical-covariance',
});

/** Positive-semidefinite C has unit-trace eigenvalues after normalization.
 * For the existing required lambda_min/lambda_max >= r=1e-3, det(C/trace)
 * >= r^2/27 > 3.7e-8. This 64*binary64-epsilon floor is far smaller and
 * cannot make a cloud pass the unchanged later singular-value shape gate.
 * It only abstains before calling SVD on effectively rank-deficient geometry.
 * Every SVD that is called still requires the unchanged arithmetic guards. */
export function covarianceRankPreflight(input) {
  const points=array(input,1,80).map(p=>array(p,3).map(finite));
  const center=[0,1,2].map(k=>points.reduce((s,p)=>s+p[k],0)/points.length),covariance=Array(9).fill(0);
  for(const p of points)for(let r=0;r<3;r++)for(let c=0;c<3;c++)covariance[r*3+c]+=(p[r]-center[r])*(p[c]-center[c]);
  const trace=covariance[0]+covariance[4]+covariance[8];
  if(!Number.isFinite(trace)||covariance.some(x=>!Number.isFinite(x))||trace<0)throw Error('pnp-covariance-invalid');
  const base={center,covariance,trace,normalizedDeterminantFloor:COVARIANCE_RANK_PREFLIGHT.normalizedDeterminantFloor,
    protocol:COVARIANCE_RANK_PREFLIGHT.protocol,exactRankQualified:false};
  if(trace===0)return {...base,normalizedDeterminant:null,abstain:true,reason:'zero-centered-map-extent'};
  const normalizedDeterminant=det3(covariance.map(x=>x/trace));
  if(!Number.isFinite(normalizedDeterminant)||normalizedDeterminant < -COVARIANCE_RANK_PREFLIGHT.normalizedDeterminantFloor)
    throw Error('pnp-covariance-nonpositive-semidefinite');
  const abstain=normalizedDeterminant<=COVARIANCE_RANK_PREFLIGHT.normalizedDeterminantFloor;
  return {...base,normalizedDeterminant,abstain,reason:abstain?'numerically-rank-deficient-map':'requires-unchanged-SVD-shape-gate'};
}
