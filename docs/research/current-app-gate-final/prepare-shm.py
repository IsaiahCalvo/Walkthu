"""SOURCE PREPARATION ONLY: exact independent copies on existing /dev/shm.

No mount, dependency install, configuration change, hardlink or old output write.
Run only after browser and guest leases end. Preserve failed attempts normally.
"""
import time
START=time.monotonic()
import argparse,hashlib,json,os,shutil,subprocess,signal,gc,resource
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--root',type=Path,required=True);p.add_argument('--main',type=Path,required=True);p.add_argument('--installed',type=Path,required=True);p.add_argument('--dependencies',type=Path,required=True);p.add_argument('--head',required=True);p.add_argument('--output',type=Path,required=True);p.add_argument('--leases-released',action='store_true');a=p.parse_args();assert a.leases_released
root=a.root.resolve();main=a.main.resolve();installed=a.installed.resolve();out=a.output.resolve();assert root.is_relative_to('/dev/shm')and out.is_relative_to('/dev/shm')and not out.exists();out.mkdir(mode=0o700)
G=1024**3;M=1024**2;copies=[];sources=[];omitted=[];aliases={};samples=[];failure=None;copyForecast=None
(out/'receipt.json').write_text(json.dumps({'schema':'walkthu-current-shm-copy/v1','status':'pending','sourceHead':a.head})+'\n')
def interrupted(number,_):raise InterruptedError('signal'+str(number))
signal.signal(signal.SIGTERM,interrupted);signal.signal(signal.SIGINT,interrupted)

def sha(path):
 with Path(path).open('rb')as f:return hashlib.file_digest(f,'sha256').hexdigest()
def meta(path):
 s=Path(path).stat();return{k:getattr(s,k)for k in ['st_dev','st_ino','st_size','st_mtime_ns','st_ctime_ns','st_nlink']}
def git(path,*args):return subprocess.check_output(['git',*args],cwd=path,text=True,timeout=15).strip()
def observe(stage):
 s=dict(x.split()for x in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines());e=dict(x.split()for x in Path('/sys/fs/cgroup/memory.events').read_text().splitlines());own=int(Path('/proc/self/statm').read_text().split()[1])*os.sysconf('SC_PAGE_SIZE')
 r={'elapsedSeconds':time.monotonic()-START,'stage':stage,'conservative':sum(int(s[k])for k in ['anon','shmem','kernel']),'ownPythonRssBytes':own,'ownPythonPeakRssBytes':resource.getrusage(resource.RUSAGE_SELF).ru_maxrss*1024,'oom':{k:int(e[k])for k in ['oom','oom_kill','oom_group_kill']},'free':{d:os.statvfs(d).f_bavail*os.statvfs(d).f_frsize for d in ['/tmp','/workspace','/dev/shm']}};samples.append(r)
 assert r['conservative']+128*M+G<15*G and own<512*M and r['ownPythonPeakRssBytes']<512*M and not any(r['oom'].values())and r['free']['/tmp']>=512*M and r['free']['/workspace']>=128*M and r['free']['/dev/shm']>=512*M
 assert r['elapsedSeconds']<175,'preparation175s work cap'
 return r

def copy_body(src,dst,collection,expected=None):
 if(len(copies)+len(sources))%128==0:observe('copy')
 before=meta(src);body=sha(src)
 if expected is not None:assert body==expected,'installed body differs from retained manifest'
 shutil.copy2(src,dst);after=meta(src);own=meta(dst)
 assert before==after and body==sha(dst)and(before['st_dev'],before['st_ino'])!=(own['st_dev'],own['st_ino'])
 collection.append({'source':str(src),'target':str(dst),'sha256':body,'bytes':own['st_size'],'sourceBeforeAfter':before,'stat':{k:v for k,v in own.items()if k!='st_nlink'}})
 return str(dst)

