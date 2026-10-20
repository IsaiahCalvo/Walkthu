"""Prospective H10 output ownership guard only; not evidence Next supports layout."""
import os,stat
from pathlib import Path

def identity(path,follow=True):
 s=Path(path).stat()if follow else Path(path).lstat();return{'device':s.st_dev,'inode':s.st_ino}
def verify_layout(plan,require_empty=False):
 if plan['schema']=='walkthu-h10-ordinary-next-layout/v1':return verify_ordinary_layout(plan,require_empty)
 assert plan['schema']=='walkthu-h10-owned-next-layout/v2'
 source=Path(plan['sourceRoot']);logical=Path(plan['logical']);physical=Path(plan['physical']);namespace=Path(plan['ownedNamespace'])
 assert all(p.is_absolute()and'..'not in p.parts for p in[source,logical,physical,namespace])
 assert logical==source/'apps/web/.next'and physical!=namespace and physical.is_relative_to(namespace)
 assert namespace.is_relative_to(Path('/dev/shm'))and namespace!=Path('/dev/shm')
 assert source.resolve(strict=True)==source and logical.parent.resolve(strict=True)==logical.parent
 assert namespace.resolve(strict=True)==namespace and physical.resolve(strict=True)==physical
 assert logical.is_symlink()and os.readlink(logical)==plan['rawLinkText']and logical.resolve(strict=True)==physical
 assert identity(logical,follow=False)==plan['linkIdentity']and identity(physical)==plan['targetIdentity']
 assert physical.is_dir()and not physical.is_symlink()
 bridge=plan['dependencyBridge'];link=Path(bridge['path']);target=source/'node_modules'
 assert link==namespace/'node_modules'and link.parent.resolve(strict=True)==namespace
 assert target.resolve(strict=True)==target and target.is_dir()and not target.is_symlink()
 assert link.is_symlink()and os.readlink(link)==bridge['raw']and bridge['raw']==str(target)and link.resolve(strict=True)==target
 assert bridge['target']==str(target)and identity(link,False)==bridge['identity']and identity(target)==bridge['targetIdentity']
 if require_empty:assert not any(physical.iterdir()),'new owned output must be empty at admission'
 return physical

def output_bytes(plan,*,live_cache=False):
 physical=verify_layout(plan);total=0
 def walk_error(error):raise error
 for base,dirs,files in os.walk(physical,followlinks=False,onerror=walk_error):
  for name in dirs+files:
   path=Path(base)/name
   try:s=path.lstat()
   except FileNotFoundError:
    parts=path.relative_to(physical).parts
    # Live default Turbopack compaction deletes listed SST files. Only this
    # observed generated-cache leaf race is omitted from the nonatomic sample;
    # terminal accounting stays strict, as do directories and every other error.
    if live_cache and name in files and len(parts)==5 and parts[:3]==('dev','cache','turbopack')and name.endswith('.sst'):continue
    raise
   assert not stat.S_ISLNK(s.st_mode),'internal output aliases need separate exact approval, never followed here'
   if stat.S_ISREG(s.st_mode):
    if plan['schema']=='walkthu-h10-ordinary-next-layout/v1':assert s.st_nlink==1,'ordinary generated output must not share file bodies'
    total+=s.st_size
   else:assert stat.S_ISDIR(s.st_mode),'unapproved generated output type'
 return total


def verify_ordinary_layout(plan,require_empty=False):
 # Ordinary .next has no external output namespace or dependency bridge.
 source=Path(plan['sourceRoot']);logical=Path(plan['logical'])
 assert source.is_absolute()and '..'not in source.parts
 assert logical==source/'apps/web/.next'and plan['physical']==str(logical)
 assert not any(key in plan for key in ['dependencyBridge','rawLinkText','ownedNamespace','linkIdentity'])
 for path in [logical,*logical.parents]:
  assert not path.is_symlink(),'ordinary output path must not traverse aliases'
 assert source.resolve(strict=True)==source and logical.resolve(strict=True)==logical
 assert logical.is_dir()and identity(source)==plan['sourceIdentity']and identity(logical.parent)==plan['appIdentity']
 assert identity(logical)==plan['targetIdentity'],'ordinary owned output inode changed'
 if require_empty:assert not any(logical.iterdir()),'ordinary output must be freshly empty at admission'
 return logical
