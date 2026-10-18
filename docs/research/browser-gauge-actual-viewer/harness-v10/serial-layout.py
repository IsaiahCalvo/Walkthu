"""SOURCE ONLY: exclusive serial output-link setup/restore; no app/kernel edits.
Actual operation requires a root-reviewed exact plan and production whole release.
No function executes during import. Every unique output/link body is retained.
"""
import hashlib,json,os,stat,subprocess,time
from pathlib import Path

def sha(path):
 with Path(path).open('rb')as f:return hashlib.file_digest(f,'sha256').hexdigest()
def inode(path):
 s=Path(path).lstat();return{'device':s.st_dev,'inode':s.st_ino}
def regular(path):
 p=Path(path);assert not p.is_symlink()and stat.S_ISREG(p.stat().st_mode);return p
def no_alias_ancestors(path):
 p=Path(path);assert p.is_absolute()and'..'not in p.parts
 for parent in[p,*p.parents]:
  if parent.exists()or parent.is_symlink():assert not parent.is_symlink(),'owned path traverses alias'
def git(root,*args):
 env={**os.environ,'GIT_OPTIONAL_LOCKS':'0'}
 r=subprocess.run(['git','-c','core.preloadIndex=false',*args],cwd=root,env=env,capture_output=True,timeout=10);assert r.returncode==0 and len(r.stdout)<524288 and len(r.stderr)<65536;return r.stdout.decode().strip()
def journal(meta,row):
 p=Path(meta)/'layout-journal.jsonl';body=json.dumps({'monotonicS':time.monotonic(),**row},sort_keys=True)+'\n';assert len(body)<16384
 with p.open('a')as f:f.write(body);f.flush();os.fsync(f.fileno())
 assert p.stat().st_size<131072

