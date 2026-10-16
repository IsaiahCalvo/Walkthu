"""Original MIT. Exact reversible source derivation; never edits the strict provider."""
import difflib,hashlib,json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2];HERE=Path(__file__).resolve().parent
BASE=ROOT/'experiments/basalt-frontend-pipeline/rolling/provider.ts'
EXPECTED='4d5fdd5c6bb8907b24bc316cba4df5a6447e34e41fc366f1574d03f185d35099'
CONFIG='3b4d22e20da0f19ada6af656ca29a931f010bd7eb2daf36fbe4b4e9a6b8c2b3d'
POLICY='walkthu-retained-accepted-iterate/config7-v1'
BASIS='explicit-unmeasured-Basalt-retained-accepted-iterate-and-current-graph-lineage/v1'

def replacements():
    evidence='''export const BASALT_RETAINED_ITERATE_POLICY = "'''+POLICY+'''";
export type BasaltRetainedOptimizerEvidence = Readonly<{
  policy: typeof BASALT_RETAINED_ITERATE_POLICY;
  solverClass: "source-tolerance-converged" | "fixed-budget-retained-accepted-iterate";
  rawConverged: boolean; rawTerminated: boolean;
  configMaxIterations: 7; maximumAttempts: 8; configSha256: "'''+CONFIG+'''";
  attempts: number; rejectedAttempts: number; acceptedAttempts: number;
  allTrialCostsFinite: null; restorationEqualityVerified: null; finalRetainedCost: null;
}>;
'''
    return [
      ('export type BasaltExperimentalDeclaration = Readonly<{',evidence+'export type BasaltExperimentalDeclaration = Readonly<{\n  optimizerAdmissionPolicy: typeof BASALT_RETAINED_ITERATE_POLICY;\n  configMaxIterations: 7; configSha256: "'+CONFIG+'";',1),
      ('qualificationBasis: "explicit-unmeasured-Basalt-model-and-current-graph-lineage"','qualificationBasis: "'+BASIS+'"',2),
      ('export type BasaltConditionalCandidate = Readonly<{','export type BasaltConditionalCandidate = Readonly<{\n  qualificationPolicy: typeof BASALT_RETAINED_ITERATE_POLICY;\n  optimizerAdmission: BasaltRetainedOptimizerEvidence;',1),
      ('export type BasaltProviderResult = Readonly<{','export type BasaltProviderResult = Readonly<{\n  qualificationPolicy: typeof BASALT_RETAINED_ITERATE_POLICY;',1),
      ('export function createBasaltProviderState(', 'export function createBasaltRetainedIterateState(',1),
      ('  const declaration = Object.freeze({ lineagePolicy:', '  const declaration = Object.freeze({ optimizerAdmissionPolicy: declarationInput.optimizerAdmissionPolicy,\n    configMaxIterations: declarationInput.configMaxIterations, configSha256: declarationInput.configSha256, lineagePolicy:',1),
      ('  if (declaration.lineagePolicy !== BASALT_LINEAGE_POLICY)', '  if (declaration.optimizerAdmissionPolicy !== BASALT_RETAINED_ITERATE_POLICY ||\n      declaration.configMaxIterations !== 7 || declaration.configSha256 !== "'+CONFIG+'") throw Error("explicit-exact-config7-retained-iterate-policy-required");\n  if (declaration.lineagePolicy !== BASALT_LINEAGE_POLICY)',1),
      ('    return Object.freeze({ lineagePolicy: BASALT_LINEAGE_POLICY, state, reason, candidate, resetRequired:', '    return Object.freeze({ qualificationPolicy: BASALT_RETAINED_ITERATE_POLICY, lineagePolicy: BASALT_LINEAGE_POLICY, state, reason, candidate, resetRequired:',1),
      ('      instance = epoch; lastTarget = target; lastConsumed = consumed; lastEmission = emission; lastCapture = capture;\n      if (!originalVisualSupport)', '      if (iterations > 8) throw Error("exact-config7-solver-budget-mismatch");\n      const retainedAcceptedBudget = !converged && !terminated && iterations === 8 && rejected < iterations && sourceReason === "";\n      if (retainedAcceptedBudget && (linearizations.length < iterations - rejected || linearizations.length > iterations - rejected + 1)) throw Error("retained-solver-callback-count-mismatch");\n      instance = epoch; lastTarget = target; lastConsumed = consumed; lastEmission = emission; lastCapture = capture;\n      if (!originalVisualSupport)',1),
      ('      if (!converged) return unsupported("optimizer-not-converged");', '      if (!converged && !retainedAcceptedBudget) return unsupported("optimizer-no-admitted-retained-iterate");',1),
      ('      const candidate: BasaltConditionalCandidate = Object.freeze({\n        lineagePolicy:', '      const candidate: BasaltConditionalCandidate = Object.freeze({\n        qualificationPolicy: BASALT_RETAINED_ITERATE_POLICY,\n        optimizerAdmission: Object.freeze({ policy: BASALT_RETAINED_ITERATE_POLICY,\n          solverClass: converged ? "source-tolerance-converged" : "fixed-budget-retained-accepted-iterate",\n          rawConverged: converged, rawTerminated: terminated, configMaxIterations: 7, maximumAttempts: 8,\n          configSha256: declaration.configSha256, attempts: iterations, rejectedAttempts: rejected, acceptedAttempts: iterations - rejected,\n          allTrialCostsFinite: null, restorationEqualityVerified: null, finalRetainedCost: null }),\n        lineagePolicy:',1),
    ]

def generate():
    original=BASE.read_text()
    if hashlib.sha256(original.encode()).hexdigest()!=EXPECTED:raise ValueError('exact-strict-provider-required')
    transformed=original;changes=replacements()
    for before,after,count in changes:
        if transformed.count(before)!=count:raise ValueError('exact-mechanical-patch-occurrences')
        transformed=transformed.replace(before,after)
    reverse=transformed
    for before,after,count in reversed(changes):
        if reverse.count(after)!=count:raise ValueError('exact-reverse-occurrences')
        reverse=reverse.replace(after,before)
    if reverse!=original or BASE.read_text()!=original:raise ValueError('baseline-not-exactly-preserved')
    (HERE/'provider.ts').write_text(transformed)
    diff=''.join(difflib.unified_diff(original.splitlines(True),transformed.splitlines(True),fromfile='strict/provider.ts',tofile='retained-iterate/provider.ts',n=0))
    (HERE/'mechanical.patch').write_text(diff)
    proof={'protocol':'walkthu-retained-iterate-reverse-proof/v1','baseline':{'path':str(BASE),'bytes':len(original.encode()),'sha256':EXPECTED},'derived':{'bytes':len(transformed.encode()),'sha256':hashlib.sha256(transformed.encode()).hexdigest()},'patch_sha256':hashlib.sha256(diff.encode()).hexdigest(),'replacement_rules':len(changes),'reverse_reconstructs_baseline_bytes':True,'baseline_not_written':True,'rules_change_scope':['explicit-new-policy/config declaration','distinct qualification basis/version','raw solver class provenance','solver admission for finite partly accepted exact-budget iterates only'],'unchanged':['source/clock/owner/fault checks','30/30/.05 visual gates','four mature sets/eight exact identities/three transitions','strict lifetime/loss/no revival','geometric/null physical authority'],'compilation_or_controls_executed':False}
    (HERE/'reverse-proof.json').write_text(json.dumps(proof,indent=2)+'\n');return proof
if __name__=='__main__':print(json.dumps(generate(),indent=2))
