"""MIT. One exact pure preparation stage, bounded; compilation/guest prohibited."""
import argparse,hashlib,json,os,pathlib,resource,signal,subprocess,time
HERE=pathlib.Path(__file__).resolve().parent;PLAN=HERE/'preparation-plan.json'
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def events():
 d=dict(line.split()for line in pathlib.Path('/sys/fs/cgroup/memory.events').read_text().splitlines());return {k:int(d[k])for k in ['oom','oom_kill','oom_group_kill']}
def check(plan):
 for name,v in plan['pins'].items():
  p=pathlib.Path(name)
  if str(p.resolve())!=v['realpath']or p.stat().st_size!=v['bytes']or sha(p)!=v['sha256']:raise RuntimeError('frozen-source:'+name)
def main():
 start=time.monotonic();q=argparse.ArgumentParser();q.add_argument('--stage',type=int,choices=[0,1,2],required=True);q.add_argument('--plan-sha256',required=True);q.add_argument('--previous-sha256');a=q.parse_args()
 raw=PLAN.read_bytes()
 if hashlib.sha256(raw).hexdigest()!=a.plan_sha256:raise ValueError('exact-plan')
 p=json.loads(raw);check(p);out=pathlib.Path(p['output']);out.mkdir(exist_ok=a.stage!=0)
 if out.parent!=pathlib.Path('/tmp')or not out.name.startswith('walkthu-full-vio-package-prep-'):raise ValueError('new-owned-preparation-output')
 limits=p['bounds'];before=events();base=int(pathlib.Path('/sys/fs/cgroup/memory.current').read_text())
 if base+limits['own_bytes']+limits['other_bytes']+limits['shared_floor_bytes']>=limits['strict_shared_bytes']:raise RuntimeError('fresh-global-admission')
 for root,floor in [('/tmp',512*1024**2),('/workspace',128*1024**2)]:
  s=os.statvfs(root)
  if s.f_bavail*s.f_frsize<floor:raise RuntimeError('filesystem-floor')
 argv=p['commands'][a.stage]['argv'][:]
 if a.stage:
  prior=out/('base-plan.json'if a.stage==1 else'dual-plan.json')
  if not a.previous_sha256 or sha(prior)!=a.previous_sha256:raise ValueError('independently-observed-previous-plan')
  argv=[a.previous_sha256 if v in ('@BASE_SHA@','@DUAL_SHA@')else v for v in argv]
 def setup():os.sched_setaffinity(0,{2});resource.setrlimit(resource.RLIMIT_AS,(limits['own_bytes'],limits['own_bytes']))
 child=subprocess.Popen(argv,stdout=subprocess.PIPE,stderr=subprocess.PIPE,start_new_session=True,preexec_fn=setup,
  env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1','TMPDIR':str(out)},cwd=HERE)
 childstat=pathlib.Path('/proc/'+str(child.pid)+'/stat').read_text().rsplit(')',1)[1].split();epoch={'pid':child.pid,'start_ticks':int(childstat[19]),'group':int(childstat[2])}
 timedout=False
 try:stdout,stderr=child.communicate(timeout=max(1,50-(time.monotonic()-start)))
 except subprocess.TimeoutExpired:timedout=True;os.killpg(child.pid,signal.SIGKILL);stdout,stderr=child.communicate(timeout=3)
 try:os.killpg(child.pid,0);absent=False
 except ProcessLookupError:absent=True
 if not absent:os.killpg(child.pid,signal.SIGKILL)
 check(p);after=events();elapsed=time.monotonic()-start
 rss=(resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss+resource.getrusage(resource.RUSAGE_SELF).ru_maxrss)*1024
 if sum(x.stat().st_size for x in out.iterdir()if x.is_file())>limits['output_bytes']:raise RuntimeError('metadata-output-cap')
 passed=child.returncode==0 and not timedout and absent and before==after and rss<=limits['own_bytes'] and elapsed<55
 (out/('stage'+str(a.stage)+'.stdout')).write_bytes(stdout);(out/('stage'+str(a.stage)+'.stderr')).write_bytes(stderr)
 result={'schema':'walkthu-full-vio-metadata-preparation-actual/v1','stage':a.stage,'status':'pass'if passed else'failed','argv':argv,'child_epoch':epoch,'child_exit':child.returncode,'child_group_absent':absent,
  'source_tool_pre_post_held':True,'plan_sha256':a.plan_sha256,'supervisor_elapsed_seconds':elapsed,'summed_own_rss_highwater_upper_bytes':rss,'baseline_shared_memory_bytes':base,
  'bounds':limits,'memory_events_before':before,'memory_events_after':after,'timed_out':timedout,'compiler_SDK_tool_guest_native_executed':False,
  'elapsed_scope':'After imports before receipt publication; independent complete Bash time required.'}
 (out/('stage'+str(a.stage)+'-receipt.json')).write_text(json.dumps(result,indent=2)+'\n')
 print(stdout.decode());print(stderr.decode());print(json.dumps(result))
 raise SystemExit(0 if passed else 1)
if __name__=='__main__':main()
