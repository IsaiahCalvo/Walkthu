"""Finite, exact-input default application gate in a NEW TMP worktree.

Preparation is a separate admitted phase. This caller never installs packages,
materializes sources, changes Next config, or removes old outputs. It requires
a pre-created NEW .next directory link and freezes its exact target in the plan.
"""
import argparse
import ctypes
import hashlib
import json
import os
from pathlib import Path
import signal
import stat
import subprocess
import time

START = time.monotonic()
M = 1024 ** 2
G = 1024 ** 3
q = argparse.ArgumentParser()
q.add_argument('--plan', required=True, type=Path)
q.add_argument('--sha256', required=True)
a = q.parse_args()
raw = a.plan.read_bytes()
assert hashlib.sha256(raw).hexdigest() == a.sha256
p = json.loads(raw)
assert p['schema'] == 'walkthu-final-integrated-gate/v3-owned-output-bridge' and p['release'] is True
stage = p['stage']
assert stage in ('build', 'full')
assert p['command'] == ['npm', 'run', 'build' if stage == 'build' else 'verify:lint']
assert p['workers'] in (1, 3) and p['node_options'] == '--max-old-space-size=2048'
assert p['own_future_bytes'] == (4 if p['workers'] == 3 else 3) * G
assert p['other_future_bytes'] >= 128 * M and p['inside_margin_bytes'] == G
assert p['bounds'] == {'pre_s': 90, 'inner_s': 3680 if stage == 'full' else 720,
                       'cleanup_s': 20, 'post_s': 90, 'publication_s': 20,
                       'whole_s': 3900 if stage == 'full' else 940}
root = Path(p['root'])
out = Path(p['output'])
next_output = Path(p['next_output'])
assert root.is_relative_to('/tmp') and out.is_relative_to('/dev/shm')
assert next_output.is_relative_to('/dev/shm') and not out.exists()
assert root != Path(p['canonical_root'])
assert (root / 'apps/web/.next').is_symlink()
assert (root / 'apps/web/.next').resolve(strict=True) == next_output
out.mkdir(mode=0o700)
for name in ('temp', 'cache'):
    (out / name).mkdir()
os.sched_setaffinity(0, set(p['cpu_affinity']))
assert ctypes.CDLL(None, use_errno=True).prctl(36, 1, 0, 0, 0) == 0
known = {}
groups = set()
samples = []
child = None
code = None
failure = None
interruptions = []
cleaning = False


def interrupt(number, _frame):
    interruptions.append(number)
    if not cleaning:
        raise InterruptedError('owner signal ' + str(number))


signal.signal(signal.SIGTERM, interrupt)
signal.signal(signal.SIGINT, interrupt)


def table():
    result = {}
    for directory in Path('/proc').glob('[0-9]*'):
        try:
            f = (directory / 'stat').read_text().rsplit(') ', 1)[1].split()
            result[int(directory.name)] = {
                'start_ticks': f[19], 'parent': int(f[1]), 'group': int(f[2]),
                'state': f[0], 'rss': int(f[21]) * os.sysconf('SC_PAGE_SIZE')}
        except (FileNotFoundError, ProcessLookupError):
            pass
    return result


def owned():
    t = table()
    selected = {i for i, v in t.items() if v['parent'] == os.getpid()
                or i in known and v['start_ticks'] == known[i]['start_ticks']}
    while True:
        more = {i for i, v in t.items() if v['parent'] in selected}
        if more <= selected:
            break
        selected |= more
    for i in selected:
        known[i] = t[i]
        groups.add(t[i]['group'])
    return {i: t[i] for i in selected}


def sha(path):
    with Path(path).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def allocated(directory):
    total = 0
    for path in directory.rglob('*'):
        try:
            s = path.lstat()
        except FileNotFoundError:
            continue
        if stat.S_ISREG(s.st_mode):
            total += s.st_blocks * 512
    return total


def bridge_policy(proof, plan, observation):
    assert proof['sourceRoot'] == plan['root']
    assert proof['logicalLink'] == str(Path(plan['root']) / 'apps/web/.next')
    assert proof['nextPath'] == plan['next_output']
    assert proof['namespace'] == str(Path(plan['next_output']).parent)
    assert proof['bridgePath'] == str(Path(proof['namespace']) / 'node_modules')
    assert proof['installedPath'] == str(Path(plan['root']) / 'node_modules')
    assert proof['bridge']['raw'] == proof['installedPath']
    assert proof['bridge']['resolved'] == proof['installedPath']
    assert observation['held'] is True
    # Only the exact sibling bridge is authorized. No internal output aliases.
    assert observation['next']['symlinksNotFollowed'] == 0
    return True


