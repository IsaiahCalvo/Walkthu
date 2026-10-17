import os,sys,subprocess,time,json,hashlib,pathlib,signal
root=pathlib.Path('/workspace/scratch/indoor-streaming-tracker'); out=pathlib.Path('/tmp/walkthu-optional320-targeted-v1'); node=pathlib.Path('/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin/node')
paths=[]
for folder in ['experiments/visual-features','experiments/visual-descriptor-recovery','experiments/ordinal-monocular-map-recovery','experiments/ordinal-monocular-streaming-tracking','experiments/ordinal-monocular-streaming-bootstrap','experiments/ordinal-monocular-tracking-v2','experiments/ordinal-monocular-vo','experiments/ordinal-monocular-vo-v2','experiments/ordinal-streaming-lineage','experiments/ordinal-monocular-map-extension','experiments/ordinal-monocular-map-third-view','experiments/ordinal-monocular-live-session','experiments/ordinal-monocular-plan-session','experiments/ordinal-three-fix-plan-registration','experiments/iphone-motion-check/camera-observations','apps/mobile/src/indoor/live-gauge','packages/shared/src']:
 paths += [p for p in (root/folder).rglob('*') if p.is_file() and '.git' not in p.parts]
paths += [root/'package.json',root/'apps/mobile/package.json',root/'experiments/iphone-motion-check/package.json',node]
def sha(p):
 h=hashlib.sha256()
 with p.open('rb') as f:
  for chunk in iter(lambda:f.read(65536),b''):h.update(chunk)
 return h.hexdigest()
manifest=[{'path':str(p),'sha256':sha(p),'bytes':p.stat().st_size} for p in sorted(set(paths))]
(out/'inputs.json').write_text(json.dumps(manifest,indent=2)+'\n')
dependencies=pathlib.Path('/workspace/scratch/indoor-runtime/node_modules')
link=root/'node_modules'
if link.exists() or link.is_symlink():raise RuntimeError('own dependency link occupied')
link.symlink_to(dependencies,target_is_directory=True)
commands=[
 [str(node),'--max-old-space-size=256','--test','--test-concurrency=1','experiments/ordinal-monocular-live-session/session.test.mjs','experiments/ordinal-monocular-plan-session/live-session.test.mjs'],
 [str(node),'--max-old-space-size=256',str(dependencies/'vitest/vitest.mjs'),'run','--config',str(out/'vitest.config.mjs'),'src/indoor/phone-lab-camera.test.ts','src/indoor/phone-lab.test.ts'],
 [str(node),'--max-old-space-size=384',str(dependencies/'typescript/bin/tsc'),'--project','packages/shared/tsconfig.json','--noEmit'],
 [str(node),'--max-old-space-size=256',str(dependencies/'typescript/bin/tsc'),'--noEmit','--target','ES2022','--module','ESNext','--moduleResolution','Bundler','--strict','--skipLibCheck','apps/mobile/src/indoor/live-gauge/consumer.d.mts'],
 [str(node),'--max-old-space-size=256',str(dependencies/'eslint/bin/eslint.js'),'packages/shared/src/indoor/phone-lab-camera.ts','packages/shared/src/indoor/phone-lab-camera.test.ts']
]
cmd=['taskset','-c','1',str(node),'--max-old-space-size=32',str(out/'sequence.cjs')]
(out/'commands.json').write_text(json.dumps(commands,indent=2)+'\n')
(out/'sequence.cjs').write_text("const {spawnSync}=require('node:child_process'),fs=require('node:fs');const commands=JSON.parse(fs.readFileSync("+json.dumps(str(out/'commands.json'))+"));for(let i=0;i<commands.length;i++){console.log('STAGE',i+1);const [bin,...args]=commands[i];const r=spawnSync(bin,args,{stdio:'inherit',env:process.env});if(r.status!==0)process.exit(r.status??1);}")
events=lambda:dict((line.split()[0],int(line.split()[1])) for line in pathlib.Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
def shared():
 d=dict((a,int(b)) for a,b in (line.split() for line in pathlib.Path('/sys/fs/cgroup/memory.stat').read_text().splitlines()))
 return d.get('anon',0)+d.get('shmem',0)+d.get('kernel',0)
def group(pg):
 total=0; pids=[]
 for p in pathlib.Path('/proc').iterdir():
  if not p.name.isdigit():continue
  try:
   s=(p/'stat').read_text();f=s[s.rfind(')')+2:].split()
   if int(f[2])==pg:total+=int(f[21])*os.sysconf('SC_PAGE_SIZE');pids.append(int(p.name))
  except (OSError,ValueError,IndexError):pass
 return total,pids
start=time.monotonic();before=events();baseline=shared();peak=0; violation=None
if baseline+512*1024**2+2304*1024**2+1024**3>=15*1024**3:raise RuntimeError('global admission')
with (out/'tests.tap').open('wb') as log:
 p=subprocess.Popen(cmd,cwd=root,stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
 while p.poll() is None:
  own,ids=group(p.pid);peak=max(peak,own);now=time.monotonic()
  if own>512*1024**2 or shared()+1024**3>=15*1024**3 or now-start>175:
   violation='resource-or-wall';os.killpg(p.pid,signal.SIGKILL);break
  time.sleep(.1)
 code=p.wait()
if link.is_symlink() and link.resolve()==dependencies:link.unlink()
post=[r['path'] for r in manifest if sha(pathlib.Path(r['path']))!=r['sha256']]
receipt={'command':cmd,'exit':code,'seconds':time.monotonic()-start,'sourcePins':len(manifest),'sourceChanged':post,'sampledNodeGroupRssPeak':peak,'combinedPythonPeak':'unknown','remainingGroup':group(p.pid)[1],'oomBefore':before,'oomAfter':events(),'baselineAnonShmemKernel':baseline,'violation':violation,'bounds':{'nodeGroupMiB':512,'heapMiB':256,'wholeSeconds':175,'otherMiB':2304,'globalGiB':15,'marginGiB':1},'pass':code==0 and not post and not violation and not group(p.pid)[1] and events()==before}
(out/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps(receipt));sys.exit(0 if receipt['pass'] else 1)
