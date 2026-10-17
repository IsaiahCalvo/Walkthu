# SPDX-License-Identifier: MIT
"""One-shot source-pinned Basalt-SE2 feature-to-ordinal owner. No automatic retry."""
import hashlib,json,os,pathlib,signal,subprocess,sys,time,uuid
START=time.monotonic()
HERE=pathlib.Path(__file__).resolve().parent

def sha(path):
 h=hashlib.sha256()
 with pathlib.Path(path).open('rb') as stream:
  for body in iter(lambda:stream.read(1048576),b''):h.update(body)
 return h.hexdigest()
def write(path,value):
 body=(json.dumps(value,indent=2,sort_keys=True)+'\n').encode()
 with path.open('xb')as stream:stream.write(body);stream.flush();os.fsync(stream.fileno())
def identity(pid):
 try:
  body=pathlib.Path(f'/proc/{pid}/stat').read_text();fields=body[body.rfind(')')+2:].split()
  return {'pid':pid,'ppid':int(fields[1]),'pgid':int(fields[2]),'start':fields[19], 'rss':int(fields[21])*os.sysconf('SC_PAGE_SIZE')}
 except (FileNotFoundError,ProcessLookupError,PermissionError):return None
def resources():
 root=pathlib.Path('/sys/fs/cgroup');stats=dict(line.split()for line in(root/'memory.stat').read_text().splitlines());events=dict(line.split()for line in(root/'memory.events').read_text().splitlines())
 return {'memory_current':int((root/'memory.current').read_text()),'conservative_current':int(stats['anon'])+int(stats['file'])+int(stats['kernel']), 'memory_max':int((root/'memory.max').read_text()),'admission_ceiling':min(int((root/'memory.max').read_text()),15*1024**3),'tmp_free':os.statvfs('/tmp').f_bavail*os.statvfs('/tmp').f_frsize,'workspace_free':os.statvfs('/workspace').f_bavail*os.statvfs('/workspace').f_frsize,**{k:int(events[k])for k in ['oom','oom_kill','oom_group_kill']}}
def guard(plan):
 for row in plan['pins']:
  p=pathlib.Path(row['path'])
  if p.resolve()!=pathlib.Path(row['realpath'])or p.stat().st_size!=row['bytes']or sha(p)!=row['sha256']:raise RuntimeError('source-tool-input-guard')
def outer_chain():
 result=[];current=identity(os.getpid());target=int(os.environ['WALKTHU_BASALT_ORDINAL_OBSERVER_PID']);target_start=os.environ['WALKTHU_BASALT_ORDINAL_OBSERVER_START']
 for _ in range(6):
  current=identity(current['ppid'])if current else None
  if current is None:raise RuntimeError('outer-owner-chain-missing')
  result.append(current)
  if current['pid']==target:
   if current['start']!=target_start:raise RuntimeError('outer-observer-epoch-changed')
   return result
 raise RuntimeError('outer-observer-not-in-chain')
def tree(group):
 result=[]
 for entry in pathlib.Path('/proc').iterdir():
  if entry.name.isdecimal():
   row=identity(int(entry.name))
   if row and row['pgid']==group:result.append(row)
 return result

