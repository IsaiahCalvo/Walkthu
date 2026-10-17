"""Execute only the parent's three-tree archival retirement authorization."""
import hashlib,json,os,subprocess,time
from pathlib import Path
HERE=Path(__file__).resolve().parent
ROOT=Path('/workspace/scratch/indoor-runtime')
PLAN=HERE/'approved-three-retirement-plan.json'
OUT=HERE/'approved-three-retirement-result.json'
def sha(b):return hashlib.sha256(b).hexdigest()
def git(p,*a):return subprocess.check_output(['git','-C',str(p),*a],text=True).strip()
def space():return {str(p):os.statvfs(p).f_bavail*os.statvfs(p).f_frsize for p in ['/workspace','/tmp']}
def stamp():return time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime())
def identity(p):
 s=os.lstat(p)
 return {'path':str(p),'device':s.st_dev,'inode':s.st_ino,'mode':s.st_mode,'mtime_ns':s.st_mtime_ns,'link':os.readlink(p)if os.path.islink(p)else None}
def refs(candidate):
 matches=[];unknown=[];checked=0
 for p in Path('/proc').iterdir():
  if not p.name.isdigit():continue
  try:state=(p/'stat').read_text().rsplit(')',1)[1].split()[0]
  except OSError:continue
  if state=='Z':continue
  checked+=1;denied=[]
  def match(kind,t):
   if t==candidate or t.startswith(candidate+'/'):matches.append({'pid':int(p.name),'kind':kind,'path':t})
  for name in ['cwd','exe']:
   try:match(name,os.readlink(p/name))
   except PermissionError:denied.append(name)
   except OSError:pass
  try:fds=list((p/'fd').iterdir())
  except PermissionError:denied.append('fd');fds=[]
  except OSError:fds=[]
  for fd in fds:
   try:match('fd:'+fd.name,os.readlink(fd))
   except PermissionError:denied.append('fd:'+fd.name)
   except OSError:pass
  try:
   for line in(p/'maps').read_text().splitlines():
    if candidate+'/' in line:matches.append({'pid':int(p.name),'kind':'maps','path':line.split(maxsplit=5)[-1]})
  except PermissionError:denied.append('maps')
  except OSError:pass
  if denied:
   try:unknown.append({'pid':int(p.name),'uid':p.stat().st_uid,'fields':denied})
   except OSError:pass
 aliases=[];alias_count=0
 for line in git(ROOT,'worktree','list','--porcelain').splitlines():
  if not line.startswith('worktree '):continue
  w=Path(line[9:])
  if str(w)==candidate:continue
  for rel in ['node_modules','apps/web/node_modules','apps/mobile/node_modules','packages/shared/node_modules']:
   q=w/rel
   if q.is_symlink():items=[q]
   elif(q/'@walkthrough').is_dir()and not(q/'@walkthrough').is_symlink():items=[x for x in(q/'@walkthrough').iterdir()if x.is_symlink()]
   else:items=[]
   for q in items:
    alias_count+=1;t=os.path.realpath(q)
    if t==candidate or t.startswith(candidate+'/'):aliases.append({'path':str(q),'target':t})
 external=[]
 for base in ['/workspace/scratch/basalt-vio-incremental-external/port','/workspace/scratch/basalt-vio-wasm-external/port','/workspace/scratch/basalt-browser-frontend-external/port','/workspace/scratch/basalt-browser-frontend-external/detector-port','/workspace/scratch/basalt-runtime-external/source']:
  stack=[(Path(base),0)];n=0;limit=0 if base.endswith('/source')else 6
  while stack:
   q,depth=stack.pop()
   if q.is_symlink():items=[q]
   elif q.is_dir():items=list(q.iterdir())
   else:items=[]
   for x in items:
    n+=1
    if n>20000:raise RuntimeError('source-alias metadata cap: HOLD')
    if x.is_symlink():
     t=os.path.realpath(x)
     if t==candidate or t.startswith(candidate+'/'):aliases.append({'path':str(x),'target':t})
    elif depth<limit and x.is_dir():stack.append((x,depth+1))
  external.append({'path':base,'entries_checked':n,'max_depth':limit})
 scan=subprocess.run(['git','-C',str(ROOT),'grep','-l','-F',candidate,'HEAD','--','scripts','experiments','apps','packages',':!**/results/**',':!**/*.jsonl',':!**/*.log'],capture_output=True,text=True)
 if scan.returncode not in [0,1]:raise RuntimeError('source scan failed')
 return {'utc':stamp(),'readable_process_matches':matches,'checked_non_zombie_processes':checked,'unreadable_processes':unknown,'known_dependency_aliases_checked':alias_count,'inbound_alias_matches':aliases,'external_source_alias_scan':external,'root_executable_source_matches':scan.stdout.splitlines(),'owner_clearances':'Parent confirms all five lanes current/future CLEAR for exact five original paths; no new owner reported since authorization.','global_absence_claim':False}
def save():
 with OUT.open('w')as f:json.dump(receipt,f,indent=2);f.write('\n');f.flush();os.fsync(f.fileno())
