import ctypes,hashlib,json,os,pathlib,signal,subprocess,time,shutil,sys
ctypes.CDLL(None).prctl(36,1,0,0,0)
r=pathlib.Path('/workspace/scratch/page-link-mvp-audit');root=pathlib.Path('/workspace/scratch/indoor-runtime');out=pathlib.Path('/tmp/walkthu-heic-checks');node='/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node'
owned=[r/'apps/web/src/components/viewer/page-links'/n for n in ['heic-page-preview.ts','heic-page-preview.test.ts','page-preview-session.ts','page-preview-session.test.ts','fixtures/authored-page.heic']]
owned.append(r/'apps/web/src/components/viewer/page-links/fixtures/authored-page.rgb')
inputs=owned+[root/'apps/web/src/test/web-storage.ts',root/'apps/web/src/types/heic-decode.d.ts',root/'node_modules/heic-decode/index.js',root/'node_modules/heic-decode/lib.js',pathlib.Path(node),pathlib.Path('/usr/bin/ffmpeg'),out/'vitest.config.mts',out/'tsconfig.json',pathlib.Path(__file__)]
def pins():return {str(p):hashlib.sha256(p.read_bytes()).hexdigest() for p in inputs}
def resources():
 s={p.split()[0]:int(p.split()[1]) for p in pathlib.Path('/sys/fs/cgroup/memory.stat').read_text().splitlines()};e={p.split()[0]:int(p.split()[1]) for p in pathlib.Path('/sys/fs/cgroup/memory.events').read_text().splitlines()}
 return {'conservative':sum(s.get(k,0) for k in ['anon','shmem','kernel']),'oom':e['oom'],'oom_kill':e['oom_kill'],'tmp_free':shutil.disk_usage('/tmp').free,'overlay_free':shutil.disk_usage(r).free}
def group_members(pgid):
 found=[]
 for p in pathlib.Path('/proc').glob('[0-9]*/stat'):
  try:
   f=p.read_text().split(') ')[1].split()
   if int(f[2])==pgid:found.append({'pid':int(p.parent.name),'state':f[0]})
  except (OSError,ValueError,IndexError):pass
 return found
start=time.monotonic();before=resources();record={'schema':'walkthu-heic-preview-checks-v1','start_utc':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),'whole_cap_s':75,'prior_fixture_attempt_wall_s':2.1340714360121638+0.5063250950188376+19.19003012997564+21.492414414009545,'combined_cap_s':120,'cpu':0,'node_heap_mib':256,'contention':'Parent-authorized CPU0; JS compile CPU2 and Mono controls CPU3 may run. No quiet-host latency claim.','before':before,'source_before':pins(),'phases':[],'resource_samples':[]}
assert before['conservative']+256*1024**2<15*1024**3 and before['oom']==0 and before['oom_kill']==0
assert before['tmp_free']>512*1024**2 and before['overlay_free']>128*1024**2
leaf='src/components/viewer/page-links/'
commands=[('reference-rgb',8,['/usr/bin/ffmpeg','-hide_banner','-loglevel','error','-nostdin','-y','-threads','1','-i','/tmp/walkthu-heic-source.png','-frames:v','1','-vf','scale=32:24:flags=area','-filter_threads','1','-threads','1','-pix_fmt','rgb24','-f','rawvideo','-fs','1048576',str(r/'apps/web/src/components/viewer/page-links/fixtures/authored-page.rgb')]),('tests',40,[node,'--max-old-space-size=256',str(root/'node_modules/vitest/vitest.mjs'),'run','--config',str(out/'vitest.config.mts'),'--maxWorkers=1','--no-cache']),('lint',25,[node,'--max-old-space-size=256',str(root/'node_modules/eslint/bin/eslint.js'),*[leaf+n for n in ['heic-page-preview.ts','heic-page-preview.test.ts','page-preview-session.ts','page-preview-session.test.ts']]]),('types',40,[node,'--max-old-space-size=256',str(root/'node_modules/typescript/bin/tsc'),'-p',str(out/'tsconfig.json')])]
try:
 for name,cap,argv in commands[1:]:
  phase={'name':name,'argv':['taskset','-c','0',*argv],'cap_s':cap};record['phases'].append(phase)
  phase_start=time.monotonic();reason=None
  with (out/(name+'.log')).open('w') as log:
   p=subprocess.Popen(phase['argv'],cwd=r/'apps/web',env={**os.environ,'TMPDIR':str(out),'OMP_NUM_THREADS':'1','MAGICK_THREAD_LIMIT':'1'},stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
   phase['pid']=p.pid
   while p.poll() is None:
    now=time.monotonic();res=resources();record['resource_samples'].append({'wall_s':now-start,**res})
    total=sum(f.stat().st_size for f in out.rglob('*') if f.is_file())
    if now-start>72 or now-phase_start>cap:reason='deadline'
    elif res['conservative']+256*1024**2>=15*1024**3 or res['oom']!=before['oom'] or res['oom_kill']!=before['oom_kill']:reason='memory'
    elif res['tmp_free']<512*1024**2 or res['overlay_free']<128*1024**2 or total>16*1024**2:reason='disk'
    if reason:os.killpg(p.pid,signal.SIGTERM);break
    time.sleep(.5)
   try:p.wait(timeout=2)
   except subprocess.TimeoutExpired:os.killpg(p.pid,signal.SIGKILL);p.wait()
  while True:
   try:
    pid,_=os.waitpid(-1,os.WNOHANG)
    if pid==0:break
   except ChildProcessError:break
  phase.update({'exit_code':p.returncode,'wall_s':time.monotonic()-phase_start,'failure':reason,'remaining_group':group_members(p.pid),'log_sha256':hashlib.sha256((out/(name+'.log')).read_bytes()).hexdigest()})
  if p.returncode or reason or phase['remaining_group']:break
  if name=='reference-rgb':
   generated=r/'apps/web/src/components/viewer/page-links/fixtures/authored-page.rgb';inputs.append(generated);record['test_source_before']=pins()
except BaseException as e:record['exception']=repr(e)
record.update({'elapsed_s':time.monotonic()-start,'after':resources(),'source_after':pins()})
record['source_unchanged']=all(record['source_after'].get(k)==v for k,v in record['source_before'].items())
record['test_source_unchanged']=all(record['source_after'].get(k)==v for k,v in record.get('test_source_before',{}).items())
record['passed']=len(record['phases'])==3 and all(p.get('exit_code')==0 and not p.get('failure') and not p.get('remaining_group') for p in record['phases']) and record['source_unchanged'] and record['test_source_unchanged'] and record['elapsed_s']<=75
(out/'receipt.json').write_text(json.dumps(record,indent=2)+'\n')
print(json.dumps({k:v for k,v in record.items() if k not in ['source_before','source_after','test_source_before','resource_samples']}))
