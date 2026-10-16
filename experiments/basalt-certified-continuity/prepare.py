"""MIT. Preserve strict positive checks in a separate certificate-gated experimental leaf."""
import hashlib,json
from pathlib import Path
HERE=Path(__file__).resolve().parent
SOURCE=Path('/workspace/scratch/indoor-basalt-original-long-run/experiments/basalt-frontend-pipeline/rolling/provider.ts')
EXPECTED='4d5fdd5c6bb8907b24bc316cba4df5a6447e34e41fc366f1574d03f185d35099'
def main():
 raw=SOURCE.read_bytes()
 if hashlib.sha256(raw).hexdigest()!=EXPECTED:raise ValueError('strict rolling source pin')
 source=raw.decode();text=source
 old='declarationInput: BasaltExperimentalDeclaration) {'
 new='declarationInput: BasaltExperimentalDeclaration, expectedAdmittedModuleSha256: string) {'
 assert text.count(old)==1;text=text.replace(old,new)
 old='owner.artifactSha256 !== BASALT_OBSERVED_MODULE_SHA256'
 new='(!/^[0-9a-f]{64}$/.test(expectedAdmittedModuleSha256) || owner.artifactSha256 !== expectedAdmittedModuleSha256)'
 assert text.count(old)==1;text=text.replace(old,new)
 old='      if (!converged) return unsupported("optimizer-not-converged");'
 new='''      if (!converged) {
        // Only the new outer certificate consumer can admit this no-pose gap.
        matureWindow = []; streak = 0;
        return last = result("waiting", "certificate-gated-optimizer-gap-no-pose");
      }'''
 assert text.count(old)==1;text=text.replace(old,new)
 (HERE/'positive-source.ts').write_text(text)
 (HERE/'derivation.json').write_text(json.dumps({'source_path':str(SOURCE),'source_sha256':EXPECTED,'derived_sha256':hashlib.sha256(text.encode()).hexdigest(),'changes':['require exact externally admitted module SHA rather than historical659 literal','nonconvergence clears only this separate prospective window and returns no-pose waiting'],'all_other_positive_checks_byte_identical':True,'strict_source_or_existing_policy_modified':False},indent=2)+'\n')
if __name__=='__main__':main()
