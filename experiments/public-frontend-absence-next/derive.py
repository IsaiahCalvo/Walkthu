"""Source-only driver observer derivation. Never import the generated JS module."""
import hashlib
import json
from pathlib import Path
import re
import sys

source = Path('/workspace/scratch/ordinal-monocular-public320-source/experiments/ordinal-monocular-public-replay/streaming320/long601/driver.mjs')
expected = '0b185eaccd7f1f86b7729bfd3878c0aeb6d70c4f9959a7c9c03075a3fa7597b1'
body = source.read_text()
assert hashlib.sha256(body.encode()).hexdigest() == expected
here = Path(__file__).resolve().parent
out = Path(sys.argv[1])
assert out.is_absolute() and not out.exists()
out.mkdir()
replacements = []
# Static driver imports alone become absolute so relocation preserves resolution.
for specifier in re.findall(r"^import .*? from '([^']+)';$", body, re.MULTILINE):
    if specifier.startswith('.'):
        before = "'" + specifier + "'"
        after = "'" + (source.parent / specifier).resolve().as_uri() + "'"
        assert body.count(before) == 1
        body = body.replace(before, after)
        replacements.append([before, after])
original_adapter = "const {FeatureObservationAdapter}=await import(pathToFileURL(plan.observation_adapter_path).href);\n"
observed_adapter = "const {FeatureObservationAdapter:OriginalFeatureObservationAdapter}=await import(pathToFileURL(plan.observation_adapter_path).href);\nclass FeatureObservationAdapter extends OriginalFeatureObservationAdapter {\n accept(input){const result=super.accept(input);observeAdapter(result);return result;}\n}\n"
frontend_point = '   received=null;const delivered=port.deliver(feature,'
frontend_hook = '   observeFrontend(c.name,i,feature);\n'
assert body.count(original_adapter) == 1 and body.count(frontend_point) == 1
body = body.replace(original_adapter, observed_adapter).replace(frontend_point, frontend_hook + frontend_point)
observer_import = "import {observeFrontend,observeAdapter} from '" + (here / 'observer.mjs').as_uri() + "';\n"
body = observer_import + body
restored = body.removeprefix(observer_import).replace(observed_adapter, original_adapter).replace(frontend_hook, '')
for before, after in reversed(replacements):
    restored = restored.replace(after, before)
assert restored == source.read_text()
(out / 'driver.mjs').write_text(body)
proof = {'schema': 'walkthu-public-frontend-observer-source-derivation/v1',
         'originalDriverSha256': expected, 'derivedDriverSha256': hashlib.sha256(body.encode()).hexdigest(),
         'observerSha256': hashlib.sha256((here / 'observer.mjs').read_bytes()).hexdigest(),
         'exactInverse': True, 'numericalChanges': False,
         'changes': ['absolute aliases for original relative static imports', 'observe actual frontend result before local port flattening', 'subclass delegates actual adapter accept once and returns its same result after metadata observation'],
         'inputPixelsTracksIdsCoordinatesClocksAndOriginalJournalUnchangedBySource': True,
         'noOriginalArithmeticBranchStateOrThresholdChanges': True,
         'scope': 'source inverse proof only; syntax/runtime/public-input output parity UNRUN',
         'diagnosticSideEffects': 'bounded synchronous count/reason journal; any diagnostic error aborts qualification, never supplies authority',
         'generatedModuleImported': False, 'imagesRead': False, 'estimatorExecuted': False}
(out / 'source-derivation.json').write_text(json.dumps(proof, indent=2) + '\n')
print(json.dumps(proof))
