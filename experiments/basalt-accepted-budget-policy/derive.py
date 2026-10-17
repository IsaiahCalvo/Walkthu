"""Original MIT. Source-only reversible derivation. Never edits the original policies."""
from pathlib import Path
import hashlib,json,difflib
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[1]
BASE=Path('/tmp/walkthu-original-flow-packaged-replay/experiments/native-high-detail-profile/worker/variant/experiments/basalt-generic-native-worker/provider.ts')
MODEL=ROOT/'experiments/basalt-native-quality/model-quality.ts'
BASIS='explicit-unmeasured-Basalt-all-accepted-exact-budget-and-current-graph-lineage/v1'
def changes():
 return[
 ('export const BASALT_OBSERVED_MODULE_SHA256', 'import {POLICY,type OwnedOptimizerProof,type OptimizerEvidence} from "./proof";\nexport const BASALT_OBSERVED_MODULE_SHA256',1),
 ('qualificationBasis: "explicit-unmeasured-Basalt-model-and-current-graph-lineage"','qualificationBasis: "'+BASIS+'"',2),
 ('export type BasaltConditionalCandidate = Readonly<{','export type BasaltConditionalCandidate = Readonly<{\n  qualificationPolicy: typeof POLICY; optimizerAdmission: OptimizerEvidence;',1),
 ('export type BasaltProviderResult = Readonly<{','export type BasaltProviderResult = Readonly<{\n  qualificationPolicy: typeof POLICY;',1),
 ('export function createBasaltProviderState(ownerInput: BasaltProviderOwner, declarationInput: BasaltExperimentalDeclaration)', 'export function createAcceptedBudgetProviderState(ownerInput: BasaltProviderOwner, declarationInput: BasaltExperimentalDeclaration, proof: OwnedOptimizerProof)',1),
 ('    return Object.freeze({ lineagePolicy: BASALT_LINEAGE_POLICY, state, reason, candidate, resetRequired:', '    return Object.freeze({ qualificationPolicy: POLICY, lineagePolicy: BASALT_LINEAGE_POLICY, state, reason, candidate, resetRequired:',1),
 ('      if (own(d, "target_ns")', '      proof.checkCurrent(d,input.expectedTargetNs,capture);\n      if (own(d, "target_ns")',1),
 ('      instance = epoch; lastTarget = target; lastConsumed = consumed; lastEmission = emission; lastCapture = capture;\n      if (!originalVisualSupport)', '      const optimizerAdmission=proof.optimizer(d,iterations,rejected,converged,terminated,sourceReason,linearizations);\n      instance = epoch; lastTarget = target; lastConsumed = consumed; lastEmission = emission; lastCapture = capture;\n      if (!originalVisualSupport)',1),
 ('      if (!converged) return unsupported("optimizer-not-converged");\n','',1),
 ('      const candidate: BasaltConditionalCandidate = Object.freeze({\n        lineagePolicy:', '      const candidate: BasaltConditionalCandidate = Object.freeze({\n        qualificationPolicy:POLICY,optimizerAdmission,\n        lineagePolicy:',1),
 ]
def model_changes():
 return[("import type { BasaltConditionalCandidate } from '../../packages/shared/src/indoor/basalt-provider-state';","import type { BasaltConditionalCandidate } from './provider';",1),("candidate.qualificationBasis === 'explicit-unmeasured-Basalt-model-and-current-graph-lineage'","candidate.qualificationBasis === '"+BASIS+"'",1)]
def apply(source,cs):
 out=source
 for a,b,n in cs:
  assert out.count(a)==n;out=out.replace(a,b)
 rev=out
 for a,b,n in reversed(cs):
  assert rev.count(b)==n if b else True
  if b:rev=rev.replace(b,a)
  else:
   # Reverse a single removed line at its immutable subsequent anchor.
   needle='      // Mature keys must exist before triangulation and survive after optimization.'
   assert rev.count(needle)==1;rev=rev.replace(needle,a+needle)
 assert rev==source
 return out
if __name__=='__main__':
 strict=BASE.read_text();assert '"321a2dda7d3accfa06e06e4c02e5b400b9edf57ef6d264cb9db70f2ba5e54516"'in strict
 source=MODEL.read_text();derived=apply(strict,changes());model=apply(source,model_changes());(HERE/'strict-provider.ts').write_text(strict);(HERE/'provider.ts').write_text(derived);(HERE/'model-quality.ts').write_text(model)
 records=[]
 for name,original,target,cs,path in [('provider',strict,derived,changes(),BASE),('model-quality',source,model,model_changes(),MODEL)]:
  patch=''.join(difflib.unified_diff(original.splitlines(True),target.splitlines(True),fromfile=str(path),tofile=name+'.ts',n=1));(HERE/(name+'.patch')).write_text(patch)
  records.append({'name':name,'source':str(path),'sourceSha256':hashlib.sha256(original.encode()).hexdigest(),'targetSha256':hashlib.sha256(target.encode()).hexdigest(),'changes':[{'from':a,'to':b,'count':n}for a,b,n in cs],'reverseByteExact':True,'sourceNotWritten':True})
 (HERE/'derivation.json').write_text(json.dumps({'protocol':'accepted-budget-reversible-source/v1','records':records,'geometryMathChanged':False,'thresholdsChanged':False,'newPolicyOnly':True,'runtimeOrTestsExecuted':False},indent=2)+'\n');print(json.dumps({'derived':True,'reverseByteExact':True,'records':len(records),'runtimeOrTestsExecuted':False}))
