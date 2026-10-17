"""Read-only metadata audit, <=30s/128MiB; no body hash, symlink walk or deletion."""
import argparse
import json
import os
from pathlib import Path
import resource
import signal
import stat
import subprocess
import time

START = time.monotonic()
ROOT = Path('/workspace/scratch/indoor-runtime')
PROTECTED = {
    '/workspace/Walkthu', '/workspace/scratch/indoor-runtime',
    '/workspace/scratch/indoor-native-apk', '/workspace/scratch/indoor-foundation',
    '/tmp/walkthu-native-basalt-async', '/tmp/walkthu-original-flow-packaged-replay',
    '/workspace/scratch/indoor-basalt-generic-native-worker',
    '/workspace/scratch/generic-web-cache-admission',
    '/workspace/scratch/indoor-final-gate-v12',
    '/workspace/scratch/native-basalt-android-smoke',
    '/workspace/scratch/indoor-native-gnu-raw-adapter',
    '/workspace/scratch/indoor-generic-cloud-selftest',
    '/workspace/scratch/indoor-native-basalt-v2-bridge',
}
# These historical source families contain current compiler/header/observer
# input authority even if not currently running. Conservatively do not propose.
PROTECTED_PREFIXES = ('/workspace/scratch/indoor-basalt-', '/workspace/scratch/indoor-go-webview-',
                      '/workspace/scratch/indoor-jsfeat-', '/workspace/scratch/continuity-')
FORBIDDEN_DIRS = {'node_modules', '.next', '.gradle', '.expo', 'build', 'dist', 'builds',
    'sdk', 'ndk', 'avd', 'cache', 'caches', 'datasets', 'dataset', 'raw', 'raw-data', '.cxx'}
FORBIDDEN_SUFFIXES = {'.so','.o','.a','.apk','.aab','.wasm','.zip','.7z','.gz','.tgz',
    '.qcow2','.img','.db','.sqlite','.bin','.csv','.jsonl'}


def guard():
    if time.monotonic()-START>28:
        raise TimeoutError('Metadata scan28s leaves2s publication; total30')
    cg = Path('/sys/fs/cgroup')
    s = dict((k,int(v)) for k,v in map(str.split,(cg/'memory.stat').read_text().splitlines()))
    e = dict((k,int(v)) for k,v in map(str.split,(cg/'memory.events').read_text().splitlines()))
    conservative = sum(s.get(k,0) for k in ['anon','shmem','kernel'])
    if conservative+(2*1024**3+640*1024**2)>=15*1024**3 or any(e[k] for k in ['oom','oom_kill','oom_group_kill']):
        raise RuntimeError('Fresh JS2GiB+own128+other512 resource admission failed')
    return {'conservative_bytes':conservative,'forecast_JS_bytes':2*1024**3,
        'own_bytes':128*1024**2,'other_reserved_bytes':512*1024**2,
        'tmp_free_bytes':os.statvfs('/tmp').f_bavail*os.statvfs('/tmp').f_frsize,
        'workspace_free_bytes':os.statvfs('/workspace').f_bavail*os.statvfs('/workspace').f_frsize,
        'oom':{k:e[k] for k in ['oom','oom_kill','oom_group_kill']}}


def git(cwd,*args,input=None):
    guard()
    cap = min(2,max(.01,28-(time.monotonic()-START)))
    return subprocess.check_output(['git','--no-optional-locks','-c','core.preloadIndex=false','-c','index.threads=1',*args],cwd=cwd,input=input,
        env={**os.environ,'GIT_OPTIONAL_LOCKS':'0'},timeout=cap)


def tree_map(raw):
    result={}
    for value in raw.split(b'\0'):
        if not value: continue
        meta,path=value.split(b'\t',1); bits=meta.split()
        if bits[1]==b'blob':result[os.fsdecode(path)]={'oid':bits[2].decode(),'bytes':int(bits[3])}
    return result


