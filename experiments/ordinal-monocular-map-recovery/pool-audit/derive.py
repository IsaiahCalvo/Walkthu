"""MIT. Audit only, not pooled pose implementation. Existing numerical bodies remain exact."""
import pathlib,json,hashlib,subprocess
HERE=pathlib.Path(__file__).resolve().parent;REF='cbc35711';PREFIX='experiments/ordinal-monocular-map-recovery/diagnostics/'
def sha(b):return hashlib.sha256(b).hexdigest()
def read(p):return subprocess.check_output(['git','show',REF+':'+p],cwd=HERE)
def main():
 old=json.loads(read(PREFIX+'derivation.json'));entries=[]
 for e in old['entries']:
  body=read(PREFIX+e['path']);text=body.decode();edits=[]
  if e['path'].endswith('/ordinal-monocular-map-recovery/owner.mjs'):
   edits=[("import { matchBinaryDescriptors, getLastDescriptorDiagnostics }", "import { summarizeDistinctLandmarkSupport } from './pool-support.mjs';\nimport { matchBinaryDescriptors, getLastDescriptorDiagnostics }"),
    ('const descriptors = extraction?.descriptors ?? [];','const descriptors = extraction?.descriptors ?? [];\n        const pooledViews = [];'),
    ('descriptorDiagnostics.matches.push(getLastDescriptorDiagnostics());','descriptorDiagnostics.matches.push(getLastDescriptorDiagnostics());\n            pooledViews.push(candidates.candidates);'),
    ('// Multiple plausible keyframes require agreeing poses;', 'descriptorDiagnostics.pooledCandidateSupport = summarizeDistinctLandmarkSupport(pooledViews);\n          // Multiple plausible keyframes require agreeing poses;')]
   for before,after in edits:
    if text.count(before)!=1:raise ValueError('exact-audit-source-anchor')
    text=text.replace(before,after)
  inverse=text
  for before,after in reversed(edits):inverse=inverse.replace(after,before)
  if inverse.encode()!=body:raise ValueError('exact-audit-inverse')
  p=HERE/e['path'];p.parent.mkdir(parents=True,exist_ok=True);p.write_text(text)
  entries.append({'path':e['path'],'original_git_path':PREFIX+e['path'],'original_sha256':sha(body),'derived_sha256':sha(text.encode()),'edits':[{'before':a,'after':b}for a,b in edits],'exact_inverse':True})
 extra=HERE/'backend/ordinal-monocular-map-recovery/pool-support.mjs';extra.write_bytes((HERE/'pool-support.mjs').read_bytes())
 (HERE/'derivation.json').write_text(json.dumps({'schema':'walkthu-readonly-distinct-landmark-pool-audit/v1','reference_commit':REF,'entries':entries,'new_helper_sha256':sha(extra.read_bytes()),'pooledPoseImplemented':False,'thresholdChanges':False},indent=2)+'\n')
 print(json.dumps({'copied_files':len(entries),'new_audit_helper':1,'pooled_pose_implementation':False}))
if __name__=='__main__':main()
