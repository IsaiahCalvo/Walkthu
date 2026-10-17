/** Authored diagnostic ONLY. The original numerical module is copied with one throw-site observer. */
import {writeFileSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {solveTwoView} from './mirror/initializer.mjs';
import {CONFIG,scene} from './mirror/fixtures.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const output=new URL('./diagnostic.json',import.meta.url);
let captured=false;
try {solveTwoView(scene().pairs,CONFIG.model);}
catch(e) {
  if(e.message!=='svd-nonorthogonal') throw e;
  const body=readFileSync(output),v=JSON.parse(body);
  if(v.schema!=='walkthu-original-SVD-failed-factor/v1' || v.originalThrowUnchanged!==true) throw Error('exact-original-failure-not-observed');
  captured=true;
  writeFileSync(new URL('./diagnostic-result.json',import.meta.url),JSON.stringify({schema:'walkthu-SVD-original-failure-capture/v1',
    status:'captured-original-failing-analytic-scene-not-algorithm-pass',diagnosticSha256:sha(body),actualSceneExecutions:1,
    original37Rerun:false,numericalGateLoosened:false,fixtureOrThresholdChanged:false})+'\n',{flag:'wx'});
  console.log(JSON.stringify({status:'captured-original-svd-failure',factor:v.factor,rows:v.rows,cols:v.cols,
    firstFailingPair:v.firstFailingPair,maxResidual:v.maxResidual,maxResidualPair:v.maxResidualPair,
    firstPairParticipates:v.firstPairParticipates,maxPairParticipates:v.maxPairParticipates}));
}
if(!captured) throw Error('original-scene-did-not-reproduce-failure');
