# SPDX-License-Identifier: MIT
"""Finite authored policy checks, exact-source inverse and best-effort RSS ownership."""
import hashlib,importlib.util,json,os,pathlib,signal,subprocess,sys,time,uuid
START=time.monotonic();H=pathlib.Path(__file__).resolve().parent

def digest(path):
 h=hashlib.sha256()
 with pathlib.Path(path).open('rb')as f:
  for b in iter(lambda:f.read(1048576),b''):h.update(b)
 return h.hexdigest()
def ident(pid):
 try:
  b=pathlib.Path('/proc')/str(pid)/'stat';s=b.read_text();v=s[s.rfind(')')+2:].split();return{'pid':pid,'start':v[19],'pgid':int(v[2]),'rss':int(v[21])*os.sysconf('SC_PAGE_SIZE')}
 except FileNotFoundError:return None
def group(pgid):
 rows=[]
 for p in pathlib.Path('/proc').iterdir():
  if p.name.isdigit():
   r=ident(int(p.name))
   if r and r['pgid']==pgid:rows.append(r)
 return rows
def resource():
 p=pathlib.Path('/sys/fs/cgroup');s=dict(x.split()for x in(p/'memory.stat').read_text().splitlines());e=dict(x.split()for x in(p/'memory.events').read_text().splitlines());return{'conservative':sum(int(s[k])for k in['anon','file','kernel']),'ceiling':min(int((p/'memory.max').read_text()),15*1024**3),'tmp_free':os.statvfs('/tmp').f_bavail*os.statvfs('/tmp').f_frsize,**{k:int(e[k])for k in['oom','oom_kill','oom_group_kill']}}
def write(path,value):
 with path.open('x')as f:json.dump(value,f,indent=2);f.write('\n');f.flush();os.fsync(f.fileno())
def main():
 expected=sys.argv[1];assert digest(H/'control-seals.json')==expected
 plan=json.loads((H/'control-seals.json').read_text());out=pathlib.Path('/tmp')/('partial-controls-'+str(uuid.uuid4()));out.mkdir();child=None;error=None;known={};samples=[];peak=0
 record={'schema':'partial-policy-authored-controls/v1','status':'failed','self':ident(os.getpid()),'plan_sha256':expected,'out':str(out),'initial':resource(),'source_pre_post_final_held':False}
 def guard():
  for x in plan['pins']:
   p=pathlib.Path(x['path']);assert str(p.resolve())==x['realpath']and p.stat().st_size==x['bytes']and digest(p)==x['sha256'],'source-tool-guard'
 def interrupted(signum,frame):raise RuntimeError('owner-interrupted')
 signal.signal(signal.SIGTERM,interrupted);signal.signal(signal.SIGINT,interrupted)
 try:
  guard();r=resource();assert r['conservative']+512*1024**2+5*1024**3<r['ceiling'],'admission-memory';assert r['tmp_free']>528*1024**2,'admission-tmp'
  spec=importlib.util.spec_from_file_location('partial_derivation',H/'derive.py');derive=importlib.util.module_from_spec(spec);spec.loader.exec_module(derive);t,a=derive.make();assert t==(H.parent/'visual-features/partial-tracker.js').read_text()and a==(H.parent/'visual-features/partial-feature-observations.js').read_text();record['exact_named_source_derivation']=True
  expected_tests=plan.get('expected_tests',11)
  argv=[plan['node'],'--max-old-space-size=256','--test',*plan.get('test_files',[str(H.parent/'visual-features/partial-tracker.test.js')])];record['argv']=argv
  with(out/'stdout').open('xb')as stdout,(out/'stderr').open('xb')as stderr:
   child=subprocess.Popen(argv,stdout=stdout,stderr=stderr,start_new_session=True,env={**os.environ,'TMPDIR':str(out),'NODE_OPTIONS':''})
   while True:
    now=time.monotonic();rows=group(child.pid)
    for x in rows:known[(x['pid'],x['start'])]=x
    rss=sum(x['rss']for x in rows)+(ident(os.getpid())or{'rss':0})['rss'];peak=max(peak,rss);r=resource();samples.append({'t':now-START,'owned_rss':rss,**r})
    assert rss<=512*1024**2,'owned-memory';assert r['conservative']+1024**3<r['ceiling'],'shared-floor';assert r['tmp_free']>512*1024**2,'tmp-floor'
    assert sum(x.stat().st_size for x in out.iterdir()if x.is_file())<16*1024**2,'output-cap'
    if child.poll()is not None:break
    if now-START>35:raise RuntimeError('work-timeout')
    time.sleep(.1)
   record['exit']=child.returncode
  assert child.returncode==0,'node-tests-nonzero'
  text=(out/'stdout').read_text();assert f'# tests {expected_tests}\n'in text and f'# pass {expected_tests}\n'in text and '# fail 0\n'in text,'actual-test-counts'
  record['tests']=expected_tests;record['pass']=expected_tests;guard();record['source_post_held']=True
 except BaseException as exc:error=type(exc).__name__+':'+str(exc)
 finally:
  if child is not None:
   for sig in[signal.SIGTERM,signal.SIGKILL]:
    if group(child.pid):
     try:os.killpg(child.pid,sig)
     except ProcessLookupError:pass
    try:child.wait(timeout=2)
    except subprocess.TimeoutExpired:pass
   record['remaining_owned']=group(child.pid)
  else:record['remaining_owned']=[]
  try:guard();record['source_final_held']=True
  except BaseException:error=(error or '')+';final-source-guard'
  record.update({'known':list(known.values()),'samples':samples,'owned_peak_rss':peak,'final':resource(),'elapsed_s':time.monotonic()-START,'error':error,'resource_scope':'best-effort sampled Python+owned groups; hashing scope sampled only at boundaries; OS/stdlib DSO closure and outer-shell PID epoch unknown'})
  record['source_pre_post_final_held']=record.get('source_post_held',False)and record.get('source_final_held',False)
  record['oom_deltas']={k:record['final'][k]-record['initial'][k]for k in['oom','oom_kill','oom_group_kill']}
  if error is None and record['source_pre_post_final_held']and not record['remaining_owned']and not any(record['oom_deltas'].values())and record['elapsed_s']<45:record['status']='passed'
  write(out/'receipt.json',record);print(json.dumps({'status':record['status'],'out':str(out),'receipt_sha256':digest(out/'receipt.json'),'error':error,'elapsed_s':record['elapsed_s']}),flush=True)
 return 0 if record['status']=='passed'else 1
if __name__=='__main__':sys.exit(main())
