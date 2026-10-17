"""MIT. Exact collector derivation: preserve success parsers; add failed safe sidecar."""
import hashlib,json,pathlib
HERE=pathlib.Path(__file__).resolve().parent
SOURCE=pathlib.Path('/workspace/scratch/indoor-runtime/experiments/native-basalt-android-smoke/v2-direct/dual_collector.py')
raw=SOURCE.read_bytes();text=raw.decode();edits=[
 ('from native_smoke import parse as parse_abi1','from native_smoke import parse as parse_abi1\nfrom failure_observation import failed_instrumentation_observation'),
 ('    ]:\n        try:', '    ]:\n        observed = None\n        try:'),
 ("            result['separate_runtime_scopes'][label] = {'status': 'failed-or-unknown', 'failure_class': type(error).__name__}",
  "            result['separate_runtime_scopes'][label] = {'status': 'failed-or-unknown', 'failure_class': type(error).__name__,\n                'instrumentation_failure': failed_instrumentation_observation(\n                    observed.get('text') if isinstance(observed, dict) else None, label,\n                    observed.get('exit') if isinstance(observed, dict) else None)}")]
for before,after in edits:
 if text.count(before)!=1:raise ValueError('single-literal-collector-edit')
 text=text.replace(before,after)
(HERE/'dual_collector.py').write_text(text)
(HERE/'derivation.json').write_text(json.dumps({'schema':'walkthu-safe-dual-collector-exact-derivation/v1',
 'original':{'path':str(SOURCE),'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()},
 'derived_sha256':hashlib.sha256(text.encode()).hexdigest(),'edits':[{'before':a,'after':b}for a,b in edits],
 'success_parsers_and_runtime_command_order_unchanged':True,'source_or_native_deadline_changed':False,
 'original_failed_APK_and_receipt_unchanged':True},indent=2)+'\n')
