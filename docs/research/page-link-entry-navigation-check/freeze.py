"""Fresh source/tool pinning only; no Node/tests/SDK or application changes."""
import hashlib,json,os,resource,subprocess,uuid
from pathlib import Path
M=1024**2;resource.setrlimit(resource.RLIMIT_AS,(128*M,128*M));os.sched_setaffinity(0,{1})
H=Path(__file__).resolve().parent;R=Path('/workspace/scratch/indoor-page-link-entry-navigation');ROOT=Path('/workspace/scratch/indoor-runtime')
def guard():
 s=dict(x.split()for x in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines());e=dict(x.split()for x in Path('/sys/fs/cgroup/memory.events').read_text().splitlines());assert not any(int(e[k])for k in('oom','oom_kill','oom_group_kill'))and sum(int(s[k])for k in('anon','shmem','kernel'))+2048*M<15*1024**3
 assert all(os.statvfs(p).f_bavail*os.statvfs(p).f_frsize>=b for p,b in(('/tmp',512*M),('/workspace',128*M)))
def pin(f):
 guard();f=Path(f);a=f.stat()
 with f.open('rb')as stream:sha=hashlib.file_digest(stream,'sha256').hexdigest()
 b=f.stat();assert(a.st_dev,a.st_ino,a.st_size,a.st_mtime_ns,a.st_ctime_ns)==(b.st_dev,b.st_ino,b.st_size,b.st_mtime_ns,b.st_ctime_ns)
 return {'bytes':b.st_size,'sha256':sha,'realpath':str(f.resolve(strict=True))}
def files(root):
 return [root/os.fsdecode(x)for x in subprocess.check_output(['git','-C',str(root),'ls-files','-z'],timeout=15).split(b'\0')if x]
def main():
 guard();green='3ba1c9d6';red='e6f215bcdc50afa727e9d40739fae4ae2c187c32';test='src/components/viewer/walkthrough-viewer.smoke.test.tsx';leaf=R/'apps/web/src/components/viewer/page-links/page-link-focus-view.tsx';node=Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node');pins={}
 for f in files(R):
  rel=str(f.relative_to(R))
  if f.is_file()and f.suffix in('.ts','.tsx','.js','.mjs','.cjs','.css')and any(rel.startswith(x+'/')for x in('apps/web/src','packages/shared/src','experiments/visual-features','experiments/native-auxiliary-adapter')):pins[str(f)]=pin(f)
 # Installed shared package resolves to ROOT through workspace aliases, not this checkout.
 for f in files(ROOT):
  if str(f.relative_to(ROOT)).startswith('packages/shared/src/')and f.suffix in('.ts','.tsx','.js'):pins[str(f)]=pin(f)
 for f in(node,H/'run.py',H/'freeze.py',R/'package.json',R/'package-lock.json',R/'apps/web/package.json',R/'apps/web/vitest.config.ts',R/'apps/web/eslint.config.mjs',R/'apps/web/tsconfig.json',R/'packages/shared/package.json'):pins[str(f)]=pin(f)
 packages=['vitest','@vitest','vite','jsdom','react','react-dom','@testing-library','eslint','eslint-config-next','@next/eslint-plugin-next','typescript-eslint','@typescript-eslint','@eslint','eslint-plugin-react','eslint-plugin-react-hooks','eslint-plugin-jsx-a11y','esbuild','@esbuild','rollup','@rollup']
 for name in packages:
  package=ROOT/'node_modules'/name
  assert package.is_dir(),'missing-known-installed-package:'+name
  for f in package.rglob('*'):
   if f.is_file()and not f.is_symlink()and not any(x in f.parts for x in('node_modules','.vite','.vite-temp')):pass
   # The absolute prefix contains node_modules: only reject nested dependencies/cache here.
   if f.is_file()and not f.is_symlink()and not any(x in f.relative_to(package).parts for x in('node_modules','.vite','.vite-temp')):pins[str(f)]=pin(f)
 aliases=[]
 for f in(R/'node_modules',R/'apps/web/node_modules'):
  s=f.lstat();assert f.is_symlink();aliases.append({'path':str(f),'identity':[s.st_dev,s.st_ino,os.readlink(f)]})
 base=Path('/workspace/scratch/page-link-entry-navigation-external')/('batch-'+uuid.uuid4().hex);base.mkdir(parents=True,mode=0o700)
 common={'schema':'walkthu-page-link-entry-frozen-check/v1','source_root':str(R),'pins':pins,'aliases':aliases,'cwd':str(R/'apps/web'),'test_name':'keeps link controls available when the sheet rail interrupts entry animation','Node_heap_MiB':256,'whole_s':120,'worker_cap_s':100,'case_cap_ms':10000,'own_forecast_bytes':512*M,'other_forecast_bytes':1536*M,'joint_future_bytes':2048*M,'no_browser_or_fullviewer_claim':True,'dynamic_loaded_dependency_closure':'UNKNOWN beyond pinned package/tool/source closure'}
 argv=[str(node),'--max-old-space-size=256',str(R/'node_modules/vitest/vitest.mjs'),'run','--project','unit',test,'--testNamePattern',common['test_name'],'--maxWorkers','1','--no-file-parallelism','--no-cache','--reporter=default','--reporter=json','--outputFile={OUT}/result.json']
 heads={phase:subprocess.check_output(['git','-C',str(R),'rev-parse',ref],text=True,timeout=15).strip()for phase,ref in(('red',red),('green',green),('lint',green))}
 index={}
 for phase in('red','green','lint'):
  p=dict(common,phase=phase,source_commit=heads[phase],output=str(base/phase),argv=argv)
  if phase=='red':
   original=subprocess.check_output(['git','-C',str(R),'show','2866c8166d13adda6122cd27cb1b4ce4d4f7718c:apps/web/src/components/viewer/page-links/page-link-focus-view.tsx'],timeout=15);p['pins']=dict(pins);p['pins'][str(leaf)]={**pins[str(leaf)],'bytes':len(original),'sha256':hashlib.sha256(original).hexdigest()}
  if phase=='lint':p['argv']=[str(node),'--max-old-space-size=256',str(R/'node_modules/eslint/bin/eslint.js'),'src/components/viewer/page-links/page-link-focus-view.tsx',test]
  body=(json.dumps(p,indent=2)+'\n').encode();f=base/(phase+'-plan.json');f.write_bytes(body);index[phase]={'path':str(f),'sha256':hashlib.sha256(body).hexdigest(),'source_commit':heads[phase],'pins':len(p['pins'])}
 (base/'index.json').write_text(json.dumps(index,indent=2)+'\n');guard();print(json.dumps({'batch':str(base),'plans':index}))
if __name__=='__main__':main()
