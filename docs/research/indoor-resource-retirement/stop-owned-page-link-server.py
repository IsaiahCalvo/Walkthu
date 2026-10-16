import json,pathlib,os,signal,time
before=json.loads(pathlib.Path('/tmp/walkthu-3016-retirement-before-exact.json').read_text());r={'schema':'walkthu-owned-ui-server-retirement-v1','authorization':'Root explicitly authorized exact owned completed ephemeral page-link server stop; all active lanes confirmed no3016 dependencies.','actions':[]}
def stat(pid):
 try:
  f=pathlib.Path('/proc',str(pid),'stat').read_text().split(') ')[1].split()
  return {'state':f[0],'ppid':int(f[1]),'pgrp':int(f[2]),'session':int(f[3]),'start_ticks':int(f[19])}
 except FileNotFoundError:return None
def memory():
 m={k:int(v) for k,v in (s.split() for s in pathlib.Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())}
 return {'current':int(pathlib.Path('/sys/fs/cgroup/memory.current').read_text()),'conservative_anon_shmem_kernel':sum(m.get(k,0) for k in ['anon','shmem','kernel']),'components':{k:m.get(k,0) for k in ['anon','shmem','kernel','file']},'events':pathlib.Path('/sys/fs/cgroup/memory.events').read_text()}
for pid in [130301,130302,130322]:
 d=stat(pid);expected=before['pids'][str(pid)]
 assert d is not None and d['start_ticks']==expected['start_ticks'] and d['pgrp']==130301 and d['session']==130301,(pid,d)
 assert os.readlink(pathlib.Path('/proc',str(pid),'cwd'))=='/workspace/scratch/page-link-focus/apps/web'
 assert pathlib.Path('/proc',str(pid)).stat().st_uid==os.getuid()
r['before_action_memory']=memory();start=time.monotonic();os.kill(130322,signal.SIGTERM)
r['actions'].append({'pid':130322,'signal':'SIGTERM','verified_start_ticks':before['pids']['130322']['start_ticks'],'reason':'Gracefully stop Next server; allow CLI/bash to exit through their existing child lifecycle.'})
while time.monotonic()-start<20:
 states={str(pid):stat(pid) for pid in [130301,130302,130322]}
 if all(v is None for v in states.values()):break
 time.sleep(.2)
r['observed_wall_s']=time.monotonic()-start;r['after_named_pids']=states
r['named_all_absent']=all(v is None for v in states.values())
r['group_members']=[]
for p in pathlib.Path('/proc').glob('[0-9]*/stat'):
 try:
  f=p.read_text().split(') ')[1].split()
  if int(f[2])==130301:r['group_members'].append({'pid':int(p.parent.name),'state':f[0],'start_ticks':int(f[19])})
 except (OSError,ValueError,IndexError):pass
r['after_memory']=memory();r['time_utc']=time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime())
pathlib.Path('/tmp/walkthu-3016-stop-result.json').write_text(json.dumps(r,indent=2)+'\n');print(json.dumps(r,indent=2))