def setup(plan):
 assert plan['schema']=='walkthu-h10-serial-layout-setup/v1'
 root=Path(plan['sourceRoot']);logical=root/'apps/web/.next';meta=Path(plan['linkMetadataRoot']);namespace=Path(plan['devOwnedNamespace']);physical=Path(plan['devPhysical']);host=Path(plan['authoredHost']['path']);route=root/'apps/web/src/app/dev/browser-gauge-actual-viewer/page.tsx'
 assert root.parent==Path('/tmp')and root.name.startswith('walkthu-')and root.resolve(strict=True)==root
 assert root!=Path('/workspace/scratch/indoor-runtime'),'protected main forbidden'
 assert meta.parent==Path('/tmp')and meta.name.startswith('walkthu-h10-owned-link-metadata-')
 assert namespace.parent==Path('/dev/shm')and namespace.name.startswith('walkthu-h10-owned-next-')and physical==namespace/'next'
 for p in[meta,namespace,physical,route]:no_alias_ancestors(p);assert not p.exists()and not p.is_symlink()
 assert os.stat(meta.parent).st_dev==os.stat(logical.parent).st_dev,'link-preserving rename requires one filesystem'
 assert Path(plan['productionLink']['raw']).is_absolute(),'retain raw target meaning when link is moved'
 assert not host.is_relative_to(root),'authored host must remain external'
 for directory in[root,root/'apps/web']:assert not any(directory.glob('.env*')),'customer environment refused before mutation'
 assert not logical.parent.is_symlink()and logical.is_symlink()and inode(logical)==plan['productionLink']['identity']and os.readlink(logical)==plan['productionLink']['raw']
 regular(root/'package.json')
 deps=root/'node_modules';assert deps.is_dir()and not deps.is_symlink()and deps.resolve(strict=True)==deps
 production=Path(plan['productionLink']['physical']);assert logical.resolve(strict=True)==production and production.resolve(strict=True)==production and inode(production)==plan['productionLink']['targetIdentity']and production.is_dir()
 assert git(root,'rev-parse','HEAD')==plan['canonicalHead']and not git(root,'status','--porcelain','--untracked-files=all','--','apps','packages','experiments')
 regular(host);assert host.stat().st_size==plan['authoredHost']['bytes']and sha(host)==plan['authoredHost']['sha256']and host.stat().st_size<65536
 config=regular(root/'apps/web/next.config.ts');assert sha(config)==plan['canonicalConfigSha256']
 release=regular(plan['productionWholeRelease']['path']);assert sha(release)==plan['productionWholeRelease']['sha256'],'exact external whole-release receipt required'
 generated=logical.parent/'next-env.d.ts'
 assert not git(root,'ls-files','--','apps/web/next-env.d.ts'),'generated next-env must not be tracked'
 assert git(root,'check-ignore','--','apps/web/next-env.d.ts')=='apps/web/next-env.d.ts','generated next-env must be ignored'
 assert not generated.is_symlink()
 if generated.exists():regular(generated);assert generated.stat().st_size<65536 and generated.stat().st_nlink==1,'refuse shared generated original'
 # All approvals and preconditions above precede the first filesystem mutation.
 meta.mkdir(mode=0o700);namespace.mkdir(mode=0o700);physical.mkdir(mode=0o700);bridge=namespace/'node_modules';bridge.symlink_to(deps,target_is_directory=True)
 saved=meta/'production-next-link';retained_dev=meta/'dev-next-link';journal(meta,{'phase':'pre-mutation','plan':plan})
 state={'schema':'walkthu-h10-serial-layout-state/v1','sourceRoot':str(root),'metadataRoot':str(meta),'devOwnedNamespace':str(namespace),'devPhysical':str(physical),'savedProductionLink':str(saved),'retainedDevLink':str(retained_dev),'productionLink':plan['productionLink'],'route':str(route),'routeSha256':plan['authoredHost']['sha256'],'canonicalConfigSha256':plan['canonicalConfigSha256'],'canonicalHead':plan['canonicalHead'],'dependencyBridge':{'path':str(bridge),'raw':str(deps),'target':str(deps),'identity':inode(bridge),'targetIdentity':inode(deps)}}
 state['generatedNextEnv']={'originalPresent':generated.exists()}
 if generated.exists():
  before=meta/'production-next-env.d.ts';original_sha=sha(generated);original_identity=inode(generated);journal(meta,{'phase':'before-production-next-env-move','identity':original_identity,'sha256':original_sha})
  os.rename(generated,before)
  with generated.open('xb')as f:f.write(before.read_bytes());f.flush();os.fsync(f.fileno())
  state['generatedNextEnv'].update({'originalPath':str(before),'originalSha256':original_sha,'originalIdentity':original_identity,'initialDevCopyIdentity':inode(generated)})
  journal(meta,{'phase':'production-next-env-retained-dev-copy-created','metadata':state['generatedNextEnv']})
 os.rename(logical,saved);journal(meta,{'phase':'production-link-retained','identity':inode(saved)})
 logical.symlink_to(physical,target_is_directory=True);state['devLinkIdentity']=inode(logical);state['devTargetIdentity']=inode(physical);journal(meta,{'phase':'dev-link-created','identity':state['devLinkIdentity']})
 route.parent.mkdir(parents=True,exist_ok=True)
 with route.open('xb')as f:f.write(host.read_bytes());f.flush();os.fsync(f.fileno())
 assert sha(route)==state['routeSha256'];state['routeIdentity']=inode(route)
 (meta/'setup-state.json').write_text(json.dumps(state,indent=2)+'\n');journal(meta,{'phase':'setup-complete','state':state});return state

