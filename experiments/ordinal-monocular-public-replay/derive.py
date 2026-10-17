"""Source-only reversible public-model admission port; never executes geometry."""
import hashlib,json,pathlib,subprocess
H=pathlib.Path(__file__).resolve().parent
COMMIT='ea12c68c'
FILES=['ordinal-monocular-vo/contract.mjs','ordinal-monocular-vo/linalg.mjs','ordinal-monocular-vo/LICENSE','ordinal-monocular-vo/vendor/jsfeat-linalg.cjs','ordinal-monocular-vo/vendor/JSFEAT-LICENSE','ordinal-monocular-vo/vendor/derivation.json','ordinal-monocular-vo-v2/initializer.mjs','ordinal-monocular-vo-v2/linalg.mjs','ordinal-monocular-tracking/tracker.mjs','ordinal-monocular-tracking/pnp.mjs','ordinal-monocular-tracking/linalg12.mjs','ordinal-monocular-tracking/LICENSE']
EDITS=[("'walkthu-declared-ordinal-camera-model/v1'","'walkthu-provided-virtual-pinhole-model/v1'"),("'explicit-developer-intrinsics-not-measured'","'provided-ds-derived-virtual-camera-not-phone'"),("'declared-zero-unmeasured'","'rectified-projection-model-zero'"),("'unsupported-declared-model'","'unsupported-provided-virtual-model'")]
sha=lambda b:hashlib.sha256(b).hexdigest()
def main():
 proof=[]
 for name in FILES:
  original=subprocess.check_output(['git','show',COMMIT+':experiments/'+name],cwd=H)
  body=original;edits=[]
  if name=='ordinal-monocular-vo/contract.mjs':
   text=body.decode()
   for before,after in EDITS:
    if text.count(before)!=1 or after in text:raise ValueError('exact-literal-derivation')
    text=text.replace(before,after);edits.append({'before':before,'after':after})
   body=text.encode()
  path=H/'backend'/name;path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(body)
  reconstructed=body.decode()
  for edit in reversed(edits):reconstructed=reconstructed.replace(edit['after'],edit['before'])
  if reconstructed.encode()!=original:raise ValueError('exact-reverse-proof')
  proof.append({'path':str(path.relative_to(H)),'original_git_path':'experiments/'+name,'original_commit':subprocess.check_output(['git','rev-parse',COMMIT],cwd=H,text=True).strip(),'original_sha256':sha(original),'derived_sha256':sha(body),'bytes':len(body),'edits':edits,'reverse_exact':True,'numerical_body_changed':False})
 (H/'derivation.json').write_text(json.dumps({'schema':'ordinal-public-model-admission-derivation/v1','scope':'Only four exact model-admission literals differ. Every numerical/threshold/lifecycle/import/vendor byte unchanged; original paths preserved inside new namespace. No runtime qualification.','files':proof},indent=2,sort_keys=True)+'\n')
 print(json.dumps({'derived_files':len(proof),'reverse_exact':True,'numerical_execution':False}))
if __name__=='__main__':main()