def bridge_guard():
    # Execute only the exact small builtins-only guard bodies admitted in plan.
    for pin in p['bridge_guard_pins']:
        assert sha(pin['path']) == pin['sha256'], pin['path']
    env = os.environ.copy()
    env.pop('NODE_PATH', None)
    env['NODE_COMPILE_CACHE'] = str(out / 'cache/bridge-node')
    value = json.loads(subprocess.check_output(
        [p['node'], p['bridge_guard_cli'], 'verify', p['bridge_proof']['path']],
        env=env, text=True, timeout=3))
    proof = json.loads(Path(p['bridge_proof']['path']).read_bytes())
    assert bridge_policy(proof, p, value)
    return value


def sample(stage_name):
    bridge = bridge_guard()
    s = dict(x.split() for x in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())
    events = dict(x.split() for x in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
    t = table()
    r = {'elapsed_s': time.monotonic() - START, 'stage': stage_name,
         'memory_current': int(Path('/sys/fs/cgroup/memory.current').read_text()),
         'memory_stat': {k: int(v) for k, v in s.items()},
         'conservative': sum(int(s[k]) for k in
                             ('anon', 'shmem', 'kernel', 'file_dirty', 'file_writeback', 'unevictable')),
         'oom': {k: int(events[k]) for k in ('oom', 'oom_kill', 'oom_group_kill')},
         'free': {f: os.statvfs(f).f_bavail * os.statvfs(f).f_frsize
                  for f in ('/tmp', '/workspace', '/dev/shm')},
         'own_rss': sum(v['rss'] for v in owned().values()) + t[os.getpid()]['rss'],
         'next_allocated': bridge['next']['allocatedBytes'], 'bridge_held': bridge['held'],
         'evidence_allocated': allocated(out)}
    samples.append(r)
    assert len(samples) <= 4500 and not any(r['oom'].values())
    assert r['conservative'] + p['other_future_bytes'] + G < 15 * G
    assert r['own_rss'] < p['own_future_bytes']
    assert r['next_allocated'] <= p['next_total_cap_bytes']
    assert r['evidence_allocated'] <= p['evidence_total_cap_bytes']
    assert r['free']['/tmp'] >= 512 * M
    assert r['free']['/workspace'] >= 128 * M
    assert r['free']['/dev/shm'] >= 512 * M
    return r


def guard(deadline):
    """Every declared pathname checked; same inode body hashed once this phase."""
    cache = {}

    def check(path, expected, metadata=None):
        assert time.monotonic() < deadline, 'all-body guard deadline'
        path = Path(path)
        before = path.stat()
        assert stat.S_ISREG(before.st_mode) and not path.is_symlink(), str(path)
        if metadata:
            assert all(getattr(before, k) == v for k, v in metadata.items()), str(path)
        key = (before.st_dev, before.st_ino)
        fingerprint = (before.st_size, before.st_mtime_ns, before.st_ctime_ns)
        if key not in cache:
            cache[key] = (fingerprint, sha(path))
        assert cache[key] == (fingerprint, expected), str(path)
        after = path.stat()
        # A read may legitimately advance atime. Identity, body metadata and
        # link count must remain held; access-time changes are not body writes.
        assert all(getattr(before, name) == getattr(after, name) for name in
                   ('st_dev', 'st_ino', 'st_size', 'st_mtime_ns', 'st_ctime_ns', 'st_nlink')), \
            'input changed during hash ' + str(path)

    assert a.plan.read_bytes() == raw
    for pin in p['pins']:
        check(pin['path'], pin['sha256'])
    for pin in p['prior_outputs']:
        check(pin['path'], pin['sha256'])
    for pin in p['preserved_failed_output_files']:
        check(pin['path'], pin['sha256'], pin['stat'])
    source = json.loads(Path(p['source_manifest']['path']).read_bytes())
    check(p['source_manifest']['path'], p['source_manifest']['sha256'])
    for row in source:
        check(root / row['relative'], row['sha256'], row['targetStat'])
        check(Path(p['canonical_root']) / row['relative'], row['sha256'], row['canonicalStat'])
        check(row['selected'], row['sha256'], row['selectedStat'])
    check(p['dependencies']['path'], p['dependencies']['sha256'])
    deps = json.loads(Path(p['dependencies']['path']).read_bytes())
    for row in deps['files']:
        check(row['source'], row['sha256'], row['sourceStat'])
        check(row['target'], row['sha256'], row['targetStat'])
    for alias, target in deps['aliases'].items():
        alias = Path(alias)
        assert alias.is_symlink() and alias.resolve(strict=True) == Path(target).resolve(strict=True)
        assert alias.resolve(strict=True).is_relative_to(root)
    assert (root / 'apps/web/.next').is_symlink()
    assert (root / 'apps/web/.next').resolve(strict=True) == next_output
    for directory in (root, Path(p['canonical_root'])):
        assert subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=directory,
                                       text=True, timeout=10).strip() == p['source_head']
        dirty = subprocess.check_output(['git', 'status', '--porcelain', '--untracked-files=all'],
                                        cwd=directory, text=True, timeout=10)
        allowed = {'?? docs/research/indoor-final-integration/' + p['label'] + suffix
                   for suffix in ('.json', '.claim', '.log')}
        if directory == root:
            allowed |= {'?? ' + str(Path(pin['path']).relative_to(root))
                        for pin in p['prior_outputs']}
        assert not [line for line in dirty.splitlines() if line not in allowed], dirty
    assert bridge_guard()['held'] is True
    assert time.monotonic() < deadline, 'all-body guard deadline'
    return {'unique_inodes_hashed': len(cache), 'source_paths': len(source),
            'installed_paths': len(deps['files']), 'aliases': len(deps['aliases'])}


