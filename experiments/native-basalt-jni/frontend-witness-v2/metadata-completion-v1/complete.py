"""MIT. Child-free exact saved-output reconciliation; no compiler/control/kernel rerun."""
import argparse,hashlib,json,os,re,shlex,signal,stat,struct,time
from pathlib import Path
START=time.monotonic();H=Path(__file__).resolve().parent;PRIOR=209.960
p=argparse.ArgumentParser();p.add_argument('--plan-sha256',required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args();body=(H/'stage-plan.json').read_bytes();assert hashlib.sha256(body).hexdigest()==a.plan_sha256;plan=json.loads(body);out=a.output;out.mkdir(mode=0o700,exist_ok=False)
r={'schema':'walkthu-native-v2-saved-metadata-completion/v1','status':'failed','prior_actual_failed_wall_s':PRIOR,'original180_result':'FAILED','original_outer_zombie_not_hidden':True,'estimator_executed':False,'Android_executed':False,'new_controls_or_compiler_jobs':0,'native_qualified':False,'memory':[]};baseline=None;last=None

def save():
 r['elapsed_s_lower_bound']=time.monotonic()-START;r['cumulative_elapsed_s_lower_bound']=PRIOR+r['elapsed_s_lower_bound'];(out/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
def sample(force=False):
 global baseline,last
 now=time.monotonic()
 if not force and last is not None and now-last<.5:return
 cg=Path('/sys/fs/cgroup');s=dict((k,int(v))for k,v in map(str.split,(cg/'memory.stat').read_text().splitlines()));e=dict((k,int(v))for k,v in map(str.split,(cg/'memory.events').read_text().splitlines()));row={'at_s':now-START,'conservative_bytes':sum(s.get(k,0)for k in ['anon','shmem','kernel','file_dirty','file_writeback']),'oom':e['oom'],'oom_kill':e['oom_kill'],'sample_gap_s':None if last is None else now-last};last=now;r['memory'].append(row)
 if baseline is None:baseline=row
 if row['conservative_bytes']>=15*1024**3 or any(row[k]>baseline[k]for k in ['oom','oom_kill']):raise RuntimeError('shared-memory-or-OOM-guard')
 for root,reserve in [('/workspace',128*1024**2),('/tmp',512*1024**2)]:
  fs=os.statvfs(root)
  if fs.f_bavail*fs.f_frsize<reserve:raise RuntimeError('disk-reserve')
def bound():
 if time.monotonic()-START>=80 or PRIOR+time.monotonic()-START>=300:raise TimeoutError('metadata-and-cumulative-cap')
 sample()
def sha(path):
 d=hashlib.sha256()
 with Path(path).open('rb')as f:
  for b in iter(lambda:f.read(1024**2),b''):bound();d.update(b)
 return d.hexdigest()
def verify(path,wanted):
 bound();q=Path(path)
 if str(q.resolve())!=wanted['realpath']or q.stat().st_size!=wanted['bytes']or sha(q)!=wanted['sha256']:raise ValueError('saved-source-output-body-or-alias-drift:'+str(path))
def exact_json(path,wanted):
 if sha(path)!=wanted:raise ValueError('exact-metadata-bytes')
 return json.loads(Path(path).read_bytes())
def guard():
 if sha(H/'stage-plan.json')!=a.plan_sha256:raise ValueError('immutable-stage-plan')
 for name,v in plan['source_tool_pins'].items():verify(name,v)
 for name,v in inventory.items():verify(name,v)
 for name,v in plan['small_source_pins'].items():verify(name,v)
def old_groups():
 rows=[]
 for pg in plan['old_job_PGs']:
  try:os.killpg(pg,0);absent=False
  except ProcessLookupError:absent=True
  rows.append({'PGID':pg,'absent':absent})
 if not all(v['absent']for v in rows):raise ValueError('old-inner-process-group-not-absent')
 members=[]
 for p in Path('/proc').iterdir():
  bound()
  if not p.name.isdecimal():continue
  try:
   raw=(p/'stat').read_text();s=raw[raw.rfind(')')+2:].split()
   if int(s[2])==426915:members.append({'PID':int(p.name),'state':s[0],'PPID':int(s[1]),'PGID':int(s[2]),'start_ticks':int(s[19])})
  except (FileNotFoundError,ProcessLookupError):continue
 if members not in [[],[{'PID':426916,'state':'Z','PPID':1,'PGID':426915,'start_ticks':18075869}]]:raise ValueError('unexpected-original-group-member-no-signalling')
 return {'old12_job_groups':rows,'old_outer_group_members':members,'old_outer_group_absent':not members,'known_zombie_only_accepted_as_prior_failed_residue':bool(members),'no_signalling':True}
inventory={};canonical={};save()
try:
 signal.signal(signal.SIGTERM,lambda *_:(_ for _ in ()).throw(InterruptedError('owned-termination')))
 inventory=exact_json(plan['saved_output_inventory']['path'],plan['saved_output_inventory']['sha256'])
 for value in plan['source_tool_pins'].values():
  v={k:value[k]for k in ['bytes','sha256','realpath']};key=v['realpath']
  if key in canonical and canonical[key]!=v:raise ValueError('conflicting-canonical-source-pins')
  canonical[key]=v
 r['actual_CPU_affinity']=sorted(os.sched_getaffinity(0))
 if r['actual_CPU_affinity']!=plan['declared_CPU_affinity']:raise ValueError('exact-CPU3-affinity')
 sample(True);guard();r['source_and_output_pre_guard']=True;r['old_group_pre_observation']=old_groups()
 receipt=exact_json(plan['old_pending_receipt']['path'],plan['old_pending_receipt']['sha256'])
 if receipt['status']!='pending'or receipt['source_pre_guard']is not True or len(receipt['phases'])!=12:raise ValueError('exact-original-pending-run-required')
 for row in receipt['phases']:
  if row.get('exit_code')!=0 or row['cleanup']['remaining_owned_children']or row['group']['absent']is not True:raise ValueError('actual12-inner-jobs-and-cleanup-required')
  log=Path(plan['old_output'])/(row['name']+'.log')
  if sha(log)!=row['log_sha256']:raise ValueError('actual-original-inner-log-hash')
 # Construct this canonical set once, outside every actual-header loop.
 admitted={v['realpath']for v in plan['source_tool_pins'].values()};actual={};depfiles=[]
 for dep in sorted(Path(plan['old_output']).glob('*.d')):
  bound();text=dep.read_text().replace('\\\n',' ')
  if ':'not in text:raise ValueError('actual-dependency-framing')
  paths={str((Path(v)if Path(v).is_absolute()else Path(plan['old_cwd'])/v).resolve())for v in shlex.split(text.split(':',1)[1])}
  for raw in paths:
   bound();q=Path(raw)
   if q.is_relative_to(Path(plan['old_output'])):
    if q.is_symlink()or raw not in inventory:raise ValueError('unlisted-generated-actual-header')
    wanted=inventory[raw]
   else:
    if raw not in admitted:raise ValueError('unadmitted-actual-contract-header:'+raw)
    wanted=canonical[raw]
   verify(raw,wanted);actual[raw]=wanted
  depfiles.append({'path':str(dep),'sha256':sha(dep),'header_count':len(paths)})
 if len(depfiles)!=5:raise ValueError('exact-five-actual-contract-depfiles')
 h=Path(plan['old_output']);cpp=(h/'host-controls.log').read_text();tap=(h/'proof-controls.log').read_text();counts={k:int(re.search(r'^# '+k+r' (\d+)$',tap,re.M).group(1))for k in ['tests','pass','fail','skipped']}
 if 'authored_contract_checks=25 estimator_executed=false native_qualified=false'not in cpp or cpp.count('\nok ')+int(cpp.startswith('ok '))!=25 or counts!={'tests':30,'pass':30,'fail':0,'skipped':0}:raise ValueError('exact-saved55-controls')
 symbols=re.findall(r'Java_org_walkthu_nativebasalt_NativeBatchV2_\w+',(h/'org_walkthu_nativebasalt_NativeBatchV2.h').read_text())
 if len(symbols)!=5 or set(symbols)!={'Java_org_walkthu_nativebasalt_NativeBatchV2_'+v for v in ['create','creation','submit','pump','close']}:raise ValueError('actual-generated-five-v2-JNI-symbols')
 objects=[]
 for name,machine in [('x86_64-jni.o',62),('x86_64-witness.o',62),('arm64-jni.o',183),('arm64-witness.o',183)]:
  b=(h/name).read_bytes()
  if len(b)<64 or b[:6]!=b'\x7fELF\x02\x01'or struct.unpack_from('<HH',b,16)!=(1,machine):raise ValueError('actual-compile-only-ELF-object')
  objects.append({'name':name,**inventory[str(h/name)],'ELF_type':'REL','machine':machine,'loaded':False})
 r.update(status='passed-saved-inner55-and-metadata-only-original-wholeFAILED',actual_control_counts={'CPP_pass':25,'TS':counts},actual_compiled_objects=objects,actual_dependency_files=depfiles,actual_header_count=len(actual),old_inner12_exit0=True,own_RSS_coverage='UNKNOWN;512MiB is forecast only',original_postguard_scope='new observation after original timeout, not a retroactive original terminal')
 (out/'actual-header-closure.json').write_text(json.dumps(actual,indent=2)+'\n');r['actual_header_closure_sha256']=sha(out/'actual-header-closure.json')
except BaseException as e:r.update(status='failed',error={'type':type(e).__name__,'reason':str(e)[:400]})
finally:
 try:guard();r['source_and_output_post_guard']=True;r['old_group_post_observation']=old_groups();sample(True)
 except BaseException as e:r.update(status='failed',source_and_output_post_guard=False,post_error={'type':type(e).__name__,'reason':str(e)[:400]})
 save()
try:bound();sample(True)
except BaseException as e:r.update(status='failed',post_publication_error=type(e).__name__);save()
terminal={'status':r['status'],'receipt_sha256':sha(out/'receipt.json'),'post_publication_s_lower_bound':time.monotonic()-START,'cumulative_lower_bound':PRIOR+time.monotonic()-START,'original_whole_result':'FAILED','control_or_compiler_reruns':0,'outer_actual_exit_and_reaping_required':True};print(json.dumps(terminal),flush=True)
try:bound()
except BaseException:raise SystemExit(1)
raise SystemExit(0 if r['status'].startswith('passed-')else 1)
