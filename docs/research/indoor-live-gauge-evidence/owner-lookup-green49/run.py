import os,sys,json,time,hashlib,pathlib,subprocess,signal,resource,traceback
folder=pathlib.Path('/tmp/indoor-live-gauge-evidence/owner-lookup-green');p=folder/'plan.json';expected='bacbdd250169d6704030a425c14fa2a5c1b469ff9525fd7e7b66202c9b573535'
assert hashlib.sha256(p.read_bytes()).hexdigest()==expected
plan=json.loads(p.read_text());started=time.monotonic();os.sched_setaffinity(0,{plan['cpu']})
def digest(path):
 h=hashlib.sha256()
 with open(path,'rb') as f:
  while True:
   b=f.read(1048576)
   if not b:break
   h.update(b)
 return h.hexdigest()
def guard():
 return all(pathlib.Path(x['path']).stat().st_size==x['bytes'] and digest(x['path'])==x['sha256'] for x in plan['pins'])
def oom():
 data=dict(line.split() for line in pathlib.Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
 return {key:int(data[key]) for key in ('oom','oom_kill','oom_group_kill')}
def members(group):
 rows=[]
 for d in pathlib.Path('/proc').iterdir():
  if not d.name.isdecimal():continue
  try:
   raw=(d/'stat').read_text();fields=raw[raw.rfind(')')+2:].split()
   if int(fields[2])!=group:continue
   rss=int(fields[21])*os.sysconf('SC_PAGE_SIZE');rows.append({'pid':int(d.name),'start':int(fields[19]),'rss':rss})
  except (OSError,ValueError,IndexError):pass
 return rows
def limited():resource.setrlimit(resource.RLIMIT_CPU,(32,33))
child=None;known={};summary={'protocol':plan['protocol'],'plan_sha256':expected,'source_pre':False,'source_post':False,'node_exit':None,'status':'failed','expected_tests':plan['expected_tests'],'peak_owned_group_rss_bytes':0,'peak_shared_bytes':0,'observer':'50ms best effort; sampled group RSS and cgroup current; no continuous claim','oom_before':oom()}
try:
 assert guard(),'source-pre';summary['source_pre']=True
 current=int(pathlib.Path('/sys/fs/cgroup/memory.current').read_text())
 assert current+plan['group_rss_bytes']+plan['concurrent_reserve_bytes']<plan['shared_ceiling_bytes'],'admission'
 out=open(folder/'node-output.txt','xb')
 child=subprocess.Popen([plan['node'],'--max-old-space-size=128','--test','--test-reporter=tap','--test-concurrency=1',*plan['tests']],cwd=plan['root'],stdout=out,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limited)
 summary['group']=child.pid
 while child.poll() is None:
  rows=members(child.pid)
  for row in rows:known[(row['pid'],row['start'])]=row
  rss=sum(row['rss'] for row in rows);shared=int(pathlib.Path('/sys/fs/cgroup/memory.current').read_text())
  summary['peak_owned_group_rss_bytes']=max(summary['peak_owned_group_rss_bytes'],rss);summary['peak_shared_bytes']=max(summary['peak_shared_bytes'],shared)
  assert rss<=plan['group_rss_bytes'],'group-rss-bound'
  assert shared<=plan['shared_ceiling_bytes'],'shared-bound'
  assert time.monotonic()-started<plan['work_seconds'],'work-timeout'
  assert (folder/'node-output.txt').stat().st_size<=plan['output_cap_bytes'],'output-cap'
  time.sleep(.05)
 summary['node_exit']=child.returncode;out.close()
 assert child.returncode==0,'node-exit'
 body=(folder/'node-output.txt').read_text();assert '# tests 49' in body and '# pass 49' in body and '# fail 0' in body,'test-count'
 summary['status']='passed'
except BaseException as e:
 summary['failure']=str(e);summary['exception']=type(e).__name__
finally:
 if child is not None:
  if child.poll() is None:
   try:os.killpg(child.pid,signal.SIGTERM)
   except ProcessLookupError:pass
   try:child.wait(timeout=1)
   except subprocess.TimeoutExpired:
    os.killpg(child.pid,signal.SIGKILL);child.wait(timeout=1)
  summary['remaining_group']=members(child.pid)
  summary['known_epochs']=[{'pid':k[0],'start':k[1]} for k in sorted(known)]
  remaining=[]
  for pid,start in sorted(known):
   try:
    raw=pathlib.Path(f'/proc/{pid}/stat').read_text();fields=raw[raw.rfind(')')+2:].split()
    if int(fields[19])==start:remaining.append({'pid':pid,'start':start})
   except (OSError,ValueError,IndexError):pass
  summary['remaining_known_epochs']=remaining
  if remaining:summary['status']='failed';summary['failure']='remaining-owned-epoch'
  if summary['remaining_group']:summary['status']='failed';summary['failure']='remaining-group'
 try:summary['source_post']=guard()
 except BaseException as e:summary['source_post_error']=type(e).__name__
 if not summary['source_post']:summary['status']='failed'
 summary['oom_after']=oom();summary['oom_delta']={k:summary['oom_after'][k]-summary['oom_before'][k] for k in summary['oom_before']}
 if any(summary['oom_delta'].values()):summary['status']='failed'
 summary['elapsed_seconds']=time.monotonic()-started
 (folder/'summary.json').write_text(json.dumps(summary,sort_keys=True,indent=2)+'\n')
 print(json.dumps(summary,sort_keys=True))
 sys.exit(0 if summary['status']=='passed' else 1)
