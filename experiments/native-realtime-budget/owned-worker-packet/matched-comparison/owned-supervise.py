# SPDX-License-Identifier: MIT
# Harness-owned supervisor: declared16MiB file budget, source pins, resource samples and owned cleanup.
import argparse,ctypes,hashlib,json,os,pathlib,signal,subprocess,sys,time,resource
HELP=pathlib.Path('/workspace/scratch/indoor-basalt-original-native-profile/experiments/basalt-solver-health');sys.path[:0]=[str(HELP),str(HELP/'continuity')]
from run_trace import cleanup,children
from resource_watch import ResourceWatch
sys.path.insert(0,'/workspace/scratch/indoor-runtime/experiments/native-realtime-budget/endpoint-observer')
sys.path.insert(0,'/workspace/scratch/indoor-runtime/experiments/native-realtime-budget')
from pool_guard import sample_tmp_pool,sample_owned_files,require_workspace_forecast
from process_limits import apply_child_limits
from affinity import AffinityWatch
p=argparse.ArgumentParser();p.add_argument('--plan',required=True);p.add_argument('--sha256',required=True);p.add_argument('--output',required=True);a=p.parse_args();start=time.monotonic();out=pathlib.Path(a.output);out.mkdir();child=None;watch=None;affinity_watch=None;r={'status':'failed','remaining_owned':[]}
sha=lambda p:hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest()
plan=json.loads(pathlib.Path(a.plan).read_text());assert sha(a.plan)==a.sha256;assert plan['file_cap_bytes']==16*1024**2
assert ctypes.CDLL(None).prctl(36,1,0,0,0)==0 and not children()
def verify():
 for q in plan['inputs']:
  x=pathlib.Path(q['path']);assert x.is_file()and x.stat().st_size==q['bytes']and sha(x)==q['sha256'],q['path']
 return True
def sample(stage):
 affinity_watch.sample(stage)
 sample_tmp_pool(r)
 row=watch.sample(stage);v=os.statvfs('/workspace');free=v.f_bavail*v.f_frsize;r['minimum_overlay_free_bytes']=min(free,r.get('minimum_overlay_free_bytes',free));assert free>=128*1024**2,'overlay128-reserve';return row
def interrupted(*args):raise InterruptedError('owned-step-interrupted')
signal.signal(signal.SIGTERM,interrupted);signal.signal(signal.SIGINT,interrupted)
try:
 r.update(plan_sha256=a.sha256,source_before=verify(),command=plan['command'],declared_file_cap_bytes=plan['file_cap_bytes']);assert str(out.resolve())==plan['output_directory'] and out.parent.resolve()==pathlib.Path('/workspace/scratch/native-worker-assets-external').resolve(),'exact-workspace-output-required';temp=out/'owned-temp';assert str(temp.resolve())==plan['owned_temp_directory'];temp.mkdir(mode=0o700);r['owned_temp_directory']=str(temp.resolve());r['owned_temp_cap_bytes']=plan['owned_temp_cap_bytes'];r['artifact_cap_bytes']=plan['output_cap_bytes'];watch=ResourceWatch(out);affinity_watch=AffinityWatch(out,plan['declared_affinity'],plan['allowed_task_affinity'],plan['cgroup_cpu_max']);row=sample('preflight');require_workspace_forecast(row['disk_free'],plan['output_cap_bytes'],plan['owned_temp_cap_bytes']);assert row['conservative_bytes']+plan['additional_reservation_bytes']+plan['minor_reservation_bytes']<=15*1024**3,'forecast-resource-hold'
 with(out/'stdout.log').open('xb')as log:
  def limits():apply_child_limits(plan['file_cap_bytes'])
  child=subprocess.Popen(plan['command'],cwd=plan['cwd'],stdout=log,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits,env={**{k:v for k,v in os.environ.items()if k not in ['NODE_OPTIONS','NODE_PATH','LD_PRELOAD']},'TMPDIR':str(temp.resolve())});affinity_watch.bind_runner(child.pid,plan['command'][0]);r['pid']=child.pid;(out/'receipt.json').write_text(json.dumps(r,indent=2)+'\n');end=start+plan['execution_s']
  while True:
   sample('running');sample_owned_files(r,out,temp,plan['output_cap_bytes'],plan['owned_temp_cap_bytes'])
   if time.monotonic()>=end:raise TimeoutError('execution-cap')
   try:r['exit_code']=child.wait(timeout=.5);break
   except subprocess.TimeoutExpired:pass
 r['status']='passed'if r['exit_code']==0 else'failed'
except BaseException as e:r.update(status='failed',error_type=type(e).__name__,error=str(e)[:250])
finally:
 if affinity_watch:
  try:affinity_watch.sample('before-owned-cleanup')
  except BaseException as e:r.update(status='failed',affinity_post_error=str(e)[:250])
 r['remaining_owned']=cleanup(child)
 try:
  sample_tmp_pool(r)
  if 'temp' in locals():sample_owned_files(r,out,temp,plan['output_cap_bytes'],plan['owned_temp_cap_bytes'])
 except BaseException as e:r.update(status='failed',post_filesystem_error=str(e)[:250])
 if affinity_watch:
  try:affinity_watch.sample('after-owned-cleanup')
  except BaseException as e:r.update(status='failed',affinity_post_error=str(e)[:250])
 r['affinity']=affinity_watch.summary if affinity_watch else None
 try:r['source_after']=verify();r['source_unchanged']=r.get('source_before')==r['source_after']
 except BaseException as e:r.update(status='failed',source_after=False,source_unchanged=False,post_source_error=str(e)[:250])
 r['elapsed_s']=time.monotonic()-start;r['resource']=watch.summary if watch else None;r['remaining_groups']=[]
 if child:
  try:os.killpg(child.pid,0);r['remaining_groups'].append(child.pid)
  except ProcessLookupError:pass
 if r['remaining_owned']or r['remaining_groups']or not r['source_unchanged']or r['elapsed_s']>=plan['whole_s']:r['status']='failed'
 (out/'receipt.json').write_text(json.dumps(r,indent=2)+'\n');print(json.dumps({'output':str(out),'status':r['status'],'elapsed_s':r['elapsed_s'],'remaining_owned':r['remaining_owned'],'remaining_groups':r['remaining_groups']}))
sys.exit(0 if r['status']=='passed'else 1)
