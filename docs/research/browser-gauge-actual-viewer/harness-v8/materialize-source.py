"""Fresh sparse exact-commit source only; never runs app/package/postinstall."""
import argparse,json,os,subprocess,time
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--repo',required=True);p.add_argument('--commit',required=True);p.add_argument('--closure',required=True);p.add_argument('--overlay',required=True);p.add_argument('--deadline',required=True,type=float);a=p.parse_args();closure=json.loads(Path(a.closure).read_text());root=Path('/tmp/walkthu-browser-gauge-actual-viewer-v8')
assert closure['reviewedCommit']==a.commit and closure['closureReviewed']is True and not root.exists() and not root.is_symlink()
def remaining():
 value=a.deadline-time.monotonic();assert value>0,'shared source+links deadline';return value
git=['git','-c','core.preloadIndex=false','-c','core.packedGitWindowSize=1m','-c','core.packedGitLimit=4m']
branch='qa/browser-gauge-actual-viewer-v8'
branch_state=subprocess.run(git+['show-ref','--verify','--quiet','refs/heads/'+branch],cwd=a.repo,timeout=remaining()).returncode
assert branch_state==1,'fresh H8 branch required; existing or unreadable branch refuses before mutation'
# Exact product plus complete selected source directories. New worktree metadata
# is owned here; old source/cache/output bodies remain protected.
subprocess.run(git+['worktree','add','--no-checkout','-b',branch,str(root),a.commit],cwd=a.repo,check=True,timeout=remaining())
subprocess.run(git+['sparse-checkout','init','--no-cone'],cwd=root,check=True,timeout=remaining())
patterns='\n'.join('/'+path+('/'if '.'not in Path(path).name else '')for path in closure['paths'])+'\n'
subprocess.run(git+['sparse-checkout','set','--no-cone','--stdin'],input=patterns,text=True,cwd=root,check=True,timeout=remaining())
# --no-checkout leaves no index; sparse configuration alone does not populate HEAD.
subprocess.run(git+['read-tree','-mu','HEAD'],cwd=root,check=True,timeout=remaining())
for selected in closure['paths']:assert (root/selected).exists(),'selected source absent after actual HEAD population: '+selected
for selected in ['package.json','apps/web/next.config.ts','packages/shared/src/index.ts','apps/mobile/tsconfig.json','apps/mobile/package.json','apps/mobile/modules/walkthu-native-basalt/witness-v2/viewer-contract.ts','apps/mobile/modules/walkthu-native-basalt/tsconfig.mount.json','apps/mobile/modules/walkthu-native-basalt/tsconfig.final.json','apps/mobile/modules/walkthu-native-basalt/tsconfig.async.json']:assert (root/selected).is_file(),'required consumed source absent: '+selected
for forbidden in [root/'.env',root/'apps/web/.env',root/'apps/web/.next',root/'apps/web/next-env.d.ts']:assert not forbidden.exists()
overlay=Path(a.overlay).resolve();assert overlay==Path(__file__).resolve().parent
for source in overlay.iterdir():
 remaining()
 assert source.is_file()and not source.is_symlink(),'flat owned H8 files only'
 target=root/'docs/research/browser-gauge-actual-viewer/harness-v8'/source.name;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(source.read_bytes())
host=root/'docs/research/browser-gauge-actual-viewer/host.tsx';route=root/'apps/web/src/app/dev/browser-gauge-actual-viewer/page.tsx';assert host.is_file()and not route.exists();route.parent.mkdir(parents=True);route.write_bytes(host.read_bytes())
config=root/'apps/web/next.config.ts';original=config.read_bytes();anchor=b'  experimental: {\n';assert original.count(anchor)==1
config.write_bytes(original.replace(anchor,anchor+b'    turbopackFileSystemCacheForDev: false,\n'))
(root/'docs/research/browser-gauge-actual-viewer/harness-v8/next.config.original.txt').write_bytes(original)
remaining()
print(json.dumps({'root':str(root),'commit':a.commit,'selectedPaths':closure['paths'],'generatedRouteBytes':route.stat().st_size,'onlyConfigInsertion':'    turbopackFileSystemCacheForDev: false,\n','sourceOnly':True}))