try:
 first=observe('admission-before-input-metadata');assert first['conservative']+512*M+128*M+G<15*G,'bounded parser512MiB + other128MiB + inside1GiB admission'
 assert git(root,'rev-parse','HEAD')==a.head==git(main,'rev-parse','HEAD')and not git(main,'status','--porcelain','--untracked-files=all')
 assert not any(x.name!='.git'for x in root.iterdir())
 files=git(main,'ls-files').splitlines();manifest=json.loads(a.dependencies.read_bytes());expected={str(Path(r['target'])):r['sha256']for r in manifest['files']};assert expected and all(Path(x).is_relative_to(installed)for x in expected)
 rounded=lambda size:(size+4095)//4096*4096
 sourceRounded=sum(rounded((main/f).stat().st_size)for f in files)
 dependencyRounded=sum(rounded(r['bytes'])for r in manifest['files'])
 # Retain only the bounded body expectation table; release decoded historical
 # stat/alias rows before copying and streaming fresh records.
 del manifest;gc.collect()
 copyForecast={'sourcePageRoundedBytes':sourceRounded,'dependencyPageRoundedBytes':dependencyRounded,'manifestMetadataBytes':128*M,'pythonRssBytes':512*M,'temporaryBuffersAndGitBytes':64*M}
 copyFuture=sum(copyForecast.values())
 assert first['conservative']+copyFuture+128*M+G<15*G,'copy-only body+metadata+parser+temporary forecast; no Node runtime executes here'
 observe('admission-before-first-body-copy')
 # Metadata/JSON128MiB, production output512MiB and live floor512MiB are
 # explicit disk allowances; runtime memory remains separately forecast3GiB.
 diskForecast=sourceRounded+dependencyRounded+128*M+512*M+512*M
 assert first['free']['/dev/shm']>=diskForecast,'staged bodies+metadata+output+live floor'
 subprocess.run(['git','read-tree','HEAD'],cwd=root,check=True,timeout=15)
 sourceLinks=[]
 for relative in files:
  src=main/relative;dst=root/relative;dst.parent.mkdir(parents=True,exist_ok=True)
  if src.is_symlink():dst.symlink_to(os.readlink(src));sourceLinks.append(dst)
  else:copy_body(src,dst,sources)
 for link in sourceLinks:assert link.resolve(strict=True).is_relative_to(root)
 seen=set()
 def dependency_copy(src,dst):
  src=Path(src);assert str(src)in expected,'unexpected regular installed body'
  result=copy_body(src,Path(dst),copies,expected[str(src)]);seen.add(str(src));return result
 def ignore(directory,names):
  refused=set(names)&{'.vite','.vite-temp'};omitted.extend(str(Path(directory)/n)for n in refused);return refused
 directories=['node_modules','apps/web/node_modules','apps/mobile/node_modules','packages/shared/node_modules']
 for relative in directories:
  observe('dependency-tree');target=root/relative;assert not target.exists()
  shutil.copytree(installed/relative,target,symlinks=True,copy_function=dependency_copy,ignore=ignore)
 assert seen==set(expected),'exact installed regular-body inventory coverage'
 # Rebase only fresh copied symlinks after every package target exists. The
 # original/browser alias strings and metadata are not changed.
 for relative in directories:
  for directory,dirs,entries in os.walk(root/relative,followlinks=False):
   for name in dirs+entries:
    alias=Path(directory)/name
    if alias.is_symlink():
     sourceAlias=installed/alias.relative_to(root);resolved=sourceAlias.resolve(strict=True);assert resolved.is_relative_to(installed)
     target=root/resolved.relative_to(installed);alias.unlink();alias.symlink_to(target,target_is_directory=resolved.is_dir());aliases[str(alias)]=str(target)
 for alias,target in aliases.items():assert str(Path(alias).resolve(strict=True))==str(Path(target).resolve(strict=True))and Path(alias).resolve().is_relative_to(root)
 for row in copies+sources:
  assert sha(row['source'])==row['sha256']==sha(row['target'])and meta(row['source'])==row['sourceBeforeAfter']
 assert git(main,'rev-parse','HEAD')==a.head,'main HEAD moved during exact source preparation'
 assert not git(root,'status','--porcelain','--untracked-files=all');observe('post-copy')
except BaseException as e:failure=repr(e)
# Stream bounded individual rows: avoid a second whole 64k-row JSON string.
with(out/'dependencies.json').open('w')as stream:
 stream.write('{\"files\":[\n')
 for i,row in enumerate(copies):stream.write((','if i else'')+json.dumps(row,separators=(',',':'))+'\n')
 stream.write('],\"aliases\":'+json.dumps(aliases)+',\"omitted_generated_caches\":'+json.dumps(omitted)+'}\n')
with(out/'source-materialization.json').open('w')as stream:
 stream.write('[\n')
 for i,row in enumerate(sources):stream.write((','if i else'')+json.dumps(row,separators=(',',':'))+'\n')
 stream.write(']\n')
try:observe('post-streamed-manifests');assert time.monotonic()-START<175,'complete preparation175s cap'
except BaseException as e:failure=failure or'post-manifest:'+repr(e)
receipt={'schema':'walkthu-current-shm-copy/v1','status':'passed'if failure is None else'failed','failure':failure,'sourceHead':a.head,'sourceBodies':len(sources),'sourceBytes':sum(x['bytes']for x in sources),'installedRegularBodies':len(copies),'installedBytes':sum(x['bytes']for x in copies),'dependencyManifestSha256':sha(out/'dependencies.json'),'sourceManifestSha256':sha(out/'source-materialization.json'),'originalInstalledManifestSha256':sha(a.dependencies),'aliases':len(aliases),'samples':samples,'elapsedSeconds':time.monotonic()-START,'bounds':{'copyOnlyForecast':copyForecast,'copyOnlyFutureBytes':sum(copyForecast.values())if copyForecast else None,'afterCopyRuntimeFutureBytes':3*G,'otherFutureBytes':128*M,'insideMarginBytes':G},'limits':['All regular source/dependency bodies copied to independent inode identities on existing /dev/shm; no mount/config/install/hardlink.','Preparation copies all tracked source to avoid default-test fixture/import closure omissions. Git metadata/index is owned separately.','Python RSS is sampled and its OS high-water peak checked against512MiB; short Git subprocess RSS and unsampled global transients remain unknown.','Every source original stat+body is held across preparation; pre-existing/browser bytes, alias paths, cache and outputs are untouched.','This is materialization only, never an application verification result.']}
(out/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n')
if failure is None and time.monotonic()-START>=175:
 failure='complete preparation175s cap after receipt publication';receipt.update(status='failed',failure=failure,elapsedSeconds=time.monotonic()-START);(out/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n')
print(json.dumps({k:v for k,v in receipt.items()if k not in ['samples','limits']}),flush=True);raise SystemExit(0 if failure is None else 1)
