"""Fresh-GO-only small H7 source/aggregate controls, never browser qualification."""
import argparse,hashlib,json,os,signal,subprocess,time,sys
from pathlib import Path
M=1024**2;H=Path(__file__).resolve().parent

def digest(path):
 h=hashlib.sha256()
 with open(path,'rb') as f:
  for chunk in iter(lambda:f.read(65536),b''):h.update(chunk)
 return h.hexdigest()
def pin(path):
 p=Path(path).resolve();s=p.stat();return{'path':str(p),'bytes':s.st_size,'mtime':s.st_mtime_ns,'inode':s.st_ino,'sha256':digest(p)}
def fields(path):return dict(line.split() for line in Path(path).read_text().splitlines())
def main():
 p=argparse.ArgumentParser();p.add_argument('--plan',required=True);p.add_argument('--approved-plan-sha256',required=True);p.add_argument('--other-bytes',required=True,type=int);p.add_argument('--cpu',required=True,type=int);p.add_argument('--output',required=True);a=p.parse_args()
 started=time.monotonic();plan_path=Path(a.plan);assert plan_path.resolve()==H/'small-controls-plan.json';assert digest(plan_path)==a.approved_plan_sha256
 plan=json.loads(plan_path.read_text());node=plan['node']['path'];out=Path(a.output)
 assert out.parent.resolve().is_relative_to(Path('/dev/shm')) and not out.exists();assert a.other_bytes>=0
 os.sched_setaffinity(0,{a.cpu});files=[H/x for x in ['classification.cjs','controls.cjs','safe-aggregate.cjs','scenario.cjs','camera-input.cjs','point-readiness.cjs','controls-h8.cjs','controls-h9.cjs','source-donor.py','controls-donor.py','small-controls.py','small-controls-plan.json']]
 files.append(Path(sys.executable).resolve());before={str(path):pin(path) for path in files};before[node]=pin(node);assert before[node]['sha256']==plan['node']['expected_sha256']
 for name,expected in plan['frozenSources'].items():
  assert before[str(H/name)]['sha256']==expected['sha256'] and before[str(H/name)]['bytes']==expected['bytes'],'approved source identity mismatch '+name
 cgroup=Path('/sys/fs/cgroup');events_before=fields(cgroup/'memory.events');samples=[];memory_ranges={};current_range={};children=[];results=[];failure=None;deadline=started+15
 def observe_range(out,value):
  if not out:out.update(first=value,min=value,max=value,last=value)
  else:out.update(min=min(out['min'],value),max=max(out['max'],value),last=value)
 def watch(admission=False):
  memory={key:int(value) for key,value in fields(cgroup/'memory.stat').items()};current=int((cgroup/'memory.current').read_text());actual=sum(memory[k] for k in ['anon','shmem','kernel','file_dirty','file_writeback','unevictable']);rss=0
  for key,value in memory.items():observe_range(memory_ranges.setdefault(key,{}),value)
  observe_range(current_range,current)
  for entry in Path('/proc').iterdir():
   if not entry.name.isdigit():continue
   try:
    content=(entry/'stat').read_text();tail=content[content.rindex(')')+2:].split();pgrp=int(tail[2])
    if pgrp in children or int(entry.name)==os.getpid():rss+=int(tail[21])*os.sysconf('SC_PAGE_SIZE')
   except (FileNotFoundError,ProcessLookupError):continue
  disk=sum(x.stat().st_size for x in out.iterdir() if x.is_file()) if out.exists() else 0
  samples.append({'t':time.monotonic()-started,'actual':actual,'ownedRssPlusOutputs':rss+disk})
  assert actual+a.other_bytes+1024**3+(128*M if admission else 0)<15*1024**3,'global memory ceiling'
  assert rss+disk<128*M,'owned growth ceiling'
  assert time.monotonic()<deadline,'work deadline'
  for name,minimum in [('/tmp',800*M),('/dev/shm',288*M),('/workspace',128*M)]:
   fs=os.statvfs(name);assert fs.f_bavail*fs.f_frsize>=minimum,'free-space floor '+name
  events=fields(cgroup/'memory.events');assert all(events.get(key)==events_before.get(key) for key in ['oom','oom_kill']),'OOM changed'
 watch(admission=True);out.mkdir();stdout=out/'stdout.txt';stderr=out/'stderr.txt'
 try:
  for name in ['small-controls.py','source-donor.py','controls-donor.py']:
   then=time.monotonic();compile((H/name).read_bytes(),str(H/name),'exec');results.append({'builtin':'compile-only-no-import-or-main','source':name,'elapsed':time.monotonic()-then});watch()
  with stdout.open('wb') as log,stderr.open('wb') as err:
   for command in plan['commands']:
    argv=[node if x=='NODE' else x for x in command];then=time.monotonic()
    process=subprocess.Popen(argv,cwd=H,env={'PATH':str(Path(node).parent)+':/usr/bin:/bin','NODE_DISABLE_COMPILE_CACHE':'1'},stdout=log,stderr=err,start_new_session=True);children.append(process.pid)
    while process.poll() is None:
     watch();assert stdout.stat().st_size<=M and stderr.stat().st_size<=M,'log cap';time.sleep(.05)
    assert stdout.stat().st_size<=M and stderr.stat().st_size<=M,'final log cap'
    results.append({'argv':argv,'exit':process.returncode,'elapsed':time.monotonic()-then});assert process.returncode==0,'command failed'
  watch();after={str(path):pin(path) for path in files};after[node]=pin(node);assert after==before,'source/tool pin changed';watch()
 except BaseException as error:failure=repr(error)
 finally:
  cleanup_start=time.monotonic()
  for group in children:
   try:os.killpg(group,signal.SIGTERM)
   except ProcessLookupError:pass
  remaining=[]
  for group in children:
   try:os.killpg(group,0);os.killpg(group,signal.SIGKILL);remaining.append(group)
   except ProcessLookupError:pass
  receipt={'passed':failure is None and not remaining,'failure':failure,'commands':results,'pinsBefore':before,'pinsAfter':locals().get('after'),'memoryStatRanges':memory_ranges,'memoryCurrentRange':current_range,'memoryBasis':'sum anon+shmem+kernel+file_dirty+file_writeback+unevictable, deliberately no reclaimability assumption; raw memory.stat field and memory.current ranges retained','samples':len(samples),'maxGapS':max([b['t']-a['t'] for a,b in zip(samples,samples[1:])],default=0),'peakOwned':max(x['ownedRssPlusOutputs'] for x in samples),'peakActual':max(x['actual'] for x in samples),'remainingGroups':remaining,'oomEventsBefore':events_before,'oomEventsAfter':fields(cgroup/'memory.events'),'elapsed':time.monotonic()-started,'authority':'Syntax and authored classification/aggregate controls only; no actual camera/Worker/browser/numerical availability or real donor materialization claim'}
  data=json.dumps(receipt,indent=2)+'\n';assert len(data.encode())<=49152;assert time.monotonic()-cleanup_start<5 and time.monotonic()-started<25
  (out/'receipt.json').write_text(data);print(json.dumps({'passed':receipt['passed'],'output':str(out)}))
 return 0 if receipt['passed'] else 1
if __name__=='__main__':raise SystemExit(main())
