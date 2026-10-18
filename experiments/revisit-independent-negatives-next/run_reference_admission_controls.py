# SPDX-License-Identifier: MIT
"""Pending empirical source controls with current conservative dirty/unevictable accounting."""
import hashlib,json,os,pathlib,resource,signal,subprocess,sys,time
H=pathlib.Path(__file__).resolve().parent
def sha(p):
 h=hashlib.sha256()
 with pathlib.Path(p).open('rb')as f:
  for b in iter(lambda:f.read(32768),b''):h.update(b)
 return h.hexdigest()
def ident(pid):
 try:
  s=pathlib.Path('/proc/'+str(pid)+'/stat').read_text().rsplit(')',1)[1].split();return{'pid':pid,'start':s[19],'pgid':int(s[2]),'ppid':int(s[1]),'state':s[0],'rss':int(s[21])*os.sysconf('SC_PAGE_SIZE')}
 except FileNotFoundError:return None
def group(pgid):
 rows=[]
 for p in pathlib.Path('/proc').iterdir():
  if p.name.isdigit():
   row=ident(int(p.name))
   if row and row['pgid']==pgid:rows.append(row)
 return rows
def resources():
 p=pathlib.Path('/sys/fs/cgroup');s=dict(x.split()for x in(p/'memory.stat').read_text().splitlines());e=dict(x.split()for x in(p/'memory.events').read_text().splitlines())
 return{'accounting':'anon+shmem+kernel+file_dirty+file_writeback+unevictable','conservative':sum(int(s[k])for k in['anon','shmem','kernel','file_dirty','file_writeback','unevictable']),'memory_current':int((p/'memory.current').read_text()),'all_memory_stat':{k:int(v)for k,v in s.items()},'ceiling':min(15*1024**3,int((p/'memory.max').read_text())),'devshm_free':os.statvfs('/dev/shm').f_bavail*os.statvfs('/dev/shm').f_frsize,**{k:int(e[k])for k in['oom','oom_kill','oom_group_kill']}}
def write(p,v):
 with pathlib.Path(p).open('x')as f:json.dump(v,f,indent=2);f.write('\n');f.flush();os.fsync(f.fileno())
def main():
 os.sched_setaffinity(0,{1})
 resource.setrlimit(resource.RLIMIT_AS,(128*1024**2,128*1024**2));start=time.monotonic();planfile,expected,out=sys.argv[1:];out=pathlib.Path(out);out.mkdir();plan=json.loads(pathlib.Path(planfile).read_text());record={'status':'failed','plan_sha256':expected,'initial':resources(),'source_pre_held':False,'source_final_held':False,'phases':[],'known':[]};child=None;groups=[];error=None;peak=0;samples=[]
 def guard():
  if sha(planfile)!=expected:raise ValueError('exact-controls-audit-plan')
  for row in plan['pins']:
   p=pathlib.Path(row['path'])
   if p.stat().st_size!=row['bytes']or sha(p)!=row['sha256']:raise ValueError('source-input-tool-guard')
 def interrupted(signum,frame):raise TimeoutError('owner-interrupted')
 signal.signal(signal.SIGTERM,interrupted);signal.signal(signal.SIGINT,interrupted)
 try:
  record['outer_entry_epochs']=[];pid=os.getpid()
  for _ in range(3):
   row=ident(pid)
   if not row:break
   record['outer_entry_epochs'].append(row);pid=row['ppid']
  guard();record['source_pre_held']=True;r=resources()
  growth=plan.get('forecast_other_growth_bytes')
  if type(growth)is not int or growth<0:raise RuntimeError('fresh-root-sibling-growth-forecast-required')
  if r['conservative']+128*1024**2+growth+1024**3>r['ceiling']:raise RuntimeError('admission-memory')
  if r['devshm_free']<513*1024**2:raise RuntimeError('admission-devshm')
  for label,argv in plan['commands']:
   before=time.monotonic();known={}
   with(out/(label+'.stdout')).open('xb')as stdout,(out/(label+'.stderr')).open('xb')as stderr:
    child=subprocess.Popen(argv,stdout=stdout,stderr=stderr,cwd=H,start_new_session=True,env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1'},preexec_fn=lambda:(os.sched_setaffinity(0,{1}),resource.setrlimit(resource.RLIMIT_AS,(96*1024**2,96*1024**2))));groups.append(child.pid)
    while True:
     rows=group(child.pid)
     for row in rows:known[(row['pid'],row['start'])]=row
     rss=sum(row['rss']for row in rows)+(ident(os.getpid())or{'rss':0})['rss'];peak=max(peak,rss);r=resources();samples.append({'since_entry_s':time.monotonic()-start,'owned_rss':rss,**r})
     if rss>128*1024**2 or r['conservative']+128*1024**2+growth+1024**3>r['ceiling']or r['devshm_free']<512*1024**2:raise RuntimeError('runtime-resource-floor')
     if sum(p.stat().st_size for p in out.rglob('*')if p.is_file())>512*1024:raise RuntimeError('output-cap')
     if child.poll()is not None:break
     if time.monotonic()-start>7:raise TimeoutError('work-cap')
     time.sleep(.1)
   record['known']+=list(known.values());record['phases'].append({'label':label,'argv':argv,'exit':child.returncode,'seconds':time.monotonic()-before})
   if child.returncode!=0:raise RuntimeError(label+'-nonzero')
   if label=='controls':
    text=(out/(label+'.stderr')).read_text()
    if('Ran '+str(plan['expected_tests'])+' tests')not in text or not text.rstrip().endswith('OK'):raise RuntimeError('actual-test-count')
  guard();record['source_post_held']=True
 except BaseException as exc:error=type(exc).__name__+': '+str(exc)
 finally:
  for pgid in groups:
   for sig in[signal.SIGTERM,signal.SIGKILL]:
    if group(pgid):
     try:os.killpg(pgid,sig)
     except ProcessLookupError:pass
    if child and child.pid==pgid:
     try:child.wait(timeout=2)
     except subprocess.TimeoutExpired:pass
  record['remaining_owned']=[row for pgid in groups for row in group(pgid)]
  try:guard();record['source_final_held']=True
  except BaseException as exc:error=(error or'')+'; final-guard:'+str(exc)
  record.update({'final':resources(),'owned_peak_rss':peak,'samples':samples,'seconds':time.monotonic()-start,'error':error,'scope':'Authored empirical source controls only. OwnerAS128MiB/childAS96MiB/combinedRSS128MiB, external10s/work7s/CPU1/output1MiB. Fresh sumanon+shmem+kernel+dirty+writeback+unevictable +own128MiB+rootfreshothergrowth+inside1GiB<15GiB. Rawcurrent/fullstat retained separately; no assumed reclaim. Entry owner/timeout/Bash epochs captured; postreturn absence separately checked. OS/stdlib/DSO closure not attested.'})
  record['oom_deltas']={k:record['final'][k]-record['initial'][k]for k in['oom','oom_kill','oom_group_kill']}
  if error is None and record.get('source_post_held')and record['source_final_held']and not record['remaining_owned']and not any(record['oom_deltas'].values())and record['seconds']<10:record['status']='passed'
  write(out/'receipt.json',record);print(json.dumps({'status':record['status'],'out':str(out),'receipt_sha256':sha(out/'receipt.json'),'error':error,'seconds':record['seconds']}))
 return 0 if record['status']=='passed'else 1
if __name__=='__main__':raise SystemExit(main())
