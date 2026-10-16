"""MIT. Separate bounded rolling-four-set leaf, never canonical/shared overwrite."""
from pathlib import Path
import hashlib,json,difflib
HERE=Path(__file__).resolve().parent
BASE=HERE.parent
POLICY='rolling-four-mature-sets-v1'
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def replace(text,a,b,count=1):
 if text.count(a)!=count:raise ValueError('nonunique-policy-boundary')
 return text.replace(a,b)
def derive(raw):
 edits=[
 ('export const BASALT_PROVIDER_POLICY = Object.freeze({','export const BASALT_LINEAGE_POLICY = "'+POLICY+'";\nexport const BASALT_PROVIDER_POLICY = Object.freeze({',1),
 ('export type BasaltExperimentalDeclaration = Readonly<{','export type BasaltExperimentalDeclaration = Readonly<{\n  lineagePolicy: typeof BASALT_LINEAGE_POLICY;',1),
 ('export type BasaltConditionalCandidate = Readonly<{','export type BasaltConditionalCandidate = Readonly<{\n  lineagePolicy: typeof BASALT_LINEAGE_POLICY;',1),
 ('export type BasaltProviderResult = Readonly<{','export type BasaltProviderResult = Readonly<{\n  lineagePolicy: typeof BASALT_LINEAGE_POLICY;',1),
 ('  const declaration = Object.freeze({ profileId: declarationInput.profileId,','  const declaration = Object.freeze({ lineagePolicy: declarationInput.lineagePolicy, profileId: declarationInput.profileId,',1),
 ('  for (const key of ["sourceClock", "clockEpoch", "frameEpoch", "worldEpoch"] as const) text(owner[key]);','  if (declaration.lineagePolicy !== BASALT_LINEAGE_POLICY) throw Error("explicit-rolling-lineage-policy-required");\n  for (const key of ["sourceClock", "clockEpoch", "frameEpoch", "worldEpoch"] as const) text(owner[key]);',1),
 ('  let previous = new Set<string>(), chain = new Set<string>(), streak = 0, lastCapture: string | null = null;','  let matureWindow: Array<Set<string>> = [], streak = 0, lastCapture: string | null = null;',1),
 ('return Object.freeze({ state, reason, candidate, resetRequired:','return Object.freeze({ lineagePolicy: BASALT_LINEAGE_POLICY, state, reason, candidate, resetRequired:',1),
 ('previous.clear(); chain.clear(); streak = 0;','matureWindow = []; streak = 0;',2),
 ('''      const continuous = new Set([...mature].filter(key => previous.has(key)));
      previous = mature;
      chain = streak === 0 ? continuous : new Set([...chain].filter(key => mature.has(key)));
      // A stereo observation of one LMDB landmark is not two landmarks.
      const continuousLandmarks = new Set([...chain].map(key => key.slice(key.indexOf(":") + 1))).size;
      if (continuousLandmarks < BASALT_PROVIDER_POLICY.minimumContinuousLandmarks) { streak = 0; chain.clear(); return everConditional ? lose("current-landmark-lineage-lost") : (last = result("waiting", "awaiting-continuous-existing-landmarks")); }
      streak = Math.min(streak + 1, BASALT_PROVIDER_POLICY.consecutiveSupportedEmissions);''',
 '''      matureWindow.push(mature);
      if (matureWindow.length > BASALT_PROVIDER_POLICY.consecutiveSupportedEmissions + 1) matureWindow.shift();
      let chain = new Set(matureWindow[0]);
      for (const set of matureWindow.slice(1)) chain = new Set([...chain].filter(key => set.has(key)));
      // Eight exact landmark-host identities must span EVERY one of three
      // transitions (four emissions); pairwise counts alone cannot qualify.
      const continuousLandmarks = new Set([...chain].map(key => key.slice(key.indexOf(":") + 1))).size;
      if (continuousLandmarks < BASALT_PROVIDER_POLICY.minimumContinuousLandmarks) {
        matureWindow = [mature]; streak = 0;
        return everConditional ? lose("current-landmark-lineage-lost") : (last = result("waiting", "awaiting-continuous-existing-landmarks"));
      }
      streak = Math.min(matureWindow.length - 1, BASALT_PROVIDER_POLICY.consecutiveSupportedEmissions);''',1),
 ('      const candidate: BasaltConditionalCandidate = Object.freeze({','      const candidate: BasaltConditionalCandidate = Object.freeze({\n        lineagePolicy: BASALT_LINEAGE_POLICY,',1)]
 out=raw
 for a,b,n in edits:out=replace(out,a,b,n)
 restored=out
 for a,b,n in reversed(edits):restored=replace(restored,b,a,n)
 if restored!=raw:raise ValueError('rolling-policy-reconstruction')
 return out

def main():
 authority=json.loads((BASE/'lifecycle/runtime-plan.json').read_text());pin=authority['provider'];source=Path(pin['path'])
 if sha(source)!=pin['sha256']:raise ValueError('sealed-original-lifecycle-provider')
 raw=source.read_text();out=derive(raw);(HERE/'provider.ts').write_text(out)
 (HERE/'provider.patch').write_text(''.join(difflib.unified_diff(raw.splitlines(True),out.splitlines(True),fromfile='sealed-659-lifecycle-provider',tofile=POLICY)))
 (HERE/'source-proof.json').write_text(json.dumps({'policy':POLICY,'base_provider':pin,'new_provider_sha256':sha(HERE/'provider.ts'),'exact_reverse_reconstruction':True,'new_module':False,'module_sha256':authority['runtime']['module']['sha256'],'unchanged_positive_gates':[30,30,.05,8,3],'max_mature_sets':4,'bounded_max_keys_per_set':4096,'clock_gap_fatal_unchanged':True,'eligible_window_loss_sticky':True,'old163_candidate_result_reinterpreted':False},indent=2)+'\n')
if __name__=='__main__':main()