def publish(result):
    temporary = out / 'receipt.pending.json'
    with temporary.open('w') as stream:
        json.dump(result, stream, indent=2)
        stream.write('\n')
        stream.flush()
        os.fsync(stream.fileno())
    os.replace(temporary, out / 'receipt.json')


result = {'schema': 'walkthu-final-integrated-gate-result/v3-owned-output-bridge', 'status': 'pending',
          'plan_sha256': a.sha256, 'source_head': p['source_head'], 'stage': stage,
          'command': p['command'], 'command_started': False}
publish(result)
pre = post = core = None
pre_elapsed = post_elapsed = cleanup_elapsed = None
original_residue = None
try:
    first = sample('admission')
    assert (first['conservative'] + p['own_future_bytes'] + p['other_future_bytes'] + G
            + p['next_growth_reserve_bytes'] + p['evidence_total_cap_bytes']
            + p['tmp_growth_reserve_bytes']) < 15 * G
    assert first['free']['/tmp'] >= 512 * M + p['tmp_growth_reserve_bytes']
    assert first['free']['/dev/shm'] >= 512 * M + p['next_growth_reserve_bytes'] + p['evidence_total_cap_bytes']
    assert next_output.exists() and first['next_allocated'] == p['initial_next_allocated_bytes']
    pre = guard(START + 90)
    pre_elapsed = time.monotonic() - START
    env = os.environ.copy()
    env.pop('NODE_PATH', None)
    env.update(PATH=str(Path(p['node']).parent) + ':/usr/bin:/bin',
               NODE_OPTIONS=p['node_options'], VITEST_MAX_WORKERS=str(p['workers']),
               PYTHONDONTWRITEBYTECODE='1', TMPDIR=str(out / 'temp'), TMP=str(out / 'temp'),
               TEMP=str(out / 'temp'), NODE_COMPILE_CACHE=str(out / 'cache/node'),
               XDG_CACHE_HOME=str(out / 'cache'), NPM_CONFIG_CACHE=str(out / 'cache/npm'),
               NEXT_TELEMETRY_DISABLED='1', CI='1')
    assert not env.get('NEXT_FONT_GOOGLE_MOCKED_RESPONSES')
    argv = [p['python'], '-B', str(root / 'scripts/check-application-gate.py'), str(root),
            '--label', p['label'], '--workers', str(p['workers']), '--stage', stage]
    with (out / 'supervisor.log').open('xb') as stream:
        child = subprocess.Popen(argv, cwd=root, env=env, stdout=stream,
                                 stderr=subprocess.STDOUT, start_new_session=True)
        result.update(status='running', command_started=True, child_pid=child.pid)
        publish(result)
        deadline = time.monotonic() + p['bounds']['inner_s']
        print(json.dumps({'actual_started': True, 'pid': child.pid, 'plan_sha256': a.sha256}), flush=True)
        while child.poll() is None:
            sample('default-' + stage)
            assert time.monotonic() < deadline, 'inner supervisor envelope'
            time.sleep(1)
        code = child.wait()
