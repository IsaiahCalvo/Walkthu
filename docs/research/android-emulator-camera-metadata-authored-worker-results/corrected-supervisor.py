import os,sys,time,json,hashlib,uuid,subprocess,signal,ctypes,pathlib
ctypes.CDLL(None).prctl(36,1,0,0,0)
root=pathlib.Path('/workspace/scratch/indoor-emulator-camera-metadata');out=pathlib.Path('/tmp/walkthu-authored-worker-checks')/str(uuid.uuid4());out.mkdir(parents=True);birth=time.monotonic();deadline=birth+max(0,240-(time.time()-1792175437))
node='/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node';dep='/workspace/scratch/indoor-runtime/node_modules'
manifest=json.loads((root/'docs/research/android-emulator-camera-metadata-authored-worker.json').read_text());files=[r['path'] for r in manifest['own']+manifest['reusedSource']]
sha=lambda p:hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest()
pre={p:sha(root/p) for p in files};tools={p:sha(p) for p in [node,dep+'/vitest/vitest.mjs',dep+'/typescript/bin/tsc',dep+'/eslint/bin/eslint.js']}
steps=[('node-controls',[node,'--test','apps/mobile/src/features/capture/authored-worker-fixture.test.mjs'],root),('component-controls',[node,dep+'/vitest/vitest.mjs','run','src/features/capture/IndoorCloudWorkerFixture.test.ts','--maxWorkers=1','--reporter=verbose'],root/'apps/mobile'),('mobile-types',[node,dep+'/typescript/bin/tsc','--noEmit'],root/'apps/mobile'),('scoped-lint',[node,dep+'/eslint/bin/eslint.js','--config','apps/web/eslint.config.mjs','apps/mobile/src/features/capture/IndoorCloudWorkerFixture.tsx','apps/mobile/src/features/capture/IndoorCloudWorkerFixture.test.ts','apps/mobile/src/features/capture/authored-worker-fixture.mjs'],root)]
receipt={'status':'pending','output':str(out),'budget_s':240,'original_phase_birth_unix_seconds':1792175437,'original_failed_receipt':'/tmp/walkthu-authored-worker-checks/06bbbd71-a063-4048-b592-bffab388af23/receipt.json','remaining_s_at_start':deadline-birth,'cpu':[0],'source_commit':'fe51284','source_before':pre,'tools':tools,'contention':'root fullgate CPU1; Activity checks CPU2; native/observer CPU3; shared memory, no performance qualification','steps':[]};path=out/'receipt.json'
def save():path.write_text(json.dumps(receipt,indent=2)+'\n')
save();env=os.environ.copy();env['PATH']=str(pathlib.Path(node).parent)+':'+env['PATH'];env['CI']='1'
for label,cmd,cwd in steps:
 row={'label':label,'command':cmd,'cwd':str(cwd),'status':'pending'};receipt['steps'].append(row);save();start=time.monotonic();log=out/(label+'.log')
 if start>=deadline:row.update(status='not-executed-deadline');save();break
 with log.open('wb') as stream:
  process=subprocess.Popen(cmd,cwd=cwd,env=env,stdout=stream,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=lambda:os.sched_setaffinity(0,{0}))
  row['pid']=process.pid;save()
  try:code=process.wait(timeout=max(.001,deadline-time.monotonic()));row.update(exit_code=code,status='passed' if code==0 else 'failed')
  except subprocess.TimeoutExpired:
   row.update(status='timed-out');os.killpg(process.pid,signal.SIGTERM)
   try:process.wait(timeout=3)
   except subprocess.TimeoutExpired:os.killpg(process.pid,signal.SIGKILL);process.wait(timeout=2)
  finally:
   try:os.killpg(process.pid,signal.SIGKILL)
   except ProcessLookupError:pass
 row.update(wall_s=time.monotonic()-start,log_sha256=sha(log));save()
 if row['status']!='passed':break
end=time.monotonic()+3
while time.monotonic()<end:
 try:
  pid,_=os.waitpid(-1,os.WNOHANG)
  if not pid:break
 except ChildProcessError:break
owned=[]
for entry in pathlib.Path('/proc').iterdir():
 if entry.name.isdigit():
  try:
   stat=(entry/'stat').read_text().split(') ',1)[1].split()
   if int(stat[1])==os.getpid():owned.append({'pid':int(entry.name),'state':stat[0]})
  except (OSError,IndexError):pass
receipt.update(source_after={p:sha(root/p) for p in files},tools_after={p:sha(p) for p in tools},wall_s=time.monotonic()-birth,owned_children=owned)
receipt['passed']=len(receipt['steps'])==4 and all(x['status']=='passed' for x in receipt['steps']) and pre==receipt['source_after'] and tools==receipt['tools_after'] and not owned
receipt['status']='completed' if receipt['passed'] else 'failed';save();print(json.dumps({'output':str(out),'passed':receipt['passed'],'steps':[(s['label'],s['status']) for s in receipt['steps']],'wall_s':receipt['wall_s'],'owned':owned}),flush=True)
