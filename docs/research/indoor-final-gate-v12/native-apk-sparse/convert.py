"""One root-authorized sparse materialization change; no source/cache deletion API."""
import hashlib,json,os,pathlib,stat,subprocess,time,uuid
HERE=pathlib.Path(__file__).resolve().parent
plan=json.loads((HERE/'plan.json').read_text());root=pathlib.Path(plan['root']);cones=plan['cones']
start=time.monotonic();out=pathlib.Path('/tmp')/('walkthu-native-apk-sparse-'+str(uuid.uuid4()));out.mkdir(mode=0o700)
result={'schema':'walkthu-native-apk-sparse-result-v1','status':'pending','plan_sha256':hashlib.sha256((HERE/'plan.json').read_bytes()).hexdigest(),'out':str(out),'command_started':False}
def save():
 p=out/'receipt.json';t=p.with_suffix('.pending.json');t.write_text(json.dumps(result,indent=2)+'\n');os.replace(t,p)
def resources():
 m={k:int(v) for k,v in (s.split() for s in pathlib.Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())};e={k:int(v) for k,v in (s.split() for s in pathlib.Path('/sys/fs/cgroup/memory.events').read_text().splitlines())}
 def free(p):s=os.statvfs(p);return s.f_bavail*s.f_frsize
 return {'tmp_free':free('/tmp'),'overlay_free':free('/workspace'),'conservative':sum(m.get(k,0) for k in ['anon','shmem','kernel']),'oom':e['oom'],'oom_kill':e['oom_kill']}
def check():
 if time.monotonic()-start>115:raise TimeoutError('sparse operation120s incl publication')
 v=resources()
 if v['tmp_free']<512*1024**2 or v['overlay_free']<128*1024**2 or v['conservative']>15*1024**3 or v['oom'] or v['oom_kill']:raise RuntimeError('fresh resource reserve')
def git(*args,raw=False):
 check();return subprocess.check_output(['git',*args],cwd=root,text=not raw,timeout=max(.1,110-(time.monotonic()-start)))
ancestors={'.'}
for c in cones:ancestors.update(str(p) for p in pathlib.PurePosixPath(c).parents)
def retained(rel):return str(pathlib.PurePosixPath(rel).parent) in ancestors or any(rel==c or rel.startswith(c+'/') for c in cones)
def protected(rel):return '/' not in rel or any(rel==c or rel.startswith(c+'/') for c in cones)
def metadata(p):
 s=p.lstat();d={'mode':stat.S_IMODE(s.st_mode),'size':s.st_size,'mtime_ns':s.st_mtime_ns,'inode':s.st_ino,'device':s.st_dev,'nlink':s.st_nlink}
 if p.is_symlink():d['link']=os.readlink(p)
 return d
def hashfile(p):
 h=hashlib.sha256()
 if p.is_symlink():h.update(os.readlink(p).encode())
 else:
  with p.open('rb') as f:
   while True:
    b=f.read(1024**2)
    if not b:break
    h.update(b)
 return h.hexdigest()
def snapshot(paths,content=False):
 rows={}
 for i,rel in enumerate(paths):
  if i%200==0:check()
  p=root/rel;d=metadata(p)
  if content:d['sha256']=hashfile(p)
  rows[rel]=d
 return rows
def cache_snapshot():
 # Read metadata only, including .env filenames, never environment contents.
 roots=['node_modules','apps/mobile/.env','apps/mobile/.expo','apps/mobile/android','apps/mobile/node_modules','experiments/android-local-apk/__pycache__',*['apps/mobile/modules/'+n+'/android/build' for n in ['walkthu-arcore-pose','walkthu-camera-handoff','walkthu-indoor-capture','walkthu-vio-assets']]]
 paths=set()
 for rel in roots:
  p=root/rel
  if not p.exists() and not p.is_symlink():continue
  paths.add(rel)
  if p.is_dir() and not p.is_symlink():
   for b,dirs,files in os.walk(p,followlinks=False):
    check()
    for n in dirs+files:paths.add(str((pathlib.Path(b)/n).relative_to(root)))
 return snapshot(sorted(paths))
def write(name,value):
 p=out/(name+'.json');p.write_text(json.dumps(value,separators=(',',':'))+'\n');result[name+'_sha256']=hashlib.sha256(p.read_bytes()).hexdigest();result[name+'_bytes']=p.stat().st_size
