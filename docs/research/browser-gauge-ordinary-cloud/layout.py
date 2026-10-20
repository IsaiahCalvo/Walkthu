"""Exclusive ordinary .next handoff. Only explicit setup/restore calls mutate paths."""
import importlib.util,json,os
from pathlib import Path
H=Path(__file__).resolve().parents[1]/'browser-gauge-actual-viewer/harness-v10'
spec=importlib.util.spec_from_file_location('h10_serial_helpers',H/'serial-layout.py');serial=importlib.util.module_from_spec(spec);spec.loader.exec_module(serial)
spec=importlib.util.spec_from_file_location('h10_ordinary_guard',H/'layout-guard.py');guard=importlib.util.module_from_spec(spec);spec.loader.exec_module(guard)
sha,inode,regular,no_alias,git,journal=serial.sha,serial.inode,serial.regular,serial.no_alias_ancestors,serial.git,serial.journal

def terminal(binding):
 regular(binding['path']);assert sha(binding['path'])==binding['sha256']
 quiescent=binding.get('schema')=='walkthu-linux-terminated-app-release/v1'
 if quiescent:
  assert binding.get('allOwnedEpochsTerminated')is True and binding.get('allOwnedEpochsAbsent')is False
  assert binding.get('originalVerificationPassed')is False,'quiescence cannot repair interrupted verification'
  zombies={(v['pid'],str(v['start']))for v in binding['unreapedZombieEpochs']}
 else:assert binding['allOwnedEpochsAbsent']is True
 assert len(binding['knownOwnedEpochs'])>=2,'whole release must name observed owned epochs'
 if quiescent:assert zombies.issubset({(v['pid'],str(v['start']))for v in binding['knownOwnedEpochs']}),'zombie evidence outside declared epoch scope'
 for epoch in binding['knownOwnedEpochs']:
  assert isinstance(epoch['pid'],int)and epoch['pid']>0 and str(epoch['start']).isdigit()
  try:fields=Path('/proc',str(epoch['pid']),'stat').read_text().rsplit(')',1)[1].split()
  except FileNotFoundError:continue
  if fields[19]!=str(epoch['start']):continue
  # Linux zombies have exited and cannot execute or mutate the app. They are
  # explicitly retained as unreaped; never call their epoch absent or a gate pass.
  assert quiescent and (epoch['pid'],str(epoch['start']))in zombies and fields[0]=='Z','owned epoch still executing'

def setup(plan):
 assert plan['schema']=='walkthu-h10-ordinary-setup/v1'
 root=Path(plan['sourceRoot']);meta=Path(plan['metadataRoot']);logical=root/'apps/web/.next';route=root/'apps/web/src/app/dev/browser-gauge-actual-viewer/page.tsx';host=Path(plan['authoredHost']['path']);generated=logical.parent/'next-env.d.ts'
 assert root.parent==Path('/tmp')and root.name.startswith('walkthu-')and root!=Path('/workspace/scratch/indoor-runtime')
 assert meta.parent==Path('/tmp')and meta.name.startswith('walkthu-h10-ordinary-')and not meta.exists()and not meta.is_symlink()and not meta.is_relative_to(root)
 for p in[root,logical,meta,route,host]:no_alias(p)
 assert logical.is_dir()and inode(logical)==plan['productionOutputIdentity']and os.stat(meta.parent).st_dev==logical.stat().st_dev
 assert root.resolve(strict=True)==root and not route.exists()and not host.is_relative_to(root)
 assert git(root,'rev-parse','HEAD')==plan['sourceHead']and not git(root,'status','--porcelain','--untracked-files=all','--','apps','packages','experiments')
 for directory in[root,root/'apps/web']:assert not any(directory.glob('.env*'))
 regular(host);assert host.stat().st_size<65536 and host.stat().st_size==plan['authoredHost']['bytes']and sha(host)==plan['authoredHost']['sha256']
 config=root/'apps/web/next.config.ts';regular(config);assert sha(config)==plan['canonicalConfigSha256']
 terminal(plan['productionWholeRelease'])
 assert not git(root,'ls-files','--','apps/web/next-env.d.ts')and git(root,'check-ignore','--','apps/web/next-env.d.ts')=='apps/web/next-env.d.ts'
 assert not generated.is_symlink()
 if generated.exists():regular(generated);assert generated.stat().st_size<65536 and generated.stat().st_nlink==1
 # All request/source/release checks precede the first filesystem mutation.
 meta.mkdir(mode=0o700);journal(meta,{'phase':'ordinary-setup-prevalidated','plan':plan})
 state={'schema':'walkthu-h10-ordinary-layout-state/v1','sourceRoot':str(root),'metadataRoot':str(meta),'sourceHead':plan['sourceHead'],'productionOutputIdentity':plan['productionOutputIdentity'],'routeSha256':plan['authoredHost']['sha256'],'canonicalConfigSha256':plan['canonicalConfigSha256'],'generatedNextEnv':{'originalPresent':generated.exists()}}
 if generated.exists():
  original=meta/'production-next-env.d.ts';state['generatedNextEnv'].update({'originalIdentity':inode(generated),'originalSha256':sha(generated)})
  os.rename(generated,original)
  with generated.open('xb')as f:f.write(original.read_bytes());f.flush();os.fsync(f.fileno())
 os.rename(logical,meta/'production-next');logical.mkdir(mode=0o700)
 state['nextLayout']={'schema':'walkthu-h10-ordinary-next-layout/v1','sourceRoot':str(root),'logical':str(logical),'physical':str(logical),'sourceIdentity':inode(root),'appIdentity':inode(logical.parent),'targetIdentity':inode(logical)}
 route.parent.mkdir(parents=True,exist_ok=True)
 with route.open('xb')as f:f.write(host.read_bytes());f.flush();os.fsync(f.fileno())
 state['routeIdentity']=inode(route);guard.verify_layout(state['nextLayout'],True)
 with (meta/'setup-state.json').open('x')as f:json.dump(state,f,indent=2);f.write('\n');f.flush();os.fsync(f.fileno())
 journal(meta,{'phase':'ordinary-setup-complete','state':state});return state

