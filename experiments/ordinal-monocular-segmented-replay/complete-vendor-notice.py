"""MIT. Notice-only completion after the frozen runtime; no solver source changes."""
import hashlib,json,pathlib
HERE=pathlib.Path(__file__).resolve().parent
H=pathlib.Path('/workspace/scratch/indoor-runtime/experiments/ordinal-monocular-public-replay/streaming320/long601')
old=json.loads((H/'plan.json').read_text())
source=pathlib.Path(old['public_backend_path']).parents[1]/'ordinal-monocular-vo/vendor/JSFEAT-LICENSE'
raw=source.read_bytes();held=json.loads((H/'runtime/research64-plan.json').read_text())['inputs'][str(source)]
assert len(raw)==held['bytes']and hashlib.sha256(raw).hexdigest()==held['sha256']
target=HERE/'canonical-backend/ordinal-monocular-vo/vendor/JSFEAT-LICENSE';target.write_bytes(raw)
(HERE/'vendor-notice-completion.json').write_text(json.dumps({'schema':'walkthu-segmented-vendor-notice-completion/v1',
 'source_path':str(source),'target_path':str(target.relative_to(HERE)),'bytes':len(raw),'sha256':held['sha256'],
 'source_audit_finding':'Import-closure derivation copied exact LICENSE/NOTICE names but omitted upstream JSFEAT-LICENSE filename.',
 'correction':'Restore separately named upstream MIT notice verbatim. No executable or numeric source changed.',
 'frozen_actual1810_source_or_proof_rewritten':False,'post_run_notice_only_not_retroactive_runtime_pin':True},indent=2)+'\n')
