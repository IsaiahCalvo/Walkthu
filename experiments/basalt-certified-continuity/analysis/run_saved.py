"""MIT. Fresh bounded leaf analysis only. Actual artifact/replay/independent-review binding required."""
import time
START=time.monotonic()
import argparse,hashlib,json,os,sys,uuid
from pathlib import Path
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[2]
NODE=Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node')
def sha(p):
 h=hashlib.sha256()
 with Path(p).open('rb')as f:
  for block in iter(lambda:f.read(65536),b''):
   if time.monotonic()-START>=300:raise TimeoutError('whole-analysis-cap')
   h.update(block)
 return h.hexdigest()
def main():
 cli=argparse.ArgumentParser();cli.add_argument('--source-plan-sha256',required=True);cli.add_argument('--binding',required=True,type=Path);cli.add_argument('--binding-sha256',required=True);cli.add_argument('--output',required=True,type=Path);a=cli.parse_args()
 out=a.output.absolute();r={'schema':'walkthu-certified-continuity-analysis-execution-v1','status':'pending','commands':[],'budget_s':300,'expected_queries':1202,'phases':{'bundle':'not-executed','analysis':'not-executed'},'no_estimator_or_GT_execution':True,'physical_same_world_recovery_qualified':False,'native_qualified_positions':0,'shared_host_contention':True,'performance_qualification':False}
 if out.parent!=Path('/tmp')or not out.name.startswith('walkthu-certified-continuity-analysis-')or out.exists()or out.is_symlink():raise ValueError('fresh-external-output')
 out.mkdir();receipt=out/'receipt.json';receipt.write_text(json.dumps(r,indent=2)+'\n');runner=None
 try:
  os.sched_setaffinity(0,{2});r['actual_affinity']=sorted(os.sched_getaffinity(0))
  if any(os.environ.get(k)for k in ['NODE_OPTIONS','NODE_PATH','LD_PRELOAD']):raise ValueError('ambient-runtime-injection')
  planFile=HERE/'source-plan.json';planBytes=planFile.read_bytes()
  if hashlib.sha256(planBytes).hexdigest()!=a.source_plan_sha256:raise ValueError('expected-source-plan')
  plan=json.loads(planBytes)
  if plan.get('source_root')!=str(ROOT):raise ValueError('run-from-reviewed-isolated-tree')
  def verify():
   if sha(planFile)!=a.source_plan_sha256:raise ValueError('source-plan-drift')
   for name,d in plan['source_pins'].items():
    p=Path(name)
    if p.is_symlink()or not p.is_file()or sha(p)!=d:raise ValueError('frozen-source-or-helper-drift')
   if sha(a.binding)!=a.binding_sha256:raise ValueError('external-actual-binding-drift')
  verify();binding=json.loads(a.binding.read_bytes())
  if binding.get('schema')!='walkthu-certified-continuity-analysis-binding-v1'or set(binding.get('cases',{}))!={'tracking240','exploratory480'}or binding.get('source_plan_sha256')!=a.source_plan_sha256:raise ValueError('actual-fixed-binding')
  if binding.get('source_pins')!=plan['source_pins']:raise ValueError('exact-source-map-in-binding')
  helper=ROOT/'experiments/basalt-geometric-residual-observer/negative-replay/owned_runner.py'
  sys.path.insert(0,str(helper.parent));from owned_runner import Runner
  runner=Runner(out,START,300,r);runner.save()
  r['binding_sha256']=a.binding_sha256;r['source_plan_sha256']=a.source_plan_sha256
  r['phases']['bundle']='started';runner.save()
  runner.run([ROOT/'node_modules/.bin/esbuild',HERE/'eval-entry.ts','--bundle','--platform=node','--format=esm','--target=es2017','--outfile='+str(out/'consumer.mjs')],'bundle',20)
  r['phases']['bundle']='passed';r['derived_bundle_sha256']=sha(out/'consumer.mjs');r['phases']['analysis']='started';runner.save()
  runner.run([NODE,'--max-old-space-size=1024',HERE/'evaluate.mjs',out/'consumer.mjs',a.binding,a.binding_sha256,out,r['derived_bundle_sha256']],'analysis',240)
  r['phases']['analysis']='passed';summary=json.loads((out/'summary.json').read_bytes())
  if summary.get('status')!='passed-leaf-analysis-only'or summary.get('queries')!=1202 or summary.get('certificate_valid')!=1202 or summary.get('prefix_exact')!=202:raise ValueError('fixed1202-complete-summary')
  verify();r.update(status='passed',source_unchanged=True,summary_sha256=sha(out/'summary.json'))
 except BaseException as e:r.update(status='failed',error_type=type(e).__name__,failure_reason=str(e)if str(e).replace('-','').isalnum()and len(str(e))<100 else'external-details-only')
 finally:
  r['no_child_running']=all(x.get('cleanup_complete')is True for x in r['commands'])if runner is not None else True
  r['retained_output_bytes']=sum(p.stat().st_size for p in out.rglob('*')if p.is_file());r['within_budget']=time.monotonic()-START<=300
  if not r['no_child_running']or not r['within_budget']or r['retained_output_bytes']>64*1024**2:r['status']='failed'
  r['elapsed_s_before_final_receipt']=time.monotonic()-START;receipt.write_text(json.dumps(r,indent=2)+'\n')
  post=time.monotonic()-START
  if post>300:r.update(status='failed',post_publication_cap_exceeded=True);receipt.write_text(json.dumps(r,indent=2)+'\n')
  print(json.dumps({'status':r['status'],'post_publication_wall_s_lower_bound':time.monotonic()-START,'no_child_running':r['no_child_running'],'same_process_final_exit_tail':'unmeasured'}))
 return 0 if r['status']=='passed'and time.monotonic()-START<=300 else 1
if __name__=='__main__':raise SystemExit(main())