def main():
 planpath=pathlib.Path(sys.argv[1]);expected=sys.argv[2]
 if sha(planpath)!=expected:raise RuntimeError('exact-plan')
 plan=json.loads(planpath.read_text());out=pathlib.Path('/tmp')/('indoor-basalt-ordinal-low12-'+str(uuid.uuid4()));out.mkdir()
 record={'schema':'walkthu-basalt-ordinal-low12-owned-runtime/v1','status':'failed','plan_sha256':expected,'out':str(out),'self':identity(os.getpid()),'initial':resources(),'known':[],'outer_chain':outer_chain(),'phases':[],'source_pre_post_held':False,'source_final_held':False,'limits':plan['limits'],'source_runtime_s':None,'samples':[],'scope':'Python entry after stdlib imports through receipt publication; whole Bash/tool timing separate; no continuous resource attestation'}
 child=None;groups=[];error=None;pre=False
 def interrupt(signum,frame):raise RuntimeError('owner-interrupted')
 signal.signal(signal.SIGTERM,interrupt);signal.signal(signal.SIGINT,interrupt)
 try:
  guard(plan);pre=True
  r=resources();limits=plan['limits']
  if r['tmp_free']<limits['tmp_reserve_bytes']+limits['output_cap_bytes']:raise RuntimeError('tmp-admission')
  if r['workspace_free']<limits['workspace_reserve_bytes']:raise RuntimeError('workspace-admission')
  if r['conservative_current']+limits['own_forecast_bytes']+limits['other_growth_bytes']+limits['memory_floor_bytes']>r['admission_ceiling']:raise RuntimeError('memory-admission')
  write(out/'launch.json',{'command':[plan['node'],'--max-old-space-size=192',plan['driver_path'],str(planpath),expected,str(out)],'resources':r})
  argv=[plan['node'],'--max-old-space-size=192',plan['driver_path'],str(planpath),expected,str(out)]
  with (out/'stdout').open('xb')as stdout,(out/'stderr').open('xb')as stderr:
   child=subprocess.Popen(argv,stdout=stdout,stderr=stderr,start_new_session=True,env={**os.environ,'TMPDIR':str(out),'PYTHONDONTWRITEBYTECODE':'1'},preexec_fn=lambda:os.sched_setaffinity(0,{3,4}if plan['mode']=='controls'else{3,4,5}))
   groups.append(child.pid);before=time.monotonic();known={};peak=0;gap=0;last=before
   while True:
    now=time.monotonic();gap=max(gap,now-last);last=now;rows=tree(child.pid)
    for row in rows:known[(row['pid'],row['start'])]=row
    record['known']=list(known.values())
    rss=sum(row['rss']for row in rows)+(identity(os.getpid())or{'rss':0})['rss']+sum(row['rss']for row in outer_chain());peak=max(peak,rss);resource=resources()
    record['samples'].append({'since_entry_s':now-START,'owned_rss':rss,**resource})
    if rss>limits['own_forecast_bytes']:raise RuntimeError('owned-RSS-cap')
    if resource['conservative_current']+limits['memory_floor_bytes']>resource['admission_ceiling']:raise RuntimeError('shared-memory-floor')
    if resource['tmp_free']<limits['tmp_reserve_bytes']:raise RuntimeError('tmp-reserve')
    if resource['workspace_free']<limits['workspace_reserve_bytes']:raise RuntimeError('workspace-reserve')
    if sum(p.stat().st_size for p in out.iterdir()if p.is_file())>limits['output_cap_bytes']:raise RuntimeError('output-cap')
    if child.poll()is not None:break
    if now-START>limits['work_seconds']:raise RuntimeError('work-timeout')
    time.sleep(.2)
   record['known']=list(known.values());record['owned_peak_rss']=peak;record['max_sample_gap_s']=gap;record['phases'].append({'argv':argv,'exit':child.returncode,'elapsed_s':time.monotonic()-before})
  if child.returncode!=0:raise RuntimeError('worker-nonzero')
  summary=json.loads((out/'summary.json').read_text())
  if plan['mode']=='controls':
   if summary['status']!='passed'or summary['tests']!=10 or not summary['actualModuleExecuted']:raise RuntimeError('authored-controls')
  elif summary['transactions']!=305 or len(summary['cases'])!=4 or sum(c['sourceInputParity']for c in summary['cases'])!=305 or summary['cases'][1]['freshPrefixEqual']!=101 or summary['geometryExecuted']is not True:raise RuntimeError('fixed305-parity')
  record['summary']=summary;guard(plan);record['source_pre_post_held']=True
 except BaseException as exc:error=type(exc).__name__+':'+str(exc)
 finally:
  if child is not None:
   for group in groups:
    if tree(group):
     try:os.killpg(group,signal.SIGTERM)
     except ProcessLookupError:pass
   deadline=time.monotonic()+3
   while any(tree(group)for group in groups)and time.monotonic()<deadline:time.sleep(.1)
   for group in groups:
    if tree(group):
     try:os.killpg(group,signal.SIGKILL)
     except ProcessLookupError:pass
   try:child.wait(timeout=2)
   except subprocess.TimeoutExpired:pass
  record['remaining_owned']=[row for group in groups for row in tree(group)]
  record['group_absence']={str(group):not tree(group)for group in groups}
  try:guard(plan);record['source_final_held']=True
  except BaseException:error=(error or '')+';final-source-guard-failed'
  record['final']=resources();record['source_runtime_s']=time.monotonic()-START
  record['error']=error;record['source_pre_guard_held']=pre
  record['oom_deltas']={k:record['final'][k]-record['initial'][k]for k in ['oom','oom_kill','oom_group_kill']}
  passed=error is None and not record['remaining_owned']and all(record['group_absence'].values())and record['source_pre_post_held']and record['source_final_held']and not any(record['oom_deltas'].values())and record['source_runtime_s']<plan['limits']['whole_seconds']
  record['status']='passed'if passed else 'failed';write(out/'receipt.json',record)
  print(json.dumps({'status':record['status'],'out':str(out),'receipt_sha256':sha(out/'receipt.json'),'elapsed_s':record['source_runtime_s'],'error':error}),flush=True)
 return 0 if passed else 1
if __name__=='__main__':sys.exit(main())
