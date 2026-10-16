"""MIT. Ordinary authored mapping checks only; no actual artifact or data access."""
import time
START=time.monotonic()
import hashlib,json,os,sys,re
from pathlib import Path
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[2]
sys.path.insert(0,str(ROOT/'experiments/basalt-geometric-residual-observer/negative-replay'))
from owned_runner import Runner
NODE=Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node')
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def main():
 out=Path(sys.argv[1]);out.mkdir(exist_ok=False);os.sched_setaffinity(0,{2})
 r={'schema':'walkthu-certified-continuity-analysis-authored-checks-v1','status':'pending','commands':[],'budget_s':180,'cpu_affinity':[2],'shared_host_contention':True,'timing_qualification':False,'actual_producer_or_public_data_read':False,'native_qualified_positions':0}
 helper=ROOT/'experiments/basalt-geometric-residual-observer/negative-replay/owned_runner.py'
 files=[*HERE.glob('*'),*(HERE.parent/p for p in ['policy.ts','positive-source.ts','certificate.ts']),ROOT/'packages/shared/src/indoor/basalt-geometric-quality.ts',ROOT/'packages/shared/src/indoor/basalt-geometric-quality-packet.ts',helper]
 pins={str(p):sha(p)for p in files if p.is_file()};r['source_pins']=pins;runner=Runner(out,START,180,r);runner.save()
 try:
  runner.run([ROOT/'node_modules/.bin/esbuild',HERE/'entry.ts','--bundle','--platform=node','--format=esm','--target=es2017','--outfile='+str(out/'analysis.mjs')],'bundle',15)
  os.environ['CERT_ANALYSIS_BUNDLE']=str(out/'analysis.mjs')
  runner.run([NODE,'--test','--test-reporter=tap',HERE/'controls.mjs'],'authored-controls',45)
  log=(out/'authored-controls.log').read_text()
  if not re.search(r'^# pass 11$',log,re.M)or not re.search(r'^# fail 0$',log,re.M):raise ValueError('all11 mapping controls required')
  runner.run([NODE,ROOT/'node_modules/typescript/bin/tsc','--noEmit','--strict','--skipLibCheck','--module','ESNext','--moduleResolution','Bundler','--target','ES2017','--lib','ES2022,DOM','--types','node','--typeRoots',ROOT/'node_modules/@types',HERE/'entry.ts'],'types',90)
  for p,d in pins.items():
   if sha(p)!=d:raise ValueError('authored source drift')
  r.update(status='passed',source_unchanged=True)
 except BaseException as e:r.update(status='failed',error_type=type(e).__name__,error=str(e))
 finally:
  r['no_child_running']=all(x.get('cleanup_complete')is True for x in r['commands']);r['within_budget']=time.monotonic()-START<=180
  if not r['no_child_running']or not r['within_budget']:r['status']='failed'
  runner.save();print(json.dumps({'status':r['status'],'wall_s_post_receipt_lower_bound':time.monotonic()-START,'no_child_running':r['no_child_running'],'final_exit_tail':'unmeasured'}))
 return 0 if r['status']=='passed'and time.monotonic()-START<=180 else 1
if __name__=='__main__':raise SystemExit(main())