try:
 result['before']=resources();save();check()
 assert git('rev-parse','HEAD').strip()==plan['head'] and git('symbolic-ref','HEAD').strip()==plan['ref']
 assert not git('diff','HEAD','--name-only').strip()
 assert git('rev-parse',plan['ref']).strip()==plan['head']
 tracked=[p.decode() for p in git('ls-files','-z',raw=True).split(b'\0') if p]
 keep=[p for p in tracked if retained(p)];remove=[p for p in tracked if not retained(p)]
 untracked=[p.decode() for p in git('ls-files','--others','--exclude-standard','-z',raw=True).split(b'\0') if p]
 ignored=[p.decode() for p in git('ls-files','--others','--ignored','--exclude-standard','-z',raw=True).split(b'\0') if p]
 assert all(protected(p) for p in untracked+ignored),'unknown materialized data outside positive cones'
 before_keep=snapshot(keep,True);before_remove=snapshot(remove,True);cache_before=cache_snapshot()
 write('retained_before',before_keep);write('removed_before',before_remove);write('cache_metadata_before',cache_before)
 result['tracked_count']=len(tracked);result['keep_count']=len(keep);result['remove_count']=len(remove);result['untracked_files_count']=len(untracked);result['ignored_files_count']=len(ignored)
 alias=root/'apps/mobile/android/app/build/intermediates';oldlib=pathlib.Path('/tmp/walkthu-preserved-native-intermediates-2000/merged_native_libs/release/mergeReleaseNativeLibs/out/lib')
 aliases=[root/'node_modules',root/'apps/mobile/node_modules',root/'packages/shared/node_modules',alias,oldlib]
 result['aliases_before']={str(p):metadata(p) for p in aliases if p.exists() or p.is_symlink()}
 assert oldlib.is_symlink() and os.readlink(oldlib)=='/workspace/scratch/walkthu-preserved-merged-native-libs-20261016'
 assert hashfile(HERE/'assess.py')==plan['assessment_script_sha256']
 with (out/'fresh-assessment.log').open('w') as log:
  subprocess.run([os.sys.executable,'-B',str(HERE/'assess.py')],cwd=HERE,stdout=log,stderr=subprocess.STDOUT,check=True,timeout=max(.1,110-(time.monotonic()-start)))
 fresh_path=pathlib.Path('/tmp/walkthu-native-apk-sparse-assessment.json');fresh=json.loads(fresh_path.read_text())
 assert fresh['head']==plan['head'] and fresh['cones']==cones and not fresh['candidate_process_references'] and not fresh['removed_path_dependency_aliases']
 result['fresh_scope']=fresh;write('fresh_assessment',fresh)
 result['immediate_resources']=resources();check()
 # Only normal Git decides tracked skip-worktree materialization. No unlink/rmtree/checkout/build.
 result['command_started']=True;save()
 command=plan['command'];result['argv']=command
 p=subprocess.run(command,cwd=root,input='\n'.join(cones)+'\n',text=True,capture_output=True,timeout=max(.1,110-(time.monotonic()-start)))
 result.update(exit_code=p.returncode,stdout=p.stdout,stderr=p.stderr)
 if p.returncode:raise RuntimeError('normal Git refused; no force/retry')
 after_keep=snapshot(keep,True);write('retained_after',after_keep)
 cache_after=cache_snapshot();write('cache_metadata_after',cache_after)
 assert before_keep==after_keep,'retained tracked identity changed'
 assert cache_before==cache_after,'generated/dependency metadata changed'
 assert all(not (root/p).exists() and not (root/p).is_symlink() for p in remove),'excluded tracked path remained'
 assert git('rev-parse','HEAD').strip()==plan['head'] and git('rev-parse',plan['ref']).strip()==plan['head']
 assert not git('diff','HEAD','--name-only').strip()
 assert [p.decode() for p in git('ls-files','--others','--exclude-standard','-z',raw=True).split(b'\0') if p]==untracked
 result['aliases_after']={str(p):metadata(p) for p in aliases if p.exists() or p.is_symlink()}
 assert result['aliases_before']==result['aliases_after'],'dependency/preservation alias changed'
 result['status']='passed';result['retained_and_cache_exact']=True;result['removed_tracked_absent']=True;result['old_head_and_ref_retained']=True
except Exception as e:result.update(status='failed',error=repr(e))
finally:
 result['after']=resources();result['elapsed_s_before_receipt']=time.monotonic()-start;save()
 print(json.dumps({'status':result['status'],'receipt':str(out/'receipt.json'),'receipt_sha256':hashfile(out/'receipt.json'),'post_receipt_wall_s':time.monotonic()-start,'within120':time.monotonic()-start<=120}),flush=True)
