"""Deferred metadata-only forecast. No copying/linking/hashing or source execution.
Run only on final parent-pinned Git commit and reviewed explicit closure manifest.
"""
import argparse,json,math,os,stat,subprocess,sys
from pathlib import Path
M=1024**2

def rounded(size,fragment):return ((size+fragment-1)//fragment)*fragment

def main():
 p=argparse.ArgumentParser();p.add_argument('--repo',required=True);p.add_argument('--commit',required=True);p.add_argument('--closure',required=True);p.add_argument('--dependencies',required=True);p.add_argument('--tmp',default='/tmp');p.add_argument('--shm',default='/dev/shm');p.add_argument('--workspace',default='/workspace');a=p.parse_args()
 repo=Path(a.repo).resolve();closure=json.loads(Path(a.closure).read_text());dependency_root=Path(a.dependencies).resolve()
 if closure.get('reviewedCommit')!=a.commit or closure.get('closureReviewed') is not True:raise ValueError('final exact source-import/assets/config closure must be reviewed first')
 selected=closure['paths'];generated=closure['generatedFiles']
 if not selected or any(not isinstance(x,str) or x.startswith('/') or '..' in Path(x).parts for x in selected):raise ValueError('explicit relative paths required')
 fs={name:os.statvfs(value) for name,value in [('tmp',a.tmp),('shm',a.shm),('workspace',a.workspace)]};fragment=fs['tmp'].f_frsize
 if os.stat(dependency_root).st_dev!=os.stat(a.tmp).st_dev:raise ValueError('hardlink device mismatch; no copy fallback')
 dirs={};blobs=0;source_bytes=0;source_allocation=0;aliases=0
 def entry(path):
  parts=Path(path).parts
  for i,name in enumerate(parts):
   parent=str(Path(*parts[:i])) if i else '.'
   dirs.setdefault(parent,{})[name]=len(name.encode('utf8'))+64
   if i<len(parts)-1:dirs.setdefault(str(Path(*parts[:i+1])),{})
 def add_blob(name,size,mode):
  nonlocal blobs,source_bytes,source_allocation,aliases
  if mode not in ('100644','100755','120000'):raise ValueError('unsupported Git mode '+mode)
  entry(name);blobs+=1;source_bytes+=size;source_allocation+=rounded(size,fragment)
  if mode=='120000':aliases+=1
 # Stream NUL records, retaining only names/accounting, not blob bodies.
 proc=subprocess.Popen(['git','ls-tree','-r','-l','-z',a.commit,'--',*selected],cwd=repo,stdout=subprocess.PIPE)
 count=0;buffer=b''
 while True:
  chunk=proc.stdout.read(65536)
  if not chunk:break
  buffer+=chunk
  while b'\0' in buffer:
   record,buffer=buffer.split(b'\0',1);metadata,name=record.split(b'\t',1);mode,kind,oid,size=metadata.split()
   if kind!=b'blob':raise ValueError('gitlinks/non-blob source unsupported')
   add_blob(os.fsdecode(name),int(size),mode.decode());count+=1
  if len(buffer)>65536:raise ValueError('oversized source record')
 if buffer or proc.wait()!=0 or count==0:raise ValueError('incomplete Git source inventory')
 for row in generated:
  size=row['bytes'];name=row['path']
  if not isinstance(size,int) or size<0 or Path(name).is_absolute() or '..' in Path(name).parts:raise ValueError('invalid declared generated body')
  add_blob(name,size,'100644')
 dependency_files=0;dependency_links=0;dependency_dirs=0;dependency_dir_blocks=0
 roots=['node_modules','apps/web/node_modules','apps/mobile/node_modules','packages/shared/node_modules']
 for relative in roots:
  source=dependency_root/relative
  if not source.is_dir():raise ValueError('missing dependency root '+relative)
  for current,children,files in os.walk(source,followlinks=False):
   current=Path(current);relative_dir=current.relative_to(dependency_root);ds=current.lstat();dependency_dirs+=1;dependency_dir_blocks+=ds.st_blocks*512
   dirs.setdefault(str(relative_dir),{})
   for name in children+files:
    item=current/name;st=item.lstat();destination=relative_dir/name;entry(destination)
    if stat.S_ISLNK(st.st_mode):
     dependency_links+=1;source_allocation+=rounded(len(os.readlink(item).encode()),fragment)
    elif stat.S_ISREG(st.st_mode):dependency_files+=1
    elif not stat.S_ISDIR(st.st_mode):raise ValueError('unexpected dependency mode '+str(item))
 # Independent target aliases stay inside the new root; final alias checks and
 # all body/stat manifests occur in prep, not in this metadata inventory.
 directory_model=0
 for name,entries in dirs.items():
  existing=dependency_root/name;allocated=existing.lstat().st_blocks*512 if existing.is_dir() and not existing.is_symlink() else 0
  directory_model+=max(allocated,rounded(sum(entries.values())+256,fragment))+fragment
 index_path=subprocess.check_output(['git','rev-parse','--git-path','index'],cwd=repo,text=True).strip();index=Path(index_path)
 if not index.is_absolute():index=repo/index
 git_overhead=max(2*index.stat().st_blocks*512,8*M)
 inode_model=256*(blobs+len(dirs)+dependency_links)
 tmp_charge=source_allocation+directory_model+inode_model+git_overhead+32*M;shm_charge=72*M
 free={name:value.f_bavail*value.f_frsize for name,value in fs.items()}
 admitted=free['tmp']-tmp_charge>=928*M and free['shm']-shm_charge>=288*M and free['workspace']>=128*M
 # Keep the old model outcome visible. V2 separates observed f_bavail-charged
 # allocations from zero-st_blocks tmpfs directory/inode metadata (kernel).
 # It retains the512MiB prep memory forecast,32MiB directory fallback AND32MiB
 # free-space margin, plus4MiB H8/source updates and2MiB old partial allowance.
 def mount_type(path):
  best='';kind=None;resolved=Path(path).resolve()
  for line in Path('/proc/self/mountinfo').read_text().splitlines():
   words=line.split();point=Path(words[4].replace('\\040',' '))
   if resolved.is_relative_to(point)and len(str(point))>len(best):best=str(point);kind=words[words.index('-')+1]
  return kind
 qualified=mount_type(a.tmp)=='tmpfs'and dependency_dir_blocks==0
 actual_blocks_model=source_allocation+git_overhead+dependency_dir_blocks+32*M+32*M+4*M+2*M
 inode_need=blobs+len(dirs)+dependency_links+1024
 v2_fits=qualified and free['tmp']-actual_blocks_model>=928*M and free['shm']-shm_charge>=288*M and free['workspace']>=128*M and fs['tmp'].f_favail>=inode_need
 out={'schema':'walkthu-h8-sparse-metadata-forecast/v1','commit':a.commit,'counts':{'sourceBlobs':blobs,'sourceSymlinks':aliases,'targetDirectories':len(dirs),'dependencyFiles':dependency_files,'dependencySymlinks':dependency_links,'dependencyDirectories':dependency_dirs},'bytes':{'sourceLogical':source_bytes,'sourceAndAliasPageRounded':source_allocation,'dependencyDirectoryObservedBlocks':dependency_dir_blocks,'targetDirectoryModel':directory_model,'newInodeModel':inode_model,'gitMetadataModel':git_overhead,'tmpTotalWith32MiBMargin':tmp_charge,'shmPrepWith8MiBMargin':shm_charge},'freeBytes':free,'diskForecastFits':v2_fits,'legacyModel':{'tmpChargeBytes':tmp_charge,'fits':admitted,'remainingTmpBytes':free['tmp']-tmp_charge,'shortfallVs928MiB':max(0,928*M-(free['tmp']-tmp_charge))},'prospectiveMeasuredBlockModel':{'qualifiedFilesystem':qualified,'filesystemType':mount_type(a.tmp),'tmpChargeBytes':actual_blocks_model,'remainingTmpBytes':free['tmp']-actual_blocks_model,'fits':v2_fits,'availableInodes':fs['tmp'].f_favail,'conservativeNewInodeNeed':inode_need,'evidence':'Qualified H7prep-b observed TMP delta~27MiB, directory st_blocks0. New source pages/Git+alias data blocks remain counted. Directory/inode kernel allocation remains inside unchanged own512MiB/global strict memory forecast; charged32MiB directory block fallback plus32MiB free margin and4MiB source/2MiB old partial allowances. This is prospective engineering model, not hard OS bound or reduced physics gate.'},'memoryAdmitted':False,'status':'FORECAST_ONLY_NO_CREATION_AUTHORIZATION','limits':'Metadata allocation is an explicit planning model, not an OS upper bound. No blob/dependency bodies hashed, copied or linked. Fresh whole-memory admission and measured prep guards still required; sparse scope is not full npm verification.'}
 print(json.dumps(out,sort_keys=True));return 0 if v2_fits else 2
if __name__=='__main__':sys.exit(main())
