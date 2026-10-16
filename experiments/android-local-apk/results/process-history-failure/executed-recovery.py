import datetime,hashlib,json,os,signal,time
from pathlib import Path
run=Path('/workspace/scratch/android-local-apk-delivery/builds/76129ae8-5b5b-4649-9c3c-aaac3db0cacc'); repo=Path('/workspace/scratch/indoor-native-apk')
original=json.loads((run/'receipt.json').read_bytes()); roots={275675:14338018,275728:14338343}
start=time.monotonic(); remaining=max(0,min(1800,datetime.datetime.fromisoformat(original['started_utc']).timestamp()+original['cap_s']-time.time())); deadline=start+remaining
out=run/'recovery-observation.json'; assert not out.exists()
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
def snapshot():
 result={}
 for p in Path('/proc').glob('[0-9]*/stat'):
  try:
   a=p.read_text().rsplit(') ',1)[1].split();result[int(p.parent.name)]={'state':a[0],'ppid':int(a[1]),'pgid':int(a[2]),'start_ticks':int(a[19]),'exit_word':int(a[49]) if len(a)>49 else None}
  except (OSError,ValueError,IndexError):pass
 return result
def owned(s,known):
 selected={pid for pid,ticks in known.items() if pid in s and s[pid]['start_ticks']==ticks}
 changed=True
 while changed:
  new={pid for pid,v in s.items() if v['ppid'] in selected};changed=not new<=selected; selected|=new
 return {pid:s[pid] for pid in selected}
def source_check():return all((repo/p).is_file() and sha(repo/p)==v for p,v in original['source_before'].items())
r={'schema':'walkthu-failed-native-build-recovery-observation-v1','original_status':original['status'],'original_reason':original['reason'],'original_receipt_sha256':sha(run/'receipt.json'),'source_sha256':sha(Path(__file__)),'started_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'remaining_original_deadline_s':remaining,'roots':roots,'source_matches_original_before':source_check(),'adoption':'not possible for existing PPID1 children; terminal zombies retained, never called reaped','status':'observing','new_build_success_claimed':False}
assert r['source_matches_original_before'];s=snapshot()
for pid,ticks in roots.items():assert pid in s and s[pid]['start_ticks']==ticks
known=dict(roots);history={};interrupted=False

def save():
 r['elapsed_s']=time.monotonic()-start;tmp=out.with_suffix('.tmp');tmp.write_text(json.dumps(r,indent=2)+'\n');tmp.replace(out)
def stop(sig,frame):
 global interrupted
 interrupted=True
signal.signal(signal.SIGTERM,stop);signal.signal(signal.SIGINT,stop)
save()
try:
 while True:
  current=owned(snapshot(),known)
  for pid,v in current.items():known[pid]=v['start_ticks'];history[str(pid)+':'+str(v['start_ticks'])]=v
  live={pid:v for pid,v in current.items() if v['state'] not in ('Z','X')}
  r['current_processes']=current;r['observed_identity_count']=len(history)
  save()
  if not live:r['status']='terminal-observed';break
  if interrupted or time.monotonic()>=deadline:r['status']='deadline-or-interrupt';break
  time.sleep(min(2,max(0,deadline-time.monotonic())))
finally:
 if r['status']!='terminal-observed':
  for sig,delay in [(signal.SIGTERM,2),(signal.SIGKILL,2)]:
   for pid,v in owned(snapshot(),known).items():
    if v['state'] not in ('Z','X'):
     try:os.kill(pid,sig)
     except ProcessLookupError:pass
   time.sleep(delay)
 final=owned(snapshot(),known);r['final_processes']=final;r['final_live_count']=sum(v['state'] not in ('Z','X') for v in final.values());r['terminal_zombies']=[pid for pid,v in final.items() if v['state']=='Z'];r['source_matches_original_after']=source_check();r['gradle_log_sha256']=sha(run/'gradle.log');r['observed_identities']=history
 apk=repo/'apps/mobile/android/app/build/outputs/apk/release/app-release.apk';r['apk']=None if not apk.is_file() else {'path':str(apk),'bytes':apk.stat().st_size,'sha256':sha(apk)};save();print(json.dumps({'recovery':str(out),'status':r['status'],'live':r['final_live_count'],'apk_exists':r['apk'] is not None}),flush=True)
