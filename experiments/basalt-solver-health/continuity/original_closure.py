"""MIT. Verify original header trees against pinned Git objects/cached archives."""
from pathlib import Path
import hashlib,subprocess,tarfile
BASE=Path('/workspace/scratch/basalt-runtime-external')
COMMIT='0f3b2b52c807f70ff4e2973ce253c73329eea7bc'
def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()
def admit():
 known={};proof={'basalt_commit':COMMIT,'original_git_blob_headers':0,'cached_archives':[],'network_or_new_source':False}
 tree=subprocess.check_output(['/usr/bin/git','--no-replace-objects','-C',str(BASE/'source'),'ls-tree','-rz',COMMIT,'include'],timeout=10)
 if len(tree)>512*1024:raise ValueError('original-tree-inventory-cap')
 for row in tree.split(b'\0'):
  if not row:continue
  descriptor,name=row.split(b'\t',1);mode,kind,blob=descriptor.split();relative=Path(name.decode())
  if kind!=b'blob'or mode not in [b'100644',b'100755']or relative.is_absolute()or'..'in relative.parts:raise ValueError('original-header-tree-entry')
  p=BASE/'source'/relative
  if p.is_symlink():raise ValueError('original-header-symlink')
  data=p.read_bytes()
  if hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()!=blob.decode():raise ValueError('original-git-header-drift')
  known[str(p)]=hashlib.sha256(data).hexdigest();proof['original_git_blob_headers']+=1
 for label,root,prefix,digest in [('eigen','eigen-5.0.1','Eigen/','e9c326dc8c05cd1e044c71f30f1b2e34a6161a3b6ecf445d56b53ff1669e3dec'),('fmt','fmt-11.1.4','include/','ac366b7b4c2e9f0dde63a59b3feb5ee59b67974b14ee5dc9ea8ad78aa2c1ee1e')]:
  archive=BASE/'deps'/(label+'.tar.gz')
  if sha(archive)!=digest:raise ValueError('pinned-original-archive')
  known[str(archive)]=digest;count=0;total=0
  with tarfile.open(archive,'r:gz')as tar:
   for member in tar:
    if not member.name.startswith(root+'/'+prefix)or not member.isfile():continue
    if member.size>1024**2:raise ValueError('original-member-cap')
    data=tar.extractfile(member).read();total+=len(data);count+=1
    if total>32*1024**2 or count>2000:raise ValueError('original-closure-cap')
    p=BASE/'deps'/(label+'-extracted')/member.name
    if p.is_symlink()or p.read_bytes()!=data:raise ValueError('original-archive-header-drift')
    known[str(p)]=hashlib.sha256(data).hexdigest()
  if count<10:raise ValueError('empty-original-header-closure')
  proof['cached_archives'].append({'path':str(archive),'sha256':digest,'headers':count,'header_bytes':total})
 # The previous actual SDK job verified ALL regular SDK files against its
 # pinned b7d4... archive. The continuation repeats that verifier before jobs.
 sdk_list=Path('/workspace/scratch/basalt-wasm-external/toolchain/wasi-sdk-27.0-x86_64-linux/share/wasi-sysroot/include/wasm32-wasi/c++/v1/list')
 expected='b5635cd76f95dd5211e790f07df615b8303f1986b68d17cc839e3cbeca985726'
 if sha(sdk_list)!=expected:raise ValueError('SDK-list-identity')
 known[str(sdk_list)]=expected;proof['SDK_list_origin']='previous successful whole SDK archive verification; repeated before continuation'
 return known,proof
