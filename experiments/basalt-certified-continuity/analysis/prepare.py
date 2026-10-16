"""MIT. Strict comparison leaf differs only in actual externally admitted artifact binding."""
from pathlib import Path
import hashlib,json
HERE=Path(__file__).resolve().parent
SOURCE=Path('/workspace/scratch/indoor-basalt-original-long-run/experiments/basalt-frontend-pipeline/rolling/provider.ts')
raw=SOURCE.read_bytes();expected='4d5fdd5c6bb8907b24bc316cba4df5a6447e34e41fc366f1574d03f185d35099'
if hashlib.sha256(raw).hexdigest()!=expected:raise ValueError('exact-strict-source')
s=raw.decode();changes=[('declarationInput: BasaltExperimentalDeclaration) {','declarationInput: BasaltExperimentalDeclaration, expectedAdmittedModuleSha256: string) {'),('owner.artifactSha256 !== BASALT_OBSERVED_MODULE_SHA256','(!/^[0-9a-f]{64}$/.test(expectedAdmittedModuleSha256) || owner.artifactSha256 !== expectedAdmittedModuleSha256)')]
for before,after in changes:
 if s.count(before)!=1:raise ValueError('exact-derivation-anchor')
 s=s.replace(before,after)
(HERE/'strict-source.ts').write_text(s)
(HERE/'derivation.json').write_text(json.dumps({'source_sha256':expected,'derived_sha256':hashlib.sha256(s.encode()).hexdigest(),'only_changes':'mandatory externally admitted artifact SHA constructor parameter; no gates or solver-gap semantics changed','original_source_modified':False},indent=2)+'\n')
