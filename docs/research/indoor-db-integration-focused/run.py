import os,time,json,subprocess,signal,hashlib,pathlib,traceback
r=pathlib.Path(__file__).parent;w=pathlib.Path('/workspace/scratch/indoor-db-integration-plan');app=w/'apps/web';root=pathlib.Path('/workspace/scratch/indoor-runtime')
files=['apps/web/vitest.config.ts']+[str(p.relative_to(w)) for p in app.glob('src/lib/*-postgres.test.ts')]+['package-lock.json','apps/web/package.json']
def hashes():return {f:hashlib.sha256((w/f).read_bytes()).hexdigest() for f in files}
out={'source_commit':subprocess.check_output(['git','rev-parse','HEAD'],cwd=w,text=True).strip(),'before':hashes(),'steps':[],'passed':False};born=time.monotonic()
def save(): (r/'receipt.json').write_text(json.dumps(out,indent=2))
def run(name,cmd,deadline):
 s={'stage':name,'command':cmd,'status':'pending'};out['steps'].append(s);save();start=time.monotonic()
 with (r/(name+'.log')).open('w') as f:
  p=subprocess.Popen(cmd,cwd=app,env={**os.environ,'VITEST_MAX_WORKERS':'1','CI':'1'},stdout=f,stderr=subprocess.STDOUT,start_new_session=True)
  s['pid']=p.pid;save()
  try:s['exit_code']=p.wait(timeout=max(.01,deadline-time.monotonic()))
  except subprocess.TimeoutExpired:
   s['timed_out']=True;os.killpg(p.pid,signal.SIGTERM)
   try:p.wait(2)
   except subprocess.TimeoutExpired:os.killpg(p.pid,signal.SIGKILL);p.wait()
   s['exit_code']=p.returncode
  try:os.killpg(p.pid,0);s['group_present_after_leader']=True;os.killpg(p.pid,signal.SIGTERM)
  except ProcessLookupError:s['group_present_after_leader']=False
 s['elapsed_seconds']=time.monotonic()-start;s['status']='passed' if s['exit_code']==0 and not s.get('timed_out') else 'failed';save()
 if s['status']!='passed':raise RuntimeError(name+' failed')
try:
 run('collection',['node',str(r/'collect.mjs')],time.monotonic()+60)
 selected_start=time.monotonic();deadline=selected_start+180
 pattern='refuses live ledger identities orphaned from parents and tombstones|fails closed before mutation when KAL-353 or KAL-358 catalog state drifts|keeps one SQL built-in manifest in exact parity with the runtime'
 run('selected-three',['node',str(root/'node_modules/vitest/vitest.mjs'),'run','--project','postgres-integration','src/lib/audio-rollout-postgres.test.ts','src/lib/imported-pdf-annotation-edits-postgres.test.ts','src/lib/transcript-cleanup-postgres.test.ts','-t',pattern,'--reporter=verbose','--reporter=json','--outputFile.json='+str(r/'selected-three.json')],deadline)
 selected=json.loads((r/'selected-three.json').read_text())
 if selected['numPassedTests']!=3 or selected['numFailedTests']!=0:raise RuntimeError('selected denominator mismatch')
 run('scoped-lint',['node',str(root/'node_modules/eslint/bin/eslint.js'),'vitest.config.ts',*[str(p.relative_to(app)) for p in app.glob('src/lib/*-postgres.test.ts')]],deadline)
 out['selected_phase_elapsed_seconds']=time.monotonic()-selected_start;out['passed']=True
except BaseException as e:out['error']=repr(e);out['traceback']=traceback.format_exc()
finally:
 out['after']=hashes();out['source_unchanged']=out['before']==out['after'];out['elapsed_seconds']=time.monotonic()-born
 out['live_owned_processes']=[]
 pids={s.get('pid') for s in out['steps']}
 for d in pathlib.Path('/proc').iterdir():
  if d.name.isdigit():
   try:
    st=(d/'stat').read_text().rsplit(')',1)[1].split();pgid=int(st[2]);state=st[0]
    if pgid in pids and state!='Z':out['live_owned_processes'].append(int(d.name))
   except (FileNotFoundError,ProcessLookupError,ValueError,PermissionError):pass
 out['passed']=out['passed'] and out['source_unchanged'] and not out['live_owned_processes'];save();print(json.dumps(out,indent=2))
raise SystemExit(0 if out['passed'] else 1)
