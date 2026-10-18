"""Pure H9 donor decisions/population primitives; no import-time I/O or mutation.

Decision basis matches root final-source chooser8 qualified controls; H9 adds
explicit writable config/host exclusions and final-after-all-links source stats.
These NEW adaptations remain UNRUN until separate small-control admission.
"""
import hashlib,os,shutil,stat,subprocess
from pathlib import Path

WRITABLE={'apps/web/next.config.ts','apps/web/src/app/dev/browser-gauge-actual-viewer/page.tsx','docs/research/browser-gauge-actual-viewer/host.tsx'}
def hashes(path):
 p=Path(path);size=p.stat().st_size;sha=hashlib.sha256();blob=hashlib.sha1(('blob '+str(size)+'\0').encode())
 with p.open('rb')as f:
  for block in iter(lambda:f.read(65536),b''):sha.update(block);blob.update(block)
 return sha.hexdigest(),blob.hexdigest()
def meta(path):
 s=Path(path).stat();return{k:getattr(s,k)for k in ['st_dev','st_ino','st_size','st_mtime_ns','st_ctime_ns','st_nlink']}
def immutable_source(relative):
 p=Path(relative)
 return not p.is_absolute()and '..'not in p.parts and relative not in WRITABLE and not any(x in ['node_modules','.next','.vite','.vite-temp','__pycache__','dist','build','cache','.cache']for x in p.parts)and not relative.endswith('.tsbuildinfo')
def choose_source(relative,intended,canonical,donors):
 canonical=Path(canonical);assert intended['kind']=='blob'and intended['mode']in ['100644','100755'];expected,blob=hashes(canonical);assert blob==intended['blob'];selected=canonical;donor_root=None
 if immutable_source(relative):
  for donor in donors:
   candidate=Path(donor['root'])/relative
   if donor['tree'].get(relative)==intended and candidate.is_file()and not candidate.is_symlink()and candidate.resolve(strict=True)==candidate and bool(candidate.stat().st_mode&0o111)==(intended['mode']=='100755')and hashes(candidate)==(expected,blob):selected=candidate;donor_root=str(donor['root']);break
 return {'relative':relative,'canonical':str(canonical),'canonicalStat':meta(canonical),'selected':str(selected),'selectedStat':meta(selected),'donorRoot':donor_root,'hardlinked':donor_root is not None,'sha256':expected,'gitBlob':blob,'mode':intended['mode']}
def populate_file(record,root,link_changes=None):
 link_changes={}if link_changes is None else link_changes
 root=Path(root);relative=record['relative'];assert not Path(relative).is_absolute()and '..'not in Path(relative).parts
 canonical=Path(record['canonical']);selected=Path(record['selected']);target=root/relative
 assert not target.exists()and not target.is_symlink()
 for path,expected in[(canonical,record['canonicalStat']),(selected,record['selectedStat'])]:
  observed=meta(path);key=(expected['st_dev'],expected['st_ino']);assert observed==link_changes.get(key,expected),'unrecorded source drift'
 assert hashes(canonical)==hashes(selected)==(record['sha256'],record['gitBlob'])
 assert selected.is_file()and not selected.is_symlink()and selected.resolve(strict=True)==selected
 assert bool(selected.stat().st_mode&0o111)==(record['mode']=='100755')
 if record['hardlinked']:assert immutable_source(relative)and record['donorRoot']is not None and selected==Path(record['donorRoot'])/relative and selected.stat().st_dev==root.stat().st_dev
 else:assert selected==canonical and record['donorRoot']is None
 target.parent.mkdir(parents=True,exist_ok=True)
 before=meta(selected)
 if record['hardlinked']:os.link(selected,target)
 else:shutil.copy2(selected,target)
 after=meta(selected);assert all(before[k]==after[k]for k in ['st_dev','st_ino','st_size','st_mtime_ns']);assert hashes(target)==(record['sha256'],record['gitBlob'])
 if record['hardlinked']:
  assert after['st_nlink']==before['st_nlink']+1
  link_changes[(after['st_dev'],after['st_ino'])]=after
 return {**record,'target':str(target),'beforeNlink':before['st_nlink'],'beforeCtimeNs':before['st_ctime_ns']}
def final_records(records):
 result=[]
 for row in records:
  selected=Path(row['selected']);target=Path(row['target']);canonical=Path(row['canonical']);expected=(row['sha256'],row['gitBlob'])
  assert hashes(canonical)==hashes(selected)==hashes(target)==expected
  current=meta(selected);assert all(current[k]==row['selectedStat'][k]for k in ['st_dev','st_ino','st_size','st_mtime_ns'])
  if row['hardlinked']:assert current==meta(target)
  result.append({**row,'finalSelectedStat':current,'finalTargetStat':meta(target)})
 return result

def initialize_empty_worktree(repo,root,branch,commit,selected,patterns):
 """Index metadata only; never checkout/copy tracked bodies before donor choice."""
 repo=Path(repo);root=Path(root);assert not root.exists()and not root.is_symlink()
 git=['git','-c','core.preloadIndex=false','-c','core.packedGitWindowSize=1m','-c','core.packedGitLimit=4m']
 assert subprocess.run(git+['show-ref','--verify','--quiet','refs/heads/'+branch],cwd=repo).returncode==1
 assert subprocess.check_output(git+['config','--bool','extensions.worktreeConfig'],cwd=repo,text=True).strip()=='true','per-worktree configuration must already be enabled'
 subprocess.run(git+['worktree','add','--no-checkout','-b',branch,str(root),commit],cwd=repo,check=True,stdout=subprocess.DEVNULL,timeout=15)
 for key,value in [('core.sparseCheckout','true'),('core.sparseCheckoutCone','false')]:subprocess.run(git+['config','--worktree',key,value],cwd=root,check=True,timeout=10)
 sparse=Path(subprocess.check_output(git+['rev-parse','--git-path','info/sparse-checkout'],cwd=root,text=True).strip());sparse=sparse if sparse.is_absolute()else root/sparse;sparse.parent.mkdir(parents=True,exist_ok=True);sparse.write_text(''.join('/'+path+'\n'for path in patterns))
 subprocess.run(git+['read-tree','HEAD'],cwd=root,check=True,timeout=15)
 all_paths=subprocess.check_output(git+['ls-files','-z'],cwd=root,timeout=15)
 subprocess.run(git+['update-index','--skip-worktree','-z','--stdin'],input=all_paths,cwd=root,check=True,timeout=15)
 subprocess.run(git+['update-index','--no-skip-worktree','-z','--stdin'],input=b''.join(path.encode()+b'\0'for path in selected),cwd=root,check=True,timeout=15)
 assert all(path.name=='.git'for path in root.iterdir()),'body populated before donor selection'
