"""MIT. Mechanical negative-only stage derived from the guarded historical controller."""
from pathlib import Path
import hashlib,json
HERE=Path(__file__).resolve().parent
PARENT=HERE.parent

def replace(source,old,new):
 if source.count(old)!=1:raise ValueError('exact-mechanical-source-anchor')
 return source.replace(old,new)
def generate_stage():
 source=(PARENT/'stage.py').read_text()
 edits=[('from resources import snapshot,admit,no_new_oom,watch_guard',"sys.path.insert(0,str(Path(__file__).resolve().parent.parent))\nfrom resources import snapshot,admit,no_new_oom,watch_guard"),('ROOT=HERE.parent.parent','ROOT=HERE.parents[2]'),("choices=['controls','assets','browser']","choices=['controls','browser']"),("cli.add_argument('--assets-sha256');a=cli.parse_args()","cli.add_argument('--assets-sha256');cli.add_argument('--controls-receipt');cli.add_argument('--controls-sha256');a=cli.parse_args()"),("'browser':600","'browser':120"),("'expectedTransactions':305","'expectedTransactions':3"),("{'nominal':201,'prefix':101,'empty':1,'frozen':2}","{'empty':1,'frozen':2}"),("planFile=HERE/'plan.json'","planFile=HERE/'plan.json'"),("if manifest.get('planSha256')!=a.plan_sha256", "if str(Path(a.assets_manifest).resolve())!=str(Path(plan['assetsManifest']['path']).resolve())or a.assets_sha256!=plan['assetsManifest']['sha256']:raise ValueError('same-sealed-public-artifacts-required')\n   if not a.controls_receipt or not a.controls_sha256 or sha(a.controls_receipt)!=a.controls_sha256:raise ValueError('new-negative-controls-required')\n   controls=json.loads(Path(a.controls_receipt).read_text())\n   if controls.get('status')!='passed'or controls.get('expected_controls')!=5 or controls.get('all_controls_passed')is not True or controls.get('plan_sha256')!=a.plan_sha256 or controls.get('postGuard')is not True or controls.get('cleanup')!={'remaining_owned':[],'group_absent':True}:raise ValueError('actual-passed-current-negative-controls-required')\n   r['controlsReceipt']={'path':a.controls_receipt,'sha256':a.controls_sha256}\n   if manifest.get('planSha256')!=plan['assetSourcePlanSha256']"),("['client.test.mjs','profile.test.mjs','runtime.test.mjs','bridge.test.mjs','lifecycle.test.mjs','resources.test.mjs']", "['pulse.test.cjs','selection.test.cjs']"),("570 if a.action=='browser'", "90 if a.action=='browser'"),("r['expected_controls']=19", "r['expected_controls']=5"),("'# tests 19\\n','# pass 19\\n'", "'# tests 5\\n','# pass 5\\n'"),("all19-control-denominators", "all5-control-denominators")]
 edits += [
  ('os.sched_setaffinity(0,{2})','os.sched_setaffinity(0,{3})'),
  ('from resources import snapshot,admit,no_new_oom,watch_guard','from resources import snapshot,admit,no_new_oom,watch_guard,accounted,ANON_LIMIT'),
  ("if a.action=='controls':command=[node,'--test'","if a.action=='controls':command=[node,'--max-old-space-size=384','--test'"),
  ("  verify();r['initialDisk']=disk();r['preGuard']=True\n  if a.action=='browser':\n   baselineMemory=snapshot();r['initialCgroup']=baselineMemory;r['resourceAdmission']=admit(baselineMemory)","  baselineMemory=snapshot();r['initialCgroup']=baselineMemory\n  if a.action=='browser':r['resourceAdmission']=admit(baselineMemory)\n  else:\n   no_new_oom(baselineMemory,baselineMemory)\n   if accounted(baselineMemory)+384*1024**2>ANON_LIMIT:raise ValueError('controls-memory-projection')\n   r['resourceAdmission']={'nodeHeapMiB':384,'projectedBytes':384*1024**2,'accountedBytes':accounted(baselineMemory),'limitBytes':ANON_LIMIT,'scope':'shared cgroup; no isolated reservation'}\n  verify();r['initialDisk']=disk();r['preGuard']=True\n  no_new_oom(baselineMemory,snapshot())"),
  ("    if a.action=='browser':\n     def watch():","    if a.action in ['controls','browser']:\n     def watch():"),
  ("'rootVerificationCpus':[1,4],'nativeMetadataCpus':[0],'cheapWrapperCpus':[3]","'rootVerificationCpus':[1,4],'guestCpus':[0],'thisStageCpu':3,'otherSharedCpus':'not isolated'")
 ]
 # No-op planFile anchor intentionally excluded from the delta proof.
 edits=[(a,b)for a,b in edits if a!=b]
 for a,b in edits:source=replace(source,a,b)
 return source,edits

def main():
 source,edits=generate_stage();(HERE/'stage.py').write_text(source)
 (HERE/'stage-delta.json').write_text(json.dumps({'base':str(PARENT/'stage.py'),'baseSha256':hashlib.sha256((PARENT/'stage.py').read_bytes()).hexdigest(),'generatedSha256':hashlib.sha256(source.encode()).hexdigest(),'exactSubstitutions':[{'before':a,'after':b}for a,b in edits],'algorithmsAndModulesChanged':False},indent=2)+'\n')
if __name__=='__main__':main()
