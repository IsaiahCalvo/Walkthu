import datetime,hashlib,json,os,pathlib,signal,subprocess,time,uuid
source=pathlib.Path('/workspace/scratch/indoor-android-capture/apps/mobile/modules/walkthu-indoor-capture/stage-b');expected='819ab3eb9af56dd93b349fa245720941f9702f28a6fbbfe352af73b6374b998e'
out=pathlib.Path('/tmp/walkthu-android-b0-controls')/str(uuid.uuid4());out.mkdir();start=time.monotonic();r={'state':'pending','scope':'nineteen tiny authored archive, managed-proxy,32-slot admission,cache identity and exact SDK metadata and official RN redirect-host controls; no SDK/compiler/external network','source_freeze':expected,'started_utc':datetime.datetime.now(datetime.timezone.utc).isoformat()};child=None

def save():
 p=out/'receipt.tmp';p.write_text(json.dumps(r,indent=2)+'\n');os.replace(p,out/'receipt.json')
def check():
 raw=(source/'source-freeze-b0.json').read_bytes()
 if hashlib.sha256(raw).hexdigest()!=expected:raise RuntimeError('freeze identity')
 obj=json.loads(raw)
 for row in obj['inputs']:
  if hashlib.sha256(pathlib.Path(row['path']).read_bytes()).hexdigest()!=row['sha256']:raise RuntimeError('source identity')
 return len(obj['inputs'])
save()
try:
 r['verified_inputs']=check();log=out/'controls.log';env=os.environ.copy();env['PYTHONDONTWRITEBYTECODE']='1'
 with log.open('wb') as sink:
  argv=['python','-m','unittest','discover','-s',str(source),'-p','test_*.py','-v'];r['argv']=argv
  child=subprocess.Popen(argv,stdout=sink,stderr=subprocess.STDOUT,env=env,start_new_session=True);r['group']=child.pid;save()
  r['exit_code']=child.wait(timeout=12)
 r['state']='passed' if r['exit_code']==0 else 'failed'
except BaseException as error:r.update(state='failed',error=type(error).__name__+':'+str(error),exit_code=1)
finally:
 if child and child.poll() is None:
  os.killpg(child.pid,signal.SIGKILL);child.wait(timeout=2)
 if child:
  members=[]
  for entry in pathlib.Path('/proc').iterdir():
   if entry.name.isdigit():
    try:
     raw=(entry/'stat').read_text();f=raw[raw.rfind(')')+2:].split()
     if int(f[2])==child.pid:members.append({'pid':int(entry.name),'state':f[0]})
    except (OSError,ValueError,IndexError):pass
  r['remaining_group']=members
  if members:r.update(state='failed',exit_code=1)
 try:r['source_after_verified_inputs']=check()
 except BaseException as error:r.update(state='failed',exit_code=1,post_error=str(error))
 if (out/'controls.log').exists():r['log_sha256']=hashlib.sha256((out/'controls.log').read_bytes()).hexdigest()
 r['elapsed_s']=time.monotonic()-start
 if r['elapsed_s']>20:r.update(state='failed',exit_code=1,error='whole20s bound')
 save()
print(out/'receipt.json');print(json.dumps(r));raise SystemExit(r['exit_code'])
