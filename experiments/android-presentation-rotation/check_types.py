"""Focused continuation after binding existing mobile workspace dependencies; no test repetition."""
import time
START=time.monotonic()
import os,sys,json,hashlib
from pathlib import Path
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[1]
sys.path.insert(0,str(ROOT/'experiments/basalt-geometric-residual-observer/negative-replay'))
from owned_runner import Runner
OUTPUT=Path(sys.argv[1]);NODE=Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node')
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def main():
 os.sched_setaffinity(0,{0});OUTPUT.mkdir(exist_ok=False)
 initial=json.loads(Path('/tmp/walkthu-presentation-rotation-checks-v1/receipt.json').read_bytes())
 receipt={'status':'pending','commands':[],'budget_s':120,'cpu_affinity':[0],'shared_host_contention':True,'prior_failed_receipt_sha256':sha('/tmp/walkthu-presentation-rotation-checks-v1/receipt.json'),'source_pins':initial['source_pins'],'workspace_dependency_bindings':{'node_modules':str((ROOT/'node_modules').resolve()),'apps/mobile/node_modules':str((ROOT/'apps/mobile/node_modules').resolve())},'no_repeated_unit_tests':True}
 runner=Runner(OUTPUT,START,120,receipt);runner.save()
 def verify():
  for p,d in receipt['source_pins'].items():
   if sha(p)!=d:raise ValueError('tested source changed:'+p)
 try:
  verify();cwd_exec='import os,sys;os.chdir(sys.argv[1]);os.execv(sys.argv[2],sys.argv[2:])'
  runner.run([sys.executable,'-B','-c',cwd_exec,ROOT/'apps/mobile',NODE,ROOT/'node_modules/typescript/bin/tsc','--noEmit'],'full-mobile-types',45)
  runner.run([sys.executable,'-B','-c',cwd_exec,ROOT/'apps/mobile',NODE,ROOT/'node_modules/eslint/bin/eslint.js',ROOT/'apps/mobile/src/features/capture/indoor-capture-controller.ts',ROOT/'apps/mobile/src/features/capture/indoor-capture-controller.test.ts'],'scoped-lint',30)
  verify();receipt.update(status='passed',sources_unchanged=True)
 except BaseException as e:receipt.update(status='failed',error=type(e).__name__+': '+str(e))
 finally:
  receipt['no_child_running']=all(c.get('cleanup_complete') is True for c in receipt['commands']);receipt['within_budget']=time.monotonic()-START<=120
  if not receipt['no_child_running'] or not receipt['within_budget']:receipt['status']='failed'
  runner.save();print(json.dumps({'status':receipt['status'],'post_receipt_wall_s_lower_bound':time.monotonic()-START,'no_child_running':receipt['no_child_running'],'final_tail':'unmeasured'}))
 return 0 if receipt['status']=='passed' and time.monotonic()-START<=120 else 1
if __name__=='__main__':raise SystemExit(main())
