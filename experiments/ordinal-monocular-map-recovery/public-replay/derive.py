"""MIT. Source-only public-model namespace; exact inverse, no module/image/solver execution."""
import hashlib,json,pathlib,posixpath,re,subprocess
HERE=pathlib.Path(__file__).resolve().parent
REF='7474ee88'
EDITS=[("'walkthu-declared-ordinal-camera-model/v1'","'walkthu-provided-virtual-pinhole-model/v1'"),
 ("'explicit-developer-intrinsics-not-measured'","'provided-ds-derived-virtual-camera-not-phone'"),
 ("'declared-zero-unmeasured'","'rectified-projection-model-zero'"),
 ("'unsupported-declared-model'","'unsupported-provided-virtual-model'")]
def sha(b):return hashlib.sha256(b).hexdigest()
def read(p):return subprocess.check_output(['git','show',REF+':'+p],cwd=HERE)
def main():
 ref=subprocess.check_output(['git','rev-parse',REF],cwd=HERE,text=True).strip()
 proof=json.loads(read('experiments/ordinal-monocular-map-recovery/evidence/attempt1/proof.json'))
 if proof['status']!='pass' or proof['child_returncode']!=0:raise ValueError('actual21-proof-required')
 pins=proof['inputs'];queue=['experiments/ordinal-monocular-streaming-tracking/tracker.mjs'];runtime={}
 while queue:
  path=queue.pop()
  if path in runtime:continue
  body=read(path)
  if len(body)>262144 or pins[path]['sha256']!=sha(body) or pins[path]['bytes']!=len(body):raise ValueError('actual21-source-pin')
  runtime[path]=body
  for value in re.findall(r'(?:from\s*|import\s*)[\'\"](\.[^\'\"]+)[\'\"]',body.decode()):
   target=posixpath.normpath(posixpath.join(posixpath.dirname(path),value))
   if not target.startswith('experiments/') or not target.endswith(('.mjs','.js','.cjs')):raise ValueError('closed-relative-runtime-source')
   queue.append(target)
 entries=[]
 for path,body in sorted(runtime.items()):
  text=body.decode();edits=[]
  if path=='experiments/ordinal-monocular-streaming-bootstrap/frame-owner.mjs':
   for before,after in EDITS:
    count=text.count(before)
    if count!=1 or after in text:raise ValueError('single-exact-model-literal')
    text=text.replace(before,after);edits.append({'before':before,'after':after,'count':count})
  derived=text.encode();reverse=text
  for e in reversed(edits):reverse=reverse.replace(e['after'],e['before'])
  if reverse.encode()!=body:raise ValueError('exact-inverse')
  dst=HERE/'backend'/path.removeprefix('experiments/');dst.parent.mkdir(parents=True,exist_ok=True);dst.write_bytes(derived)
  entries.append({'path':str(dst.relative_to(HERE)),'original_path':path,'bytes':len(derived),'original_sha256':sha(body),'derived_sha256':sha(derived),'edits':edits,'reverse_exact':True})
 extras=['experiments/visual-descriptor-recovery/vendor-orb/JSFEAT-LICENSE','experiments/visual-descriptor-recovery/vendor-orb/OPENCV-ORB-NOTICE.txt','experiments/visual-descriptor-recovery/vendor-orb/sources.json','experiments/visual-descriptor-recovery/vendor-orb/jsfeat_orb.js.txt','experiments/visual-features/vendor/JSFEAT-LICENSE','experiments/visual-features/vendor/OPENCV-LK-NOTICE.txt','experiments/ordinal-monocular-vo/vendor/JSFEAT-LICENSE']
 for path in extras:
  body=read(path);dst=HERE/'backend'/path.removeprefix('experiments/');dst.parent.mkdir(parents=True,exist_ok=True);dst.write_bytes(body)
  entries.append({'path':str(dst.relative_to(HERE)),'original_path':path,'bytes':len(body),'original_sha256':sha(body),'derived_sha256':sha(body),'edits':[],'reverse_exact':True})
 (HERE/'derivation.json').write_text(json.dumps({'schema':'walkthu-old-map-recovery-public-model-derivation/v1','original_commit':ref,'actual21_proof_sha256':sha(read('experiments/ordinal-monocular-map-recovery/evidence/attempt1/proof.json')),'runtime_files':len(runtime),'only_four_public_model_literals_changed':True,'entries':entries},indent=2)+'\n')
 print(json.dumps({'runtime_files':len(runtime),'metadata_files':len(extras),'numerical_or_image_execution':False}))
if __name__=='__main__':main()