def restore(state,whole_terminal):
 # Whole-terminal receipt binding is caller-reviewed; this helper never kills
 # processes or assumes that an intermediate owner receipt proves termination.
 regular(whole_terminal['path']);assert sha(whole_terminal['path'])==whole_terminal['sha256']and whole_terminal['allOwnedEpochsAbsent']is True
 assert len(whole_terminal['knownOwnedEpochs'])>=2
 for epoch in whole_terminal['knownOwnedEpochs']:
  assert isinstance(epoch['pid'],int)and epoch['pid']>0 and str(epoch['start']).isdigit()
  try:assert Path('/proc',str(epoch['pid']),'stat').read_text().rsplit(')',1)[1].split()[19]!=str(epoch['start']),'owned epoch still alive'
  except FileNotFoundError:pass
 assert state['schema']=='walkthu-h10-serial-layout-state/v1';root=Path(state['sourceRoot']);meta=Path(state['metadataRoot']);logical=root/'apps/web/.next';route=Path(state['route']);saved=Path(state['savedProductionLink']);retained=Path(state['retainedDevLink']);physical=Path(state['devPhysical'])
 for path in[root,meta,physical,route.parent]:no_alias_ancestors(path);assert path.resolve(strict=True)==path
 bridge=state['dependencyBridge'];bridge_path=Path(bridge['path']);assert bridge_path==Path(state['devOwnedNamespace'])/'node_modules'and bridge_path.is_symlink()and os.readlink(bridge_path)==str(root/'node_modules')and inode(bridge_path)==bridge['identity']and bridge_path.resolve(strict=True)==root/'node_modules'and inode(root/'node_modules')==bridge['targetIdentity']
 assert git(root,'rev-parse','HEAD')==state['canonicalHead']
 assert route==root/'apps/web/src/app/dev/browser-gauge-actual-viewer/page.tsx'and saved==meta/'production-next-link'and retained==meta/'dev-next-link'
 assert not retained.exists()and not retained.is_symlink()and logical.is_symlink()and inode(logical)==state['devLinkIdentity']and os.readlink(logical)==str(physical)and inode(physical)==state['devTargetIdentity']
 assert saved.is_symlink()and inode(saved)==state['productionLink']['identity']and os.readlink(saved)==state['productionLink']['raw']
 assert saved.resolve(strict=True)==Path(state['productionLink']['physical'])and inode(saved.resolve(strict=True))==state['productionLink']['targetIdentity']
 regular(route);assert inode(route)==state['routeIdentity']and sha(route)==state['routeSha256']
 assert sha(root/'apps/web/next.config.ts')==state['canonicalConfigSha256']
 generated=logical.parent/'next-env.d.ts';observed=whole_terminal['generatedNextEnvFinal'];assert isinstance(observed['present'],bool)and not generated.is_symlink()
 assert generated.exists()==observed['present'];after=meta/'dev-next-env.d.ts';assert not after.exists()
 if generated.exists():
  regular(generated);assert generated.stat().st_size<65536 and generated.stat().st_nlink==1 and inode(generated)==observed['identity']and sha(generated)==observed['sha256'],'exact final dev generated-file guard'
 original=state['generatedNextEnv']
 if original['originalPresent']:
  before=Path(original['originalPath']);assert before==meta/'production-next-env.d.ts';regular(before);assert before.stat().st_nlink==1 and inode(before)==original['originalIdentity']and sha(before)==original['originalSha256']
 journal(meta,{'phase':'restore-prevalidated','wholeTerminal':whole_terminal})
 if generated.exists():os.rename(generated,after);journal(meta,{'phase':'dev-next-env-retained-by-move','path':str(after),'observed':observed})
 if original['originalPresent']:os.rename(before,generated);assert inode(generated)==original['originalIdentity']and sha(generated)==original['originalSha256']
 else:assert not generated.exists()
 route.unlink();journal(meta,{'phase':'only-exact-new-authored-route-removed'})
 os.rename(logical,retained);os.rename(saved,logical)
 assert logical.is_symlink()and inode(logical)==state['productionLink']['identity']and os.readlink(logical)==state['productionLink']['raw']and logical.resolve(strict=True)==Path(state['productionLink']['physical'])
 assert inode(retained)==state['devLinkIdentity']and retained.resolve(strict=True)==physical
 assert not git(root,'status','--porcelain','--untracked-files=all','--','apps','packages','experiments')
 result={'restored':True,'productionLinkIdentityRetained':True,'devLinkRetained':str(retained),'productionOutputPreserved':state['productionLink']['physical'],'devOutputPreserved':str(physical),'canonicalTrackedAndUntrackedAppInputsClean':True,'renameCtime':'Expected link rename ctime changes; no body/target/identity substitution','generatedNextEnvPolicy':'Original production generated file restored with exact inode/bytes; dev variant retained by move. Original absence restored to absence. Both are generated, not tracked/hardlinked bodies.'};journal(meta,{'phase':'restored','result':result});return result
