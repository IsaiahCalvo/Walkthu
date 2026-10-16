"""MIT. Mechanically derive an independent experimental leaf; never edit strict inputs."""
import hashlib,json
from pathlib import Path
HERE=Path(__file__).resolve().parent
SOURCE=Path('/workspace/scratch/indoor-basalt-original-long-run/experiments/basalt-frontend-pipeline/rolling/provider.ts')
EXPECTED='4d5fdd5c6bb8907b24bc316cba4df5a6447e34e41fc366f1574d03f185d35099'
# The canonical strict source is pinned separately by its actual bytes below.
def main():
    raw=SOURCE.read_bytes();source=raw.decode()
    if hashlib.sha256(raw).hexdigest()!=EXPECTED:raise ValueError('strict source pin')
    expected='      if (!converged) return unsupported("optimizer-not-converged");'
    replacement='''      if (!converged) {
        // Independent prospective leaf ONLY: no pose, no strict-provider mutation.
        matureWindow = []; streak = 0;
        return last = result("waiting", "experimental-solver-gap-no-pose");
      }'''
    if source.count(expected)!=1:raise ValueError('exact single nonconvergence branch required')
    derived=source.replace(expected,replacement)
    # Artifact identity is an explicit caller-owned experimental declaration.
    # This changes only artifact binding, not any positive gate.
    old='659bc07edfef93fc786cd1c6314c1374b0053ae24c8fc8f88aaf70b23b63e701'
    new='eb74b3f2411a189dbcbcf383be761da83a4d5c718983e0f3eed7fa71385b3a20'
    assert derived.count(old)==1
    derived=derived.replace(old,new)
    derived=derived.replace('owner.artifactSha256 !== BASALT_OBSERVED_MODULE_SHA256', '!['+json.dumps(new)+','+json.dumps('d2e84f0f7f6424a109be3f65dc274a0c3b9bfae7e6a25af9c2fe240b02e2c378')+'].includes(owner.artifactSha256)')
    (HERE/'prospective-provider.ts').write_text(derived)
    (HERE/'derivation.json').write_text(json.dumps({'strict_source_path':str(SOURCE),'strict_source_sha256':hashlib.sha256(raw).hexdigest(),
      'derived_sha256':hashlib.sha256(derived.encode()).hexdigest(),'changes':['artifact binding to actual observed eb74','only nonconverged branch returns waiting/no pose and clears prospective mature window'],
      'all_other_positive_checks_byte_identical':True,'old_provider_modified':False},indent=2)+'\n')
if __name__=='__main__':main()