def footprint(path,tracked,root_blobs):
    stack=[path]; seen=set(); files=0; logical=allocated=single=directory_alloc=0
    largest=[]; large=[]; incomplete=[]
    while stack:
        guard()
        directory=stack.pop(); directory_alloc+=directory.lstat().st_blocks*512
        with os.scandir(directory) as entries:
            for entry in entries:
                if entry.name=='.git':continue
                rel=str(Path(entry.path).relative_to(path)); s=entry.stat(follow_symlinks=False)
                if stat.S_ISLNK(s.st_mode):raise ValueError('alias-bearing:'+rel)
                if stat.S_ISDIR(s.st_mode):
                    if entry.name.lower() in FORBIDDEN_DIRS:raise ValueError('protected-generated-directory:'+rel)
                    stack.append(Path(entry.path));continue
                if not stat.S_ISREG(s.st_mode):raise ValueError('special-file:'+rel)
                if rel not in tracked:raise ValueError('untracked-or-ignored-member:'+rel)
                if Path(entry.name).suffix.lower() in FORBIDDEN_SUFFIXES:
                    if rel!='apps/web/public/embedpdf/pdfium.wasm':raise ValueError('artifact-or-raw-like-member:'+rel)
                    old=root_blobs.get(rel);copy=ROOT/rel
                    if old is None or old['oid']!=tracked[rel] or old['bytes']!=s.st_size or not copy.is_file() or copy.is_symlink() or copy.stat().st_size!=s.st_size:
                        raise ValueError('vendor-source-copy-not-root-OID-bound:'+rel)
                files+=1; logical+=s.st_size
                inode=(s.st_dev,s.st_ino)
                if inode not in seen:
                    seen.add(inode);allocated+=s.st_blocks*512
                    if s.st_nlink==1:single+=s.st_blocks*512
                row={'path':rel,'bytes':s.st_size,'allocated_bytes':s.st_blocks*512,
                    'nlink':s.st_nlink,'git_blob':tracked[rel]}
                largest.append(row);largest=sorted(largest,key=lambda v:v['bytes'],reverse=True)[:8]
                if s.st_size>=1024**2 or s.st_size>=65536 and Path(entry.name).suffix.lower() in {'.json','.xml','.html','.wasm','.png','.jpg','.jpeg','.pdf'}:large.append(row)
    return {'materialized_files':files,'logical_bytes':logical,'allocated_file_bytes':allocated,
        'allocated_directory_bytes':directory_alloc,'single_link_file_bytes':single,
        'largest_files':largest,'large_files':large,'all_regular_single_link':single==allocated}


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--output',type=Path,required=True);a=parser.parse_args()
    resource.setrlimit(resource.RLIMIT_AS,(128*1024**2,128*1024**2))
    signal.signal(signal.SIGALRM,lambda *_: (_ for _ in ()).throw(TimeoutError('30s hard alarm')))
    signal.alarm(30)
    result={'schema':'inactive-source-worktree-capacity-v19/v1','status':'metadata-only-proposal',
        'deletes_or_moves':False,'body_hashes_or_artifact_reads':False,'symlink_traversal':False,
        'approved_vendor_source_copy_exception':'Only tracked apps/web/public/embedpdf/pdfium.wasm, exact indexOID and existing protectedroot sameblob+size. All actual artifacts/raw/cache/aliases remain excluded.',
        'status_serialization':'core.preloadIndex=false,index.threads=1; same128MiB cap; first failed threaded-status records preserved separately',
        'protected_paths':sorted(PROTECTED),'protected_source_prefixes':PROTECTED_PREFIXES,
        'candidates':[],'excluded':[],'errors':[],'remaining_uninspected':[]}
    rows=[]
    try:
        result['resources_before']=guard()
        records=git(ROOT,'worktree','list','--porcelain').decode().split('\n\n')
        for record in records:
            row=dict(line.split(' ',1) for line in record.splitlines() if ' ' in line)
            if 'worktree' in row:rows.append(row)
        result['root_head']=git(ROOT,'rev-parse','HEAD').decode().strip()
        root_blobs=tree_map(git(ROOT,'ls-tree','-r','-l','-z','HEAD'))
        prior=set()
        for name in ['indoor-capacity-guest-v16','indoor-capacity-guest-v17']:
            p=ROOT/'docs/research'/name/'proposal.json'
            prior.update(row['path'] for row in json.loads(p.read_text()).get('candidates',[]))
        result['prior_v16_v17_not_repeated']=sorted(prior)
        for index,row in enumerate(rows):
            path=Path(row['worktree']);text=str(path)
            if text in PROTECTED or text.startswith(PROTECTED_PREFIXES) or not text.startswith('/workspace/scratch/') or text in prior:
                result['excluded'].append({'path':text,'reason':'protected-active/source-authority/or-prior-retired'});continue
            if not path.exists() or path.is_symlink():
                result['excluded'].append({'path':text,'reason':'absent-or-root-alias'});continue
            try:
                status=git(path,'status','--porcelain=v1','--ignored=matching','--untracked-files=all','-z')
                if status:
                    result['excluded'].append({'path':text,'reason':'dirty-untracked-ignored-or-cache','entries':len(status.split(b'\0'))-1});continue
                tracked={}
                for value in git(path,'ls-files','--stage','-z').split(b'\0'):
                    if not value:continue
                    meta,p=value.split(b'\t',1);bits=meta.split()
                    if bits[2]!=b'0':raise ValueError('unmerged index')
                    tracked[os.fsdecode(p)]=bits[1].decode()
                size=footprint(path,tracked,root_blobs)
                head=row['HEAD'];branch=row.get('branch')
                ref=git(ROOT,'show-ref','--verify','--hash',branch).decode().strip() if branch else None
                if ref!=head:raise ValueError('no exact retained branch restore ref')
                git(ROOT,'cat-file','-e',head+'^{commit}')
                large=[]
                for item in size['large_files']:
                    blob=git(ROOT,'cat-file','-s',item['git_blob']).decode().strip()
                    if int(blob)!=item['bytes']:raise ValueError('large-file-index-size-vs-object mismatch')
                    root_value=root_blobs.get(item['path'])
                    rp=ROOT/item['path'];root_materialized=rp.exists() and not rp.is_symlink() and rp.is_file()
                    large.append({**item,'common_Git_object_exists':True,'Git_object_bytes':int(blob),
                        'root_same_path_same_blob':root_value is not None and root_value['oid']==item['git_blob'],
                        'root_materialized_regular':root_materialized,
                        'root_stat_bytes':rp.stat().st_size if root_materialized else None,
                        'restore_ref':branch,'content_inspection':'Git object/index metadata only; no body read/fresh content hash'})
                size['large_files']=large
                same=sum(root_blobs.get(p,{}).get('oid')==oid for p,oid in tracked.items())
                result['candidates'].append({'path':text,'head':head,'retained_branch_ref':branch,
                    'restore_ref_matches':True,'Git_commit_exists':True,'status_clean_no_ignored_untracked':True,
                    'tracked_index_count':len(tracked),'root_same_path_same_blob_index_count':same,**size,
                    'current_dependency_clearance':'UNKNOWN; no retirement authorized by metadata inventory',
                    'free_space_gain':'UNMEASURED; allocated footprint is not guaranteed reclaim under overlay/hardlinks'})
            except TimeoutError:
                result['remaining_uninspected']=[v['worktree'] for v in rows[index:]];raise
            except Exception as error:result['excluded'].append({'path':text,'reason':str(error)[:240]})
        result['resources_after']=guard()
    except Exception as error:
        result['errors'].append({'type':type(error).__name__,'reason':str(error)})
        result['status']='bounded-partial-metadata-proposal'
    result['candidates'].sort(key=lambda row:row['single_link_file_bytes'],reverse=True)
    result['elapsed_s_before_publication']=time.monotonic()-START
    result['limit_s']=30;result['address_space_limit_bytes']=128*1024**2
    result['count_registered_worktrees']=len(rows)
    result['only_clean_source_candidates']=True
    a.output.parent.mkdir(parents=True,exist_ok=True)
    with a.output.open('x') as stream:stream.write(json.dumps(result,indent=2)+'\n')
    print(json.dumps({'status':result['status'],'elapsed_s':time.monotonic()-START,
        'candidates':len(result['candidates']),'largest':[{'path':r['path'],'single_link_bytes':r['single_link_file_bytes']}for r in result['candidates'][:8]],'output':str(a.output)}),flush=True)


if __name__=='__main__':main()
