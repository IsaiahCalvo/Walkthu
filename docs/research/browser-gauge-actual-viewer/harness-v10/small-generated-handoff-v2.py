"""Fresh-GO-only H10 authored supervisor controls; no application/Next/browser execution."""
import argparse,hashlib,json,os,signal,subprocess,time
from pathlib import Path
M=1024**2;H=Path(__file__).resolve().parent

def sha(path):
 with Path(path).open('rb')as f:return hashlib.file_digest(f,'sha256').hexdigest()
def identity(path):
 p=Path(path).resolve();s=p.stat();return{'path':str(p),'bytes':s.st_size,'mtimeNs':s.st_mtime_ns,'device':s.st_dev,'inode':s.st_ino,'sha256':sha(p)}
def fields(path):return{k:int(v)for k,v in(line.split()for line in Path(path).read_text().splitlines())}
def epoch(pid):
 text=Path('/proc',str(pid),'stat').read_text().rsplit(')',1)[1].split();return{'pid':pid,'start':text[19],'group':int(text[2])}
def main():
 p=argparse.ArgumentParser();p.add_argument('--plan',required=True);p.add_argument('--sha256',required=True);p.add_argument('--output',required=True);a=p.parse_args();start=time.monotonic();os.sched_setaffinity(0,{0});plan_path=Path(a.plan).resolve();assert plan_path==H/'small-generated-handoff-v2-plan.json'and sha(plan_path)==a.sha256;plan=json.loads(plan_path.read_text());out=Path(a.output);assert not out.exists()and out.parent.resolve().is_relative_to(Path('/dev/shm'));assert plan['bounds']['ownBytes']==128*M and plan['bounds']['wholeS']==10
 files=[H/name for name in plan['sourcePins']]+[plan_path,Path('/usr/bin/python3').resolve(),Path(plan['node']['path'])];before={str(path):identity(path)for path in files}
 for name,pin in plan['sourcePins'].items():assert before[str(H/name)]['sha256']==pin['sha256']and before[str(H/name)]['bytes']==pin['bytes'],'approved source mismatch '+name
 assert before[plan['node']['path']]['sha256']==plan['node']['expectedSha256'];cg=Path('/sys/fs/cgroup');events=fields(cg/'memory.events');children=[];results=[];samples=[];failure=None
 def watch(admission=False):
  current=int((cg/'memory.current').read_text());stat=fields(cg/'memory.stat');classic=sum(stat[k]for k in['anon','shmem','kernel','file_dirty','file_writeback','unevictable']);rss=0
  for entry in Path('/proc').iterdir():
   if not entry.name.isdigit():continue
   try:
    row=(entry/'stat').read_text().rsplit(')',1)[1].split()
    if int(entry.name)==os.getpid()or int(row[2])in[x['pid']for x in children]:rss+=int(row[21])*os.sysconf('SC_PAGE_SIZE')
   except(FileNotFoundError,ProcessLookupError):continue
  output=sum(path.stat().st_size for path in out.rglob('*')if path.is_file())if out.exists()else 0
  samples.append({'t':time.monotonic()-start,'memoryCurrent':current,'strictClassic':classic,'ownedRssPlusOutputAnd4MiBFixtureReserve':rss+output+4*M})
  # Full current is deliberately more conservative than treating clean file
  # cache as reclaimable; source controls do not need a large memory lease.
  assert current+plan['bounds']['otherBytes']+1024**3+(128*M if admission else 0)<15*1024**3,'full-current global forecast'
  assert rss+output+4*M<128*M and output<M and time.monotonic()-start<8
  assert all(fields(cg/'memory.events')[key]==events[key]for key in['oom','oom_kill','oom_group_kill'])
  for name,floor in[('/tmp',512*M),('/dev/shm',128*M),('/workspace',128*M)]:
   f=os.statvfs(name);assert f.f_bavail*f.f_frsize>=floor
 watch(True);out.mkdir(mode=0o700);print(json.dumps({'outer':epoch(os.getpid()),'output':str(out),'cpu':sorted(os.sched_getaffinity(0))}),flush=True)
 try:
  for name in plan['compilePython']:compile((H/name).read_bytes(),str(H/name),'exec')
  with(out/'stdout.txt').open('wb')as log,(out/'stderr.txt').open('wb')as err:
   for command in plan['commands']:
    argv=[plan['node']['path']if part=='NODE'else part for part in command];then=time.monotonic();process=subprocess.Popen(argv,cwd=H,stdout=log,stderr=err,start_new_session=True,env={'PATH':str(Path(plan['node']['path']).parent)+':/usr/bin:/bin','NODE_DISABLE_COMPILE_CACHE':'1','PYTHONDONTWRITEBYTECODE':'1'});child=epoch(process.pid);children.append(child)
    while process.poll()is None:watch();time.sleep(.025)
    results.append({'argv':argv,'epoch':child,'exit':process.returncode,'elapsedS':time.monotonic()-then});assert process.returncode==0,'authored command failed'
  watch();after={str(path):identity(path)for path in files};assert before==after;watch()
 except BaseException as error:failure=repr(error)
 finally:
  remaining=[]
  for child in children:
   try:
    actual=epoch(child['pid']);assert actual['start']==child['start'],'owned PID epoch changed';os.killpg(child['group'],signal.SIGTERM);os.killpg(child['group'],signal.SIGKILL);remaining.append(child)
   except(FileNotFoundError,ProcessLookupError):pass
  receipt={'passed':failure is None and not remaining,'failure':failure,'planSha256':a.sha256,'elapsedS':time.monotonic()-start,'commands':results,'pinsBefore':before,'pinsAfter':locals().get('after'),'remaining':remaining,'samples':len(samples),'maxGapS':max([b['t']-a['t']for a,b in zip(samples,samples[1:])],default=0),'peakMemoryCurrent':max(row['memoryCurrent']for row in samples),'peakOwned':max(row['ownedRssPlusOutputAnd4MiBFixtureReserve']for row in samples),'oomBefore':events,'oomAfter':fields(cg/'memory.events'),'limits':'Full memory.current conservative forecast; sampled RSS/processgroups, not continuous reservation. Authored external-root/canonical-config/output-policy refusal fixtures only, no actual Next/browser/Worker/numerical support proof.'};body=json.dumps(receipt,indent=2)+'\n';assert len(body.encode())<65536;(out/'receipt.json').write_text(body);print(json.dumps({'passed':receipt['passed'],'output':str(out)}));assert time.monotonic()-start<10
 return 0 if receipt['passed']else 1
if __name__=='__main__':raise SystemExit(main())
