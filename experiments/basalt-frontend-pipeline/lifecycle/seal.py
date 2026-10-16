"""MIT. New current artifact authority only after complete versioned build/control closure."""
import argparse,hashlib,json
from pathlib import Path
HERE=Path(__file__).resolve().parent
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def main():
 cli=argparse.ArgumentParser();cli.add_argument('--build-receipt',required=True);cli.add_argument('--build-sha256',required=True);args=cli.parse_args()
 p=Path(args.build_receipt)
 if sha(p)!=args.build_sha256:raise ValueError('exact-build-receipt')
 build=json.loads(p.read_text());plan=json.loads((HERE/'plan.json').read_text())
 if build.get('status')!='completed-lifecycle-build' or not build.get('pre_guard_passed')or not build.get('post_guard_passed')or build.get('remaining_owned')or build.get('plan_sha256')!=sha(HERE/'plan.json')or build.get('authored_actual_check',{}).get('passed')is not True:raise ValueError('complete-actual-lifecycle-build-required')
 def pin(path):return{'path':str(path),'realpath':str(path.resolve()),'bytes':path.stat().st_size,'sha256':sha(path)}
 for v in plan['sources']:
  if sha(v['path'])!=v['sha256']:raise ValueError('frozen-method-changed')
 for artifact in build['artifacts'].values():
  if pin(Path(artifact['path']))!=artifact:raise ValueError('actual-artifact-changed')
 plan['sources'].extend([pin(p),pin(HERE/'plan.json')])
 plan['runtime']['module']=build['artifacts']['reactor.wasm'];plan['runtime']['host']=build['artifacts']['host-binary.js'];plan['provider']=build['artifacts']['provider.ts'];plan['sources'].append(plan['provider'])
 plan['lifecycleArtifact']={'contract':plan['contract'],'moduleSha256':plan['runtime']['module']['sha256'],'new_lifecycle_semantics':True,'unchanged_positive_gates':plan['positive_gates'],'original9224_history_preserved':True}
 plan['backend_build_receipt_sha256']=args.build_sha256
 (HERE/'runtime-plan.json').write_text(json.dumps(plan,indent=2)+'\n');print(sha(HERE/'runtime-plan.json'))
if __name__=='__main__':main()
