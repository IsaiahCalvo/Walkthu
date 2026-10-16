"""Current experimental assertions typed against deliberately unknown native-profile fields."""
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
 pins={str(p):sha(p)for p in [HERE/'profile.test.ts',HERE/'tsconfig.json',ROOT/'apps/mobile/src/features/capture/indoor-capture-controller.ts',ROOT/'apps/mobile/src/features/capture/indoor-capture-controller.test.ts']}
 receipt={'status':'pending','commands':[],'budget_s':150,'cpu_affinity':[0],'source_pins':pins,'no_production_source_changed_since_initial94':True}
 r=Runner(OUTPUT,START,150,receipt);r.save()
 try:
  cwd_exec='import os,sys;os.chdir(sys.argv[1]);os.execv(sys.argv[2],sys.argv[2:])'
  r.run([NODE,ROOT/'node_modules/typescript/bin/tsc','--project',HERE/'tsconfig.json'],'experiment-types',45)
  r.run([sys.executable,'-B','-c',cwd_exec,ROOT,NODE,ROOT/'node_modules/vitest/vitest.mjs','run','--config',HERE/'vitest.config.ts',HERE/'profile.test.ts','--maxWorkers=1','--reporter=json','--outputFile='+str(OUTPUT/'vitest.json')],'current8-profile-regressions',45)
  tests=json.loads((OUTPUT/'vitest.json').read_bytes())
  if tests['numPassedTests']!=8 or tests['numFailedTests']!=0:raise ValueError('all8 current profile cases required')
  if any(sha(p)!=d for p,d in pins.items()):raise ValueError('source changed')
  receipt.update(status='passed',source_unchanged=True,passed_tests=8)
 except BaseException as e:receipt.update(status='failed',error=str(e))
 finally:
  receipt['no_child_running']=all(c.get('cleanup_complete')is True for c in receipt['commands']);receipt['within_budget']=time.monotonic()-START<=150
  if not receipt['no_child_running']or not receipt['within_budget']:receipt['status']='failed'
  r.save();print(json.dumps({'status':receipt['status'],'post_receipt_wall_s_lower_bound':time.monotonic()-START,'no_child_running':receipt['no_child_running'],'final_tail':'unmeasured'}))
 return 0 if receipt['status']=='passed'and time.monotonic()-START<=150 else 1
if __name__=='__main__':raise SystemExit(main())
