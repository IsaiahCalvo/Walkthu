# SPDX-License-Identifier: MIT
"""ONE bounded author GET. No retry, model execution or estimator access."""
import hashlib,json,os,pathlib,re,resource,signal,sys,time,urllib.request,zipfile
H=pathlib.Path(__file__).resolve().parent
PLAN=H.parents[1]/'docs/research/revisit-independent-negatives-next/acquisition-plan.json'
def sha(p):return hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest()
def resources():
 p=pathlib.Path('/sys/fs/cgroup');s=dict(x.split()for x in(p/'memory.stat').read_text().splitlines());e=dict(x.split()for x in(p/'memory.events').read_text().splitlines())
 return {'accounting':'anon+shmem+kernel; filecache excluded explicitly','conservative':sum(int(s[k])for k in['anon','shmem','kernel']),'memory_current':int((p/'memory.current').read_text()),'filecache':int(s['file']),'ceiling':min(15*1024**3,int((p/'memory.max').read_text())),'tmp_free':os.statvfs('/tmp').f_bavail*os.statvfs('/tmp').f_frsize,**{k:int(e[k])for k in['oom','oom_kill','oom_group_kill']}}
def guard(plan):
 for row in plan['primary_evidence']+plan['source_tool_pins']:
  p=pathlib.Path(row['path'])
  if p.stat().st_size!=row['bytes']or sha(p)!=row['sha256']:raise ValueError('source-tool-primary-evidence-guard')
def main():
 expected,out=sys.argv[1:];out=pathlib.Path(out);out.mkdir();start=time.monotonic();r={'status':'failed','plan_sha256':expected,'source_sha256':sha(__file__),'initial':resources(),'request_count':0,'archive_fully_validated':False,'directory_and_selected_members_validated':False,'source_pre_held':False,'source_final_held':False};error=None;target=out/'source.partial.zip';p=None
 def interrupted(signum,frame):raise TimeoutError('whole-acquisition-wall-cap')
 try:
  if sha(PLAN)!=expected:raise ValueError('exact-acquisition-plan')
  p=json.loads(PLAN.read_text());guard(p);r['source_pre_held']=True;cap=p['caps'];initial=resources()
  if initial['conservative']+cap['own_forecast_bytes']+cap['other_growth_bytes']+cap['floor_bytes']>initial['ceiling']:raise RuntimeError('admission-memory')
  if initial['tmp_free']<cap['tmp_reserve_bytes']+cap['output_cap_bytes']:raise RuntimeError('admission-temp')
  os.sched_setaffinity(0,{0});signal.signal(signal.SIGALRM,interrupted);signal.alarm(35)
  r['request_count']=1
  with urllib.request.urlopen(p['url'],timeout=cap['request_seconds'])as response,target.open('xb')as output:
   r['http']={'status':response.status,'final_url':response.geturl(),'content_length':response.headers.get('Content-Length'),'content_type':response.headers.get('Content-Type')}
   if response.status!=200:raise ValueError('author-GET-status')
   if response.headers.get('Content-Length')is not None and int(response.headers['Content-Length'])>cap['compressed_bytes']:raise ValueError('declared-compressed-cap')
   total=0
   while True:
    remaining=cap['compressed_bytes']-total
    if remaining<=0:raise ValueError('compressed-cap-EOF-not-established')
    b=response.read(min(65536,remaining))
    if not b:break
    output.write(b);total+=len(b)
    state=resources()
    if state['conservative']+cap['floor_bytes']>state['ceiling']or state['tmp_free']<cap['tmp_reserve_bytes']:raise RuntimeError('runtime-resource-floor')
   output.flush();os.fsync(output.fileno())
  r['archive']={'path':str(target),'bytes':target.stat().st_size,'sha256':sha(target)}
  with zipfile.ZipFile(target)as archive:
   entries=archive.infolist()
   if len(entries)>1024 or sum(v.file_size for v in entries)>cap['archive_expanded_bytes']:raise ValueError('expanded-archive-cap')
   names=[v.filename for v in entries if not v.is_dir()]
   if len(names)!=len(set(names))or any(v.flag_bits&1 for v in entries):raise ValueError('duplicate-or-encrypted-entry')
   # Selection uses metadata names only, before member content/labels.
   chosen=[]
   for pattern in[r'l\d+[nr]_\d+\.txt',r'c\d+[nr]\d+[nr]_\d+\.txt',r'tt\d+\.txt']:
    candidates=sorted(name for name in names if re.fullmatch(pattern,pathlib.PurePosixPath(name).name))
    if not candidates:raise ValueError('missing-author-trajectory-class')
    chosen.append(candidates[0])
   if len(set(chosen))!=3:raise ValueError('selection-collision')
   r['archive_inventory']=[{'name':v.filename,'bytes':v.file_size,'compressed_bytes':v.compress_size}for v in entries]
   r['selected']=[]
   for index,name in enumerate(chosen):
    info=archive.getinfo(name)
    if info.file_size>cap['member_bytes']:raise ValueError('member-cap')
    with archive.open(info)as stream:body=stream.read(cap['member_bytes']+1)
    if len(body)!=info.file_size or len(body)>cap['member_bytes']:raise ValueError('member-CRC-size-cap')
    dest=out/('member-'+str(index)+'.txt');dest.write_bytes(body);r['selected'].append({'name':name,'path':str(dest),'bytes':len(body),'sha256':sha(dest),'role':'test'if index==2 else'training'})
   r['directory_and_selected_members_validated']=True
 except BaseException as exc:error=type(exc).__name__+': '+str(exc)
 finally:
  signal.alarm(0);r['final']=resources();r['error']=error;r['elapsed_s']=time.monotonic()-start;r['maxrss_bytes']=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss*1024
  if target.exists():r['retained_archive_or_partial']={'path':str(target),'bytes':target.stat().st_size,'sha256':sha(target)}
  r['oom_deltas']={k:r['final'][k]-r['initial'][k]for k in['oom','oom_kill','oom_group_kill']}
  try:
   if p is not None:guard(p);r['source_final_held']=True
  except BaseException as exc:r['error']=(r['error']or'')+'; final-source-guard:'+str(exc)
  if r['error']is None and r['source_pre_held']and r['source_final_held']and r['directory_and_selected_members_validated']and not any(r['oom_deltas'].values())and r['maxrss_bytes']<=128*1024**2 and r['elapsed_s']<40:r['status']='passed'
  (out/'receipt.json').write_text(json.dumps(r,indent=2)+'\n');print(json.dumps({'status':r['status'],'out':str(out),'error':error,'seconds':r['elapsed_s'],'request_count':r['request_count'],'receipt_sha256':sha(out/'receipt.json')}))
 return 0 if r['status']=='passed'else 1
if __name__=='__main__':raise SystemExit(main())
