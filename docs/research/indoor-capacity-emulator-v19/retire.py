"""Normal retirement of one approved clean source copy; no raw/cache deletion."""
import argparse
import ctypes
import hashlib
import json
import os
from pathlib import Path
import resource
import signal
import stat
import subprocess
import time
from guards import blob as source_blob, validate_approval, normal_remove_argv

ROOT = Path('/workspace/scratch/indoor-runtime')
HERE = Path(__file__).resolve().parent
PATHS = ('/workspace/scratch/motion-20hz-admission', '/workspace/scratch/indoor-openvins-innovations', '/workspace/scratch/indoor-openvins-calibration', '/workspace/scratch/indoor-feature-observations')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--approval-sha256', required=True)
    parser.add_argument('--approval-commit', required=True)
    parser.add_argument('--root-confirms-committed-approval', action='store_true')
    args = parser.parse_args()
    if not args.root_confirms_committed_approval: raise ValueError('committed root approval required')
    started = time.monotonic()
    resource.setrlimit(resource.RLIMIT_AS, (128*1024**2, 128*1024**2))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    os.sched_setaffinity(0, {1})
    sha = lambda b: hashlib.sha256(b).hexdigest()
    approval_bytes = (HERE/'approval.json').read_bytes()
    if sha(approval_bytes) != args.approval_sha256: raise ValueError('approval bytes changed')
    approval = json.loads(approval_bytes)
    validate_approval(approval, PATHS, sha(Path(__file__).read_bytes()),
        sha((HERE/'guards.py').read_bytes()), approval['proposal_sha256'])
    proposal_bytes = (HERE/'proposal.json').read_bytes()
    if sha(proposal_bytes) != approval['proposal_sha256']: raise ValueError('proposal changed')
    proposal = json.loads(proposal_bytes)
    if [v['path'] for v in proposal['candidates']] != list(PATHS): raise ValueError('scope changed')
    out = Path(approval['output_directory'])
    if out.parent != Path('/workspace/scratch/indoor-capacity-emulator-v19-external') or not out.name.startswith('actual-'): raise ValueError('exact fresh workspace output scope')
    if out.exists() or any(p.is_symlink() for p in out.parents): raise ValueError('fresh output required')
    out.mkdir(parents=True, mode=0o700)
    result = {'schema': 'walkthu-guest-source-capacity-actual/v1', 'status': 'pending',
        'approval_sha256': args.approval_sha256, 'approval_commit': args.approval_commit,
        'no_force_prune_branch_raw_cache_or_artifact_deletion': True, 'entries': [], 'commands': [],
        'known_unreadable_infrastructure': [221, 274], 'global_process_absence_claimed': False}
    baseline = None
    child = None
    groups = []
    def guard():
        nonlocal baseline
        if time.monotonic()-started >= 240: raise TimeoutError('whole240s including all commands')
        events = dict(line.split() for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
        oom = {k: int(events[k]) for k in ('oom', 'oom_kill', 'oom_group_kill')}
        if baseline is None: baseline = oom
        if any(oom.values()) or oom != baseline: raise RuntimeError('OOM state changed')
        memory = dict(line.split() for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())
        if sum(int(memory[k]) for k in ('anon', 'shmem', 'kernel'))+(2*1024**3+640*1024**2) >= 15*1024**3:
            raise RuntimeError('shared memory forecast')
        for p, reserve in (('/workspace', 128*1024**2), ('/tmp', 512*1024**2)):
            s = os.statvfs(p)
            if s.f_bavail*s.f_frsize < reserve: raise RuntimeError('filesystem reserve')
    def save():
        result['elapsed_s_before_receipt'] = time.monotonic()-started
        body = (json.dumps(result, indent=2)+'\n').encode()
        with (out/'receipt.pending').open('wb') as stream:
            stream.write(body); stream.flush(); os.fsync(stream.fileno())
        os.replace(out/'receipt.pending', out/'receipt.json')
    def command(argv, cap=15):
        nonlocal child
        if argv[0]=='git': argv=[argv[0],'--no-optional-locks','-c','core.preloadIndex=false','-c','index.threads=1',*argv[1:]]
        row={'argv':argv,'cap_s':cap,'status':'started'};result['commands'].append(row)
        guard(); child = subprocess.Popen(argv, cwd=ROOT, env={**os.environ, 'GIT_OPTIONAL_LOCKS':'0'},
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, start_new_session=True)
        groups.append(child.pid)
        at = time.monotonic()
        try:
            while True:
                try:
                    stdout, stderr = child.communicate(timeout=.5)
                    break
                except subprocess.TimeoutExpired:
                    guard()
                    if time.monotonic()-at >= cap: raise TimeoutError('owned command cap')
            guard()
            if time.monotonic()-at >= cap: raise TimeoutError('owned completion observed after command cap')
            row.update(exit_code=child.returncode,wall_s=time.monotonic()-at)
            if child.returncode: raise RuntimeError('normal command refused: '+stderr.decode(errors='replace')[:256])
            row['status']='passed'
            return stdout
        finally:
            if child.poll() is None:
                os.killpg(child.pid, signal.SIGKILL); child.communicate(timeout=3)
            child = None
    def owned():
        rows = []
        while True:
            try:
                if os.waitpid(-1, os.WNOHANG)[0] == 0: break
            except ChildProcessError: break
        for p in Path('/proc').glob('[0-9]*'):
            try:
                fields = (p/'stat').read_text().rsplit(') ', 1)[1].split()
                if int(fields[1]) == os.getpid() or int(fields[2]) in groups:
                    rows.append({'pid':int(p.name), 'ppid':int(fields[1]), 'pgid':int(fields[2]),
                                 'state':fields[0], 'start_ticks':fields[19]})
            except (OSError, ValueError, IndexError): pass
        return rows
    def group_states():
        rows = []
        for group in groups:
            try:
                os.killpg(group, 0); state = 'present'
            except ProcessLookupError: state = 'absent'
            except OSError: state = 'UNKNOWN'
            rows.append({'pgid': group, 'state': state})
        return rows
    def git(*argv): return command(['git', '-C', str(ROOT), *argv])
    def tree(path):
        return {name.decode(): fields.decode().split() for fields, name in
            (v.split(b'\t', 1) for v in command(['git', '-C', str(path), 'ls-tree', '-r', '-z', 'HEAD']).split(b'\0') if v)}
    def stamp(path):
        s = path.lstat()
        return (s.st_dev, s.st_ino, s.st_mode, s.st_nlink, s.st_size, s.st_mtime_ns, s.st_ctime_ns)
    def blob(path, expected):
        return source_blob(path, expected, guard)
    # Reuse only the read-only process scanner, with the exact new scope. Its
    # original candidate/check/hash/removal functions are never invoked.
    def references():
        source = (ROOT/'docs/research/indoor-capacity-v15/fresh_three.py').read_bytes()
        if sha(source) != approval['process_scanner_source_sha256']: raise ValueError('scanner source drift')
        namespace = {'__file__': str(ROOT/'docs/research/indoor-capacity-v15/fresh_three.py'), '__name__':'capacity_readonly'}
        exec(compile(source, namespace['__file__'], 'exec'), namespace)
        namespace['PATHS'] = PATHS
        return namespace['process_refs']()
    def aliases():
        observed = []
        for line in git('worktree', 'list', '--porcelain').decode().splitlines():
            if not line.startswith('worktree '): continue
            worktree = Path(line[9:])
            for relative in ('node_modules', 'apps/web/node_modules', 'apps/mobile/node_modules', 'packages/shared/node_modules'):
                p = worktree/relative
                items = [p] if p.is_symlink() else list((p/'@walkthrough').glob('*')) if (p/'@walkthrough').is_dir() else []
                for item in items:
                    if item.is_symlink():
                        target = str(item.resolve())
                        if any(target == c or target.startswith(c+'/') for c in PATHS): raise ValueError('inbound source alias')
                        observed.append((str(item), os.readlink(item), target, item.lstat().st_ino))
        return sorted(observed)
    try:
        guard(); result['spaces_before'] = {p: os.statvfs(p).f_bavail*os.statvfs(p).f_frsize for p in ('/workspace', '/tmp')}; save()
        if git('show', args.approval_commit+':docs/research/indoor-capacity-emulator-v19/approval.json') != approval_bytes:
            raise ValueError('approval not present at published commit')
        git('merge-base', '--is-ancestor', args.approval_commit, 'HEAD')
        if ctypes.CDLL(None).prctl(36, 1, 0, 0, 0) != 0: raise RuntimeError('subreaper unavailable')
        root_tree = tree(ROOT); protected = {}
        for candidate in proposal['candidates']:
            for row in candidate['large_files']:
                if row['root_same_path_same_blob']:
                    p=ROOT/row['path'];rel=row['path']
                    if root_tree[rel][2]!=row['git_blob']: raise ValueError('protected root Git blob changed')
                    protected[rel]=blob(p,row['git_blob'])
                elif Path(row['path']).name!='package-lock.json' or not row['common_Git_object_exists'] or row['restore_ref']!=candidate['retained_branch_ref']:
                    raise ValueError('non-root-duplicate data-like source not independently restorable')
        result['protected_root_unique_files'] = len(protected)
        original_aliases = aliases(); result['processes_before'] = references(); directories = {}
        for c in proposal['candidates']:
            path = Path(c['path']); directories[c['path']] = stamp(path)[:3]
            if path.is_symlink(): raise ValueError('candidate directory alias')
            if command(['git','-C',str(path),'rev-parse','HEAD']).decode().strip() != c['head']: raise ValueError('HEAD changed')
            if command(['git','-C',str(path),'symbolic-ref','HEAD']).decode().strip() != c['retained_branch_ref']: raise ValueError('branch changed')
            if git('rev-parse', c['retained_branch_ref']).decode().strip() != c['head']: raise ValueError('retained ref changed')
            if command(['git','-C',str(path),'status','--porcelain=v1','--ignored=matching','--untracked-files=all']): raise ValueError('not completely clean')
            files = tree(path)
            if len(files)!=c['materialized_files']: raise ValueError('unexpected sparse/materialized source shape')
            if len(files) != c['tracked_index_count']: raise ValueError('source denominator changed')
            parents = {'.'}
            for rel, (mode, kind, expected) in files.items():
                if kind != 'blob' or mode not in ('100644', '100755'): raise ValueError('nonregular tracked input')
                blob(path/rel, expected)
                parents.update(str(p) for p in Path(rel).parents)
            for base, dirs, members in os.walk(path):
                for name in dirs:
                    p = Path(base)/name
                    if p.is_symlink() or str(p.relative_to(path)) not in parents: raise ValueError('extra directory/cache')
                for name in members:
                    if str((Path(base)/name).relative_to(path)) not in files and Path(base)/name != path/'.git':
                        raise ValueError('extra untracked/ignored file')
        for c in proposal['candidates']:
            path = Path(c['path']); guard(); references()
            for rel,expected in protected.items(): blob(ROOT/rel,expected)
            if aliases() != original_aliases: raise ValueError('dependency aliases changed')
            if stamp(path)[:3] != directories[c['path']]: raise ValueError('directory identity changed')
            if command(['git','-C',str(path),'rev-parse','HEAD']).decode().strip() != c['head']: raise ValueError('HEAD changed before remove')
            if command(['git','-C',str(path),'symbolic-ref','HEAD']).decode().strip() != c['retained_branch_ref']: raise ValueError('branch changed before remove')
            if git('rev-parse', c['retained_branch_ref']).decode().strip() != c['head']: raise ValueError('retained ref changed before remove')
            if command(['git','-C',str(path),'status','--porcelain=v1','--ignored=matching','--untracked-files=all']): raise ValueError('source no longer clean')
            # Rehash this exact source immediately before its normal removal.
            for rel,(mode,kind,expected) in tree(path).items(): blob(path/rel,expected)
            entry = {'path': str(path), 'head': c['head'], 'argv': normal_remove_argv(ROOT,path,PATHS), 'status':'started'}
            result['entries'].append(entry); save(); command(entry['argv'], 45)
            if os.path.lexists(path) or git('rev-parse', c['retained_branch_ref']).decode().strip() != c['head']:
                raise ValueError('removal/ref postcondition failed')
            entry.update(status='removed-normally-ref-retained', actual_exit=0); save()
        for rel, expected in protected.items(): blob(ROOT/rel, expected)
        if aliases() != original_aliases: raise ValueError('protected alias changed after removal')
        if owned(): raise RuntimeError('owned command descendants remain; no cleanup/absence invented')
        result.update(status='passed', protected_root_post_held=True, aliases_before_after=len(original_aliases),
                      processes_after=references(), root_source_directories_absent=all(not os.path.lexists(p) for p in PATHS))
    except BaseException as error:
        result.update(status='failed-or-held', error_type=type(error).__name__, error=str(error)[:512])
    finally:
        # Every subprocess above is awaited; no broad process signalling/removal.
        try: guard()
        except BaseException as error:
            result.update(status='failed-or-held', final_guard_error=type(error).__name__+': '+str(error))
        result['final_owned'] = owned()
        result['final_groups'] = group_states()
        if result['final_owned'] or any(g['state'] != 'absent' for g in result['final_groups']): result['status'] = 'failed-or-held'
        result['spaces_after'] = {p: os.statvfs(p).f_bavail*os.statvfs(p).f_frsize for p in ('/workspace', '/tmp')}
        result['wall_before_publication_s'] = time.monotonic()-started; save()
    try:
        guard()
        if owned() or any(g['state'] != 'absent' for g in group_states()): raise RuntimeError('post-publication ownership unknown')
        os.set_blocking(1, False)
        body = (json.dumps({'status':result['status'], 'receipt_sha256':sha((out/'receipt.json').read_bytes()),
            'wall_s':time.monotonic()-started, 'entries':result['entries'], 'spaces_after':result['spaces_after'],
            'requires_actual_exit0_and_external_wall_within240s': True})+'\n').encode()
        if len(body) > 8192 or os.write(1, body) != len(body): raise RuntimeError('terminal delivery failed')
        guard()
        if owned() or any(g['state'] != 'absent' for g in group_states()): raise RuntimeError('terminal ownership unknown')
    except BaseException as error:
        result.update(status='failed-or-held', terminal_error=type(error).__name__+': '+str(error)); save()
    return 0 if result['status'] == 'passed' and time.monotonic()-started < 240 else 1


if __name__ == '__main__': raise SystemExit(main())
