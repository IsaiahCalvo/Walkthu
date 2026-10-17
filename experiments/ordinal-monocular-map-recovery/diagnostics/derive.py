"""MIT. Source-only telemetry and explicit negative intervention; no threshold changes."""
import hashlib,json,pathlib,subprocess
HERE=pathlib.Path(__file__).resolve().parent
REF='1e1a9988';PREFIX='experiments/ordinal-monocular-map-recovery/public-replay/'
def sha(b):return hashlib.sha256(b).hexdigest()
def git(path):return subprocess.check_output(['git','show',REF+':'+path],cwd=HERE)
def main():
 old=json.loads(git(PREFIX+'derivation.json'));entries=[]
 for e in old['entries']:
  path=e['path'];body=git(PREFIX+path);text=body.decode();edits=[]
  if path.endswith('/visual-descriptor-recovery/matcher.mjs'):
   before='export function matchBinaryDescriptors(leftInput, rightInput) {'
   after='function ordinaryMatch(leftInput, rightInput) {'
   if text.count(before)!=1:raise ValueError('matcher-single-function')
   text=text.replace(before,after);edits.append({'before':before,'after':after,'count':1})
   addition=(HERE/'matcher-telemetry.txt').read_text();text+=addition
  elif path.endswith('/ordinal-monocular-map-recovery/owner.mjs'):
   addition=''
   pairs=[
    ("import { matchBinaryDescriptors } from '../visual-descriptor-recovery/matcher.mjs';","import { matchBinaryDescriptors, getLastDescriptorDiagnostics } from '../visual-descriptor-recovery/matcher.mjs';"),
    ('let lastSource = null, attempts = 0;','let lastSource = null, attempts = 0, descriptorDiagnostics = null;'),
    ('sourceCurrent: current, lastConsumedSource: lastSource, pose: null,','sourceCurrent: current, lastConsumedSource: lastSource, pose: null,\n    descriptorDiagnostics: current === null ? null : descriptorDiagnostics,'),
    ('let currentSource = null;','let currentSource = null; descriptorDiagnostics = null;'),
    ('const descriptors = extraction?.descriptors ?? [];','const descriptors = extraction?.descriptors ?? [];\n        descriptorDiagnostics = { inputFeatures: frame.features.length, descriptors: descriptors.length,\n          extractionState: extraction?.state ?? null, rejected: {}, matches: [] };\n        for (const rejection of extraction?.rejected ?? []) descriptorDiagnostics.rejected[rejection.reason] =\n          (descriptorDiagnostics.rejected[rejection.reason] ?? 0) + 1;'),
    ('const candidates = matchBinaryDescriptors(a.descriptors, descriptors);','const candidates = matchBinaryDescriptors(a.descriptors, descriptors);\n            descriptorDiagnostics.matches.push(getLastDescriptorDiagnostics());')]
   for before,after in pairs:
    if text.count(before)!=1:raise ValueError('owner-exact-telemetry-anchor')
    text=text.replace(before,after);edits.append({'before':before,'after':after,'count':1})
  else:addition=''
  inverse=text[:-len(addition)] if addition else text
  for e2 in reversed(edits):inverse=inverse.replace(e2['after'],e2['before'])
  if inverse.encode()!=body:raise ValueError('exact-source-inverse')
  dst=HERE/path;dst.parent.mkdir(parents=True,exist_ok=True);dst.write_text(text)
  entries.append({'path':path,'original_git_path':PREFIX+path,'original_sha256':sha(body),'derived_sha256':sha(text.encode()),'edits':edits,'append_bytes':len(addition.encode()),'exact_inverse':True})
 (HERE/'derivation.json').write_text(json.dumps({'schema':'walkthu-old-map-descriptor-telemetry-derivation/v1','reference_commit':REF,'source_derivation':old,'entries':entries,'numerical_threshold_changes':False,'new_map_pose_seed_or_feature_ID_inputs':False},indent=2)+'\n')
 print(json.dumps({'derived_files':len(entries),'source_only':True}))
if __name__=='__main__':main()