except BaseException as error:
    failure = repr(error)
finally:
    cleaning = True
    cleanup_start = time.monotonic()
    original_residue = owned()
    for sig in (signal.SIGTERM, signal.SIGKILL):
        current = owned()
        for group in {v['group'] for v in current.values()}:
            try:
                os.killpg(group, sig)
            except ProcessLookupError:
                pass
        until = min(cleanup_start + 20, time.monotonic() + (15 if sig == signal.SIGTERM else 3))
        while current and time.monotonic() < until:
            if child:
                child.poll()
            try:
                while os.waitpid(-1, os.WNOHANG)[0]:
                    pass
            except ChildProcessError:
                pass
            current = owned()
            time.sleep(.05)
    cleanup_elapsed = time.monotonic() - cleanup_start
    if child and code is None:
        code = child.poll()
remaining = owned()
t = table()
pid_absence = {str(i): not (i in t and t[i]['start_ticks'] == v['start_ticks']) for i, v in known.items()}
group_absence = {str(g): not any(v['group'] == g for v in t.values()) for g in groups}
post_start = time.monotonic()
try:
    post = guard(post_start + 90)
    path = root / 'docs/research/indoor-final-integration' / (p['label'] + '.json')
    if child is not None:
        core = {'body': json.loads(path.read_bytes()), 'sha256': sha(path), 'path': str(path)}
    sample('post-source-cleanup')
    post_elapsed = time.monotonic() - post_start
    assert post_elapsed < 90, 'postcheck90s'
except BaseException as error:
    failure = failure or 'postcheck: ' + repr(error)
passed = (code == 0 and not failure and pre is not None and post is not None
          and not interruptions and not remaining and all(pid_absence.values())
          and all(group_absence.values()) and cleanup_elapsed < 20 and core is not None
          and core['body'].get('passed') is True and core['body'].get('stage') == stage
          and core['body'].get('full_verification') is (stage == 'full')
          and time.monotonic() - START < p['bounds']['whole_s'] - 20)
result.update(status='passed' if passed else 'failed', actual_exit=code, failure=failure,
              preflight=pre, postcheck=post, preflight_elapsed_s=pre_elapsed,
              postcheck_elapsed_s=post_elapsed, cleanup_elapsed_s=cleanup_elapsed,
              known_pid_epochs=known, known_pid_absence=pid_absence,
              known_group_absence=group_absence, remaining_owned=remaining,
              original_residue_after_command=original_residue, interruptions=interruptions,
              core_receipt=core, samples=samples, prepublication_elapsed_s=time.monotonic() - START,
              evidence_limits=['Cloud default build/application gate only; no physical phone accuracy claim.',
                               'NEW sibling dependency bridge and child next output symlink are an actual new layout candidate; failed layout A remains failed and retained.',
                               'Installed/source bodies may share inodes; all declared paths/stat/body/aliases checked.',
                               'Resource/process ownership observations sampled, not kernel quota or global process proof.',
                               'Host loss/SIGKILL may leave pending evidence requiring independent recovery.'])
publish(result)
try:
    sample('after-receipt-publication')
except BaseException as error:
    passed = False
    result.update(status='failed', failure=result['failure'] or 'publication guard: ' + repr(error))
    publish(result)
terminal = {'status': result['status'], 'receipt': str(out / 'receipt.json'),
            'sha256': sha(out / 'receipt.json'), 'elapsed_s': time.monotonic() - START,
            'remaining_owned': owned()}
print(json.dumps(terminal), flush=True)
raise SystemExit(0 if passed and terminal['elapsed_s'] < p['bounds']['whole_s'] and not terminal['remaining_owned'] else 1)