raw=PLAN.read_bytes();assert sha(raw)=='0f1286106245e4fbe9a08adc25aac8373bd84438f70f25a0ab86f1435769391f'
plan=json.loads(raw);assert not OUT.exists()
receipt={'protocol':'walkthu-approved-source-worktree-retirement-result/v1','status':'started','utc_start':stamp(),'plan_sha256':sha(raw),'helper_sha256':sha(Path(__file__).read_bytes()),'authorization':'Parent confirms archive PUSHED to origin feature/indoor-foundation at875bafd0ea81aeb3958dd8b115d124a03aa01992 and explicitly authorizes exact three normal removals. This is parent push confirmation, not a fresh network remote query.','local_remote_tracking_ref_note':'origin/feature/indoor-foundation is stale c848447f31a7739b70d36787ebd099609432ce0a; not used as evidence of current remote state.','root_head':git(ROOT,'rev-parse','HEAD'),'spaces_before':space(),'entries':[],'limitations':['Only known aliases and readable process scopes checked; unreadable UID0 infrastructure remains UNKNOWN.','No force/prune/cache/raw deletion/branch deletion/output binding mutation or process signal.','Observed free-byte change includes concurrent filesystem activity, not guaranteed isolated attribution.']}
protected=['/workspace/scratch/indoor-runtime/apps/web/.next','/tmp/walkthu-root-app-next-preserved-20261016','/tmp/walkthu-preserved-native-intermediates-2000/merged_native_libs/release/mergeReleaseNativeLibs/out/lib','/workspace/scratch/walkthu-preserved-merged-native-libs-20261016']
receipt['protected_aliases_before']=[identity(p)for p in protected]
held=plan['retained_excluded_paths'];receipt['excluded_before']=[{'path':p,'head':git(p,'rev-parse','HEAD'),'ref':git(p,'symbolic-ref','HEAD')}for p in held]
save();started=time.monotonic()
try:
 assert subprocess.run(['git','-C',str(ROOT),'merge-base','--is-ancestor','875bafd0',receipt['root_head']]).returncode==0
 archive_rel=plan['archive_manifest'];assert sha((ROOT/archive_rel).read_bytes())==plan['archive_manifest_sha256']
 for c in plan['candidates']:
  p=c['path'];e={'path':p,'expected_head':c['expected_head'],'retained_branch':c['retained_branch'],'restore_argv':c['restore_argv'],'spaces_before':space(),'utc_start':stamp()};receipt['entries'].append(e);save()
  assert git(p,'rev-parse','HEAD')==git(ROOT,'rev-parse',c['retained_branch'])==c['expected_head']
  assert git(p,'symbolic-ref','HEAD')==c['retained_branch']
  e['status_including_untracked_ignored']=git(p,'status','--porcelain=v1','--untracked-files=all','--ignored=matching');assert not e['status_including_untracked_ignored']
  b=(ROOT/c['archive_path']).read_bytes();assert sha(b)==c['archive_sha256']
  blob=subprocess.check_output(['git','-C',str(ROOT),'cat-file','blob',c['retained_original_blob']]);assert b==blob
  rootblob=subprocess.check_output(['git','-C',str(ROOT),'show','HEAD:'+c['archive_path']]);assert rootblob==b
  e['archive']={'path':c['archive_path'],'sha256':sha(b),'original_blob':c['retained_original_blob'],'exact_archive_and_original_equal':True}
  e['references']=refs(p);save()
  assert not any(e['references'][k]for k in ['readable_process_matches','inbound_alias_matches','root_executable_source_matches']),'live reference: HOLD'
  assert all(x['uid']==0 and x['pid']in[221,274]for x in e['references']['unreadable_processes']),'new unreadable scope: HOLD'
  e['command']=c['remove_argv'];save()
  t=time.monotonic();r=subprocess.run(c['remove_argv'],capture_output=True,text=True,timeout=30)
  e.update(exit_code=r.returncode,stdout=r.stdout,stderr=r.stderr,command_wall_s=time.monotonic()-t,spaces_after=space());save()
  assert r.returncode==0,'normal Git refused; no retry/force'
  assert not os.path.lexists(p)
  e['retained_head_after']=git(ROOT,'rev-parse',c['retained_branch']);assert e['retained_head_after']==c['expected_head']
  e['registered_after']=('worktree '+p)in git(ROOT,'worktree','list','--porcelain').splitlines();assert not e['registered_after']
  assert subprocess.check_output(['git','-C',str(ROOT),'cat-file','blob',c['retained_original_blob']])==b
  e['observed_overlay_delta_bytes']=e['spaces_after']['/workspace']-e['spaces_before']['/workspace'];e['status']='removed-normally-ref-and-archive-retained';e['utc_end']=stamp();save()
 receipt['protected_aliases_after']=[identity(p)for p in protected];assert receipt['protected_aliases_before']==receipt['protected_aliases_after']
 receipt['excluded_after']=[{'path':p,'head':git(p,'rev-parse','HEAD'),'ref':git(p,'symbolic-ref','HEAD')}for p in held];assert receipt['excluded_after']==receipt['excluded_before']
 receipt['status']='completed'
except Exception as ex:receipt['status']='failed-or-held';receipt['error']=str(ex)
finally:
 receipt['spaces_after']=space();receipt['observed_overlay_delta_bytes']=receipt['spaces_after']['/workspace']-receipt['spaces_before']['/workspace'];receipt['elapsed_s']=time.monotonic()-started;receipt['utc_end']=stamp();save()
print(json.dumps({'status':receipt['status'],'spaces_before':receipt['spaces_before'],'spaces_after':receipt['spaces_after'],'observed_overlay_delta_bytes':receipt['observed_overlay_delta_bytes'],'entries':[{'path':x['path'],'exit_code':x.get('exit_code'),'status':x.get('status')}for x in receipt['entries']],'error':receipt.get('error')}))
raise SystemExit(0 if receipt['status']=='completed'else 1)
