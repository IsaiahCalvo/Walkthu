"""Read-only fresh capacity checks. Never removes a worktree or data file."""
import hashlib
import json
import os
from pathlib import Path
import stat
import subprocess
import time

HERE = Path(__file__).resolve().parent
ROOT = Path('/workspace/scratch/indoor-runtime')
NAMES = ('indoor-go-camera-clock-contract', 'indoor-overlay-diagnosis', 'indoor-solver-health-score')
PATHS = tuple('/workspace/scratch/'+name for name in NAMES)


def git(*args):
    return subprocess.check_output(['git', '-C', str(ROOT), *args], text=True,
        env={**os.environ, 'GIT_OPTIONAL_LOCKS':'0'}).strip()


def sha(path):
    value = hashlib.sha256()
    with Path(path).open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024**2), b''): value.update(chunk)
    return value.hexdigest()


def identity(path):
    s = Path(path).lstat()
    return {'device':s.st_dev, 'inode':s.st_ino, 'mode':s.st_mode,
            'size':s.st_size, 'mtime_ns':s.st_mtime_ns, 'nlink':s.st_nlink}


def checked_hash(path):
    before = identity(path)
    if not stat.S_ISREG(before['mode']): raise RuntimeError('protected file not regular')
    digest = sha(path)
    if before != identity(path): raise RuntimeError('protected original changed during hash')
    return {'sha256':digest, 'identity':before}


def space():
    return {p:os.statvfs(p).f_bavail*os.statvfs(p).f_frsize for p in ('/workspace','/tmp')}


def process_refs():
    matches=[]; unknown=[]; count=0
    for p in Path('/proc').iterdir():
        if not p.name.isdigit(): continue
        try:
            body=(p/'stat').read_text(); fields=body[body.rfind(')')+2:].split()
        except OSError: continue
        if fields[0]=='Z': continue
        count+=1; denied=[]
        def check(kind, text):
            for target in PATHS:
                if text==target or target+'/' in text or target+'\0' in text:
                    matches.append({'pid':int(p.name),'start_tick':fields[19],'field':kind,'candidate':target})
        for name in ('cwd','exe'):
            try: check(name,os.readlink(p/name))
            except PermissionError: denied.append(name)
            except OSError: pass
        try: check('cmdline',(p/'cmdline').read_bytes().decode(errors='replace'))
        except PermissionError: denied.append('cmdline')
        except OSError: pass
        try: fds=list((p/'fd').iterdir())
        except PermissionError: denied.append('fd'); fds=[]
        except OSError: fds=[]
        for fd in fds:
            try: check('fd:'+fd.name,os.readlink(fd))
            except PermissionError: denied.append('fd:'+fd.name)
            except OSError: pass
        try:
            for line in (p/'maps').read_text().splitlines():
                columns=line.split(maxsplit=5)
                if len(columns)==6: check('maps',columns[-1])
        except PermissionError: denied.append('maps')
        except OSError: pass
        if denied:
            try: unknown.append({'pid':int(p.name),'uid':p.stat().st_uid,'fields':denied})
            except OSError: pass
    if matches: raise RuntimeError('readable process depends on candidate')
    if any(e['uid']!=0 or e['pid'] not in (221,274) for e in unknown):
        raise RuntimeError('new unreadable process scope: hold')
    return {'checked_non_zombie':count,'matches':matches,'unreadable_infrastructure_unknown':unknown,
            'global_absence_claimed':False}


def aliases():
    old=json.loads((HERE/'references.json').read_text())['known_dependency_aliases']
    result=[]
    for item in old:
        p=Path(item['path']); s=p.lstat()
        if not p.is_symlink(): raise RuntimeError('protected alias not a symlink')
        target=os.path.realpath(p)
        if (os.readlink(p)!=item['link'] or target!=item['resolved_target'] or
                s.st_dev!=item['device'] or s.st_ino!=item['inode']):
            raise RuntimeError('protected alias changed')
        if any(target==c or target.startswith(c+'/') for c in PATHS):
            raise RuntimeError('protected alias depends on candidate')
        result.append(item)
    discovered=set()
    for line in git('worktree','list','--porcelain').splitlines():
        if not line.startswith('worktree '): continue
        worktree=Path(line[9:])
        for relative in ('node_modules','apps/web/node_modules','apps/mobile/node_modules','packages/shared/node_modules'):
            p=worktree/relative
            if p.is_symlink(): items=[p]
            elif (p/'@walkthrough').is_dir() and not (p/'@walkthrough').is_symlink():
                items=[v for v in (p/'@walkthrough').iterdir() if v.is_symlink()]
            else: items=[]
            for item in items:
                discovered.add(str(item));target=os.path.realpath(item)
                if any(target==c or target.startswith(c+'/') for c in PATHS):
                    raise RuntimeError('current alias depends on candidate')
    if discovered!={v['path'] for v in old}: raise RuntimeError('known alias set changed: root review required')
    return result


