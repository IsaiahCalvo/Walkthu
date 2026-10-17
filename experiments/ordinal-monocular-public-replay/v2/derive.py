"""ADDITIVE source port of the actual34-control backend. No numerical execution."""
import hashlib,json,pathlib,subprocess
H=pathlib.Path(__file__).resolve().parent;OLD=H.parent;COMMIT='4bdcf1d7';PROOF_COMMIT='07bc2f44'
FILES=['ordinal-monocular-vo/contract.mjs','ordinal-monocular-vo/linalg.mjs','ordinal-monocular-vo/LICENSE','ordinal-monocular-vo/vendor/jsfeat-linalg.cjs','ordinal-monocular-vo/vendor/JSFEAT-LICENSE','ordinal-monocular-vo/vendor/derivation.json','ordinal-monocular-vo-v2/initializer.mjs','ordinal-monocular-vo-v2/linalg.mjs','ordinal-monocular-tracking-v2/tracker.mjs','ordinal-monocular-tracking-v2/pnp.mjs','ordinal-monocular-tracking-v2/linalg12.mjs','ordinal-monocular-tracking-v2/covariance-rank.mjs','ordinal-monocular-tracking-v2/LICENSE']
EDITS=[("'walkthu-declared-ordinal-camera-model/v1'","'walkthu-provided-virtual-pinhole-model/v1'"),("'explicit-developer-intrinsics-not-measured'","'provided-ds-derived-virtual-camera-not-phone'"),("'declared-zero-unmeasured'","'rectified-projection-model-zero'"),("'unsupported-declared-model'","'unsupported-provided-virtual-model'")]
sha=lambda b:hashlib.sha256(b).hexdigest()
def main():
 full=subprocess.check_output(['git','rev-parse',COMMIT],cwd=H,text=True).strip();proof=[]
 for name in FILES:
  original=subprocess.check_output(['git','show',COMMIT+':experiments/'+name],cwd=H);text=original.decode();edits=[]
  if name=='ordinal-monocular-vo/contract.mjs':
   for before,after in EDITS:
    assert text.count(before)==1 and after not in text,'literal-occurrence';text=text.replace(before,after);edits.append({'before':before,'after':after})
  body=text.encode();p=H/'backend'/name;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(body)
  for edit in reversed(edits):text=text.replace(edit['after'],edit['before'])
  assert text.encode()==original,'reverse-original-current34'
  proof.append({'path':str(p.relative_to(H)),'original_git_path':'experiments/'+name,'original_commit':full,'original_sha256':sha(original),'derived_sha256':sha(body),'bytes':len(body),'edits':edits,'reverse_exact':True,'numerical_body_changed_by_public_port':False})
 for name in ['adapter.mjs','driver.mjs','adapter.test.mjs']:
  body=(OLD/name).read_bytes();original_public=subprocess.check_output(['git','show','96c33b59:experiments/ordinal-monocular-public-replay/'+name],cwd=H);assert body==original_public,'old-public-body-immutable';(H/name).write_bytes(body)
  proof.append({'path':name,'original_public_path':'../'+name,'original_public_source_commit':'96c33b59','original_sha256':sha(body),'derived_sha256':sha(body),'bytes':len(body),'edits':[],'reverse_exact':True,'numerical_body_changed_by_public_port':False})
 # External actual34 proof is metadata, never synthetic inputs or truth vectors.
 for name in ['summary.json','worker.json','tool-observed-terminal.json']:
  p=H/'prerequisites/pnp34'/name;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(subprocess.check_output(['git','show',PROOF_COMMIT+':experiments/ordinal-monocular-tracking-v2-checks/results/actual-v1/'+name],cwd=H))
 (H/'derivation.json').write_text(json.dumps({'schema':'ordinal-public-current34-rebind-derivation/v2','source_commit':full,'actual34_proof_commit':PROOF_COMMIT,'old_public_source':'96c33b59','old_public_plan_sha256':'36d043bcd6b3a89b502506b2c8d6840aea14864773beff93c1b96c97107cd9e0','scope':'Additive current34 rank-preflight backend. Public port changes ONLY four model-admission literals; all current34 numerical/threshold/lifecycle/import/vendor bytes exact. Old failed27 binding and13controls unchanged.','files':proof},indent=2,sort_keys=True)+'\n')
 print(json.dumps({'backend_files':13,'byte_exact_public_binding_copies':3,'numerical_execution':False}))
if __name__=='__main__':main()
