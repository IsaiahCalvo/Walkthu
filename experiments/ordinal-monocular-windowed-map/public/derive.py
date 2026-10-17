"""MIT. Exact four-literal public-model admission; unchanged window/math bodies."""
import pathlib,json,hashlib,subprocess
HERE=pathlib.Path(__file__).resolve().parent;REF='4165e6d6';PREFIX='experiments/ordinal-monocular-windowed-map/'
EDITS=[("'walkthu-declared-ordinal-camera-model/v1'","'walkthu-provided-virtual-pinhole-model/v1'"),("'explicit-developer-intrinsics-not-measured'","'provided-ds-derived-virtual-camera-not-phone'"),("'declared-zero-unmeasured'","'rectified-projection-model-zero'"),("'unsupported-declared-model'","'unsupported-provided-virtual-model'")]
def sha(b):return hashlib.sha256(b).hexdigest()
def read(p):return subprocess.check_output(['git','show',REF+':'+p],cwd=HERE)
def main():
 source=json.loads(read(PREFIX+'derivation.json'));proof=json.loads(read(PREFIX+'controls/proof.json'))
 if proof['status']!='pass':raise ValueError('actual16-required')
 entries=[]
 for e in source['entries']:
  body=read(PREFIX+e['path']);text=body.decode();changes=EDITS if e['path'].endswith('/ordinal-monocular-streaming-bootstrap/frame-owner.mjs')else[]
  if proof['inputs'][PREFIX+e['path']]['sha256']!=sha(body):raise ValueError('actual16-pin')
  for before,after in changes:
   if text.count(before)!=1 or after in text:raise ValueError('exact-single-public-model-literal')
   text=text.replace(before,after)
  reverse=text
  for before,after in reversed(changes):reverse=reverse.replace(after,before)
  if reverse.encode()!=body:raise ValueError('public-exact-inverse')
  dst=HERE/e['path'];dst.parent.mkdir(parents=True,exist_ok=True);dst.write_text(text)
  entries.append({'path':e['path'],'original_git_path':PREFIX+e['path'],'original_sha256':sha(body),'derived_sha256':sha(text.encode()),'edits':[{'before':a,'after':b}for a,b in changes],'reverse_exact':True})
 for p in ['backend/ordinal-monocular-vo/vendor/JSFEAT-LICENSE','backend/visual-features/vendor/JSFEAT-LICENSE','backend/visual-features/vendor/OPENCV-LK-NOTICE.txt','backend/visual-descriptor-recovery/vendor-orb/JSFEAT-LICENSE','backend/visual-descriptor-recovery/vendor-orb/OPENCV-ORB-NOTICE.txt']:
  dst=HERE/p;dst.parent.mkdir(parents=True,exist_ok=True);dst.write_bytes(read(PREFIX+p))
 (HERE/'derivation.json').write_text(json.dumps({'schema':'walkthu-windowed-map-public-model-derivation/v1','actual16_source_commit':REF,'actual16_proof_sha256':sha(read(PREFIX+'controls/proof.json')),'only_four_model_admission_literals_changed':True,'entries':entries},indent=2)+'\n');print(json.dumps({'files':len(entries),'source_only':True}))
if __name__=='__main__':main()