def external_source_aliases():
    scans=[]
    for item in json.loads((HERE/'references.json').read_text())['external_source_alias_scan']:
        stack=[(Path(item['path']),0)];count=0
        while stack:
            p,depth=stack.pop()
            if p.is_symlink(): items=[p]
            elif p.is_dir(): items=list(p.iterdir())
            else: items=[]
            for v in items:
                count+=1
                if count>20000: raise RuntimeError('source alias metadata cap: hold')
                if v.is_symlink():
                    target=os.path.realpath(v)
                    if any(target==c or target.startswith(c+'/') for c in PATHS):
                        raise RuntimeError('external source alias depends on candidate')
                elif depth<item['max_depth'] and v.is_dir(): stack.append((v,depth+1))
        scans.append({'path':item['path'],'max_depth':item['max_depth'],'entries_checked':count})
    return scans


def check(source_snapshot):
    proposal=json.loads((HERE/'proposal.json').read_text())
    selected=[e for e in proposal['prospective_candidates'] if e['path'] in PATHS]
    if len(selected)!=3: raise RuntimeError('exact three candidate metadata required')
    entries=[]
    for e in selected:
        p=e['path']
        head=subprocess.check_output(['git','-C',p,'rev-parse','HEAD'],text=True).strip()
        branch=subprocess.check_output(['git','-C',p,'symbolic-ref','HEAD'],text=True).strip()
        dirty=subprocess.check_output(['git','-C',p,'status','--porcelain=v1','--untracked-files=all','--ignored=matching'],text=True,
            env={**os.environ,'GIT_OPTIONAL_LOCKS':'0'})
        if head!=e['expected_head'] or branch!=e['retained_ref'] or dirty or git('rev-parse',branch)!=head:
            raise RuntimeError('candidate ref/HEAD/status drift')
        entries.append({'path':p,'head':head,'retained_ref':branch,'status_including_ignored_untracked':dirty,
                        'root_directory_identity':identity(p)})
    old=json.loads((HERE/'protected-root-blob-retention.json').read_text())
    # Preserve the full prior685 root-original set, including the two small
    # candidates that root did NOT approve for removal.
    approved=set(PATHS); all_five=set(e['path'] for e in proposal['prospective_candidates'])
    root_paths={}
    candidate_paths=[]
    for e in old['entries']:
        if e['path'] not in all_five: continue
        rows={v['path']:v['blob'] for v in e['data_like_paths'] if v['protected_root_duplicate']}
        rows.update({v['path']:v['git_blob'] for v in e['largest_files']})
        for rel,blob in rows.items():
            if rel in root_paths and root_paths[rel]!=blob: raise RuntimeError('conflicting root original binding')
            root_paths[rel]=blob
            if e['path'] in approved: candidate_paths.append((e['path'],rel,blob))
    if len(root_paths)!=685: raise RuntimeError('protected root-original denominator differs')
    current_tree={}
    for line in subprocess.check_output(['git','-C',str(ROOT),'ls-tree','-r','-z','HEAD']).split(b'\0'):
        if line:
            fields,name=line.split(b'\t',1); current_tree[name.decode()]=fields.decode().split()[2]
    protected={}
    for rel,blob in sorted(root_paths.items()):
        if current_tree.get(rel)!=blob: raise RuntimeError('protected root Git blob drift')
        protected[rel]={'git_blob':blob,**checked_hash(ROOT/rel)}
    duplicate_checks=[]
    for path,rel,blob in candidate_paths:
        actual=checked_hash(Path(path)/rel)
        if actual['sha256']!=protected[rel]['sha256']: raise RuntimeError('candidate original bytes not duplicated at protected root')
        duplicate_checks.append({'candidate':path,'path':rel,'sha256':actual['sha256'],'identity':actual['identity']})
    scan=['git','-C',str(ROOT),'grep','-l','-I','-F']
    for p in PATHS: scan+=['-e',p]
    scan+=['HEAD','--','scripts','experiments','apps','packages',':!**/results/**',':!**/*.jsonl',':!**/*.log',':!**/node_modules/**']
    res=subprocess.run(scan,capture_output=True,text=True,timeout=30)
    if res.returncode not in (0,1) or res.stdout: raise RuntimeError('root executable/source plan depends on candidate')
    return {'schema':'walkthu-capacity-v15-fresh-three-check-v1','status':'fresh-checked-not-approved',
        'utc':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),'root_head':git('rev-parse','HEAD'),
        'source_snapshot_sha256':source_snapshot,'selected':entries,'protected_root_count':len(protected),
        'protected_root':protected,'candidate_duplicate_checks':duplicate_checks,'protected_aliases':aliases(),
        'external_source_alias_scans':external_source_aliases(),
        'process_references':process_refs(),'root_source_plan_matches':[],'spaces':space(),
        'no_removals_or_source_tool_data_changes':True,'pids221_274_still_unknown_not_proven_clear':True}


if __name__=='__main__':
    destination=HERE/'fresh-three-check.json'
    if destination.exists(): raise SystemExit('existing fresh evidence preserved; choose a new version')
    result=check(sha(Path(__file__)))
    destination.write_text(json.dumps(result,sort_keys=True,indent=2)+'\n')
    print(json.dumps({'status':result['status'],'protected_root_count':result['protected_root_count'],
        'candidate_duplicates':len(result['candidate_duplicate_checks']),'aliases':len(result['protected_aliases']),
        'process_matches':len(result['process_references']['matches']),'spaces':result['spaces'],
        'receipt':str(destination),'sha256':sha(destination)},sort_keys=True))