def restore(state,whole):
 terminal(whole);assert state['schema']=='walkthu-h10-ordinary-layout-state/v1'
 root=Path(state['sourceRoot']);meta=Path(state['metadataRoot']);logical=root/'apps/web/.next';route=root/'apps/web/src/app/dev/browser-gauge-actual-viewer/page.tsx';generated=logical.parent/'next-env.d.ts';saved=meta/'production-next'
 for p in[root,meta,saved,route]:no_alias(p)
 assert git(root,'rev-parse','HEAD')==state['sourceHead']and sha(root/'apps/web/next.config.ts')==state['canonicalConfigSha256']
 guard.output_bytes(state['nextLayout']);assert saved.is_dir()and inode(saved)==state['productionOutputIdentity']
 regular(route);assert inode(route)==state['routeIdentity']and sha(route)==state['routeSha256']
 for p in[meta/'dev-next',meta/'dev-next-env.d.ts',meta/'authored-route.tsx']:assert not p.exists()and not p.is_symlink()
 observed=whole['generatedNextEnvFinal'];assert isinstance(observed['present'],bool)and not generated.is_symlink()and generated.exists()==observed['present']
 if generated.exists():regular(generated);assert generated.stat().st_size<65536 and generated.stat().st_nlink==1 and inode(generated)==observed['identity']and sha(generated)==observed['sha256']
 original=state['generatedNextEnv'];before=meta/'production-next-env.d.ts'
 if original['originalPresent']:regular(before);assert before.stat().st_nlink==1 and inode(before)==original['originalIdentity']and sha(before)==original['originalSha256']
 journal(meta,{'phase':'ordinary-restore-prevalidated','whole':whole})
 if generated.exists():os.rename(generated,meta/'dev-next-env.d.ts')
 if original['originalPresent']:os.rename(before,generated);assert inode(generated)==original['originalIdentity']and sha(generated)==original['originalSha256']
 else:assert not generated.exists()
 os.rename(route,meta/'authored-route.tsx');os.rename(logical,meta/'dev-next');os.rename(saved,logical)
 assert inode(logical)==state['productionOutputIdentity']and not logical.is_symlink()
 assert not git(root,'status','--porcelain','--untracked-files=all','--','apps','packages','experiments')
 result={'restored':True,'productionOutputIdentityRetained':True,'devOutputRetained':str(meta/'dev-next'),'routeRetained':str(meta/'authored-route.tsx'),'generatedNextEnvOriginalIdentityAndBytesRestored':True,'renameCtime':'Directory/file rename ctime changes expected; inode and bodies retained'};journal(meta,{'phase':'ordinary-restored','result':result});return result
