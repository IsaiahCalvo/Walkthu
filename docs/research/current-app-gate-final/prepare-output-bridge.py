"""Fixed NEW layout B preparation. Requires separate root admission; never builds."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import stat
import subprocess
import time
import uuid

START = time.monotonic()
M = 1024 ** 2
ROOT = Path('/tmp/walkthu-final-current-source-20261018-a')
CANONICAL = Path('/workspace/scratch/indoor-runtime')
HEAD = '69b85d2423c2402f2d0e54e53f5bef0f7d39ba50'
OLD_TARGET = Path('/dev/shm/walkthu-final-production-next-20261018-a')
NAMESPACE = Path('/dev/shm/walkthu-final-production-layout-b-20261018-a')
PRESERVED_LINK = Path('/tmp/walkthu-final-layout-a-link-preserved-20261018-a')
q = argparse.ArgumentParser()
q.add_argument('--plan', type=Path, required=True)
q.add_argument('--sha256', required=True)
a = q.parse_args()
raw = a.plan.read_bytes()
assert hashlib.sha256(raw).hexdigest() == a.sha256
p = json.loads(raw)
assert p['phase'] == 'FIXED_NEW_LAYOUT_B_SETUP_ONLY'
assert p['sourceHead'] == HEAD and p['root'] == str(ROOT)
out = Path(p['setupOutput'])
assert out == Path('/dev/shm/walkthu-output-bridge-setup-20261018-a') and not out.exists()
out.mkdir(mode=0o700)
failure = None
mutations_started = False
events = []


def sha(value):
    assert time.monotonic() - START < 50
    with Path(value).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def meta(value):
    s = Path(value).lstat()
    return {k: getattr(s, k) for k in ('st_dev', 'st_ino', 'st_mode', 'st_size',
                                     'st_mtime_ns', 'st_ctime_ns', 'st_nlink')}


def durable(name, value):
    target = out / name
    with target.open('x') as stream:
        json.dump(value, stream, indent=2)
        stream.write('\n')
        stream.flush()
        os.fsync(stream.fileno())
    descriptor = os.open(out, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)
    return target


def pin(value):
    return {'path': str(value), 'sha256': sha(value)}


def old_output():
    rows = []
    dirs = []
    assert OLD_TARGET.is_dir() and not OLD_TARGET.is_symlink()
    for directory, children, files in os.walk(OLD_TARGET, followlinks=False):
        for name in sorted(children):
            value = Path(directory) / name
            assert stat.S_ISDIR(value.lstat().st_mode) and not value.is_symlink()
            dirs.append(str(value.relative_to(OLD_TARGET)))
        for name in sorted(files):
            value = Path(directory) / name
            before = meta(value)
            assert stat.S_ISREG(before['st_mode']), 'No additional old output alias authority'
            digest = sha(value)
            assert meta(value) == before
            rows.append({'path': str(value), 'sha256': digest, 'stat': before})
    rows.sort(key=lambda row: row['path'])
    assert len(rows) == 800 and len(dirs) == 118
    return {'files': rows, 'directories': sorted(dirs)}


def source_guard():
    assert a.plan.read_bytes() == raw
    for row in p['pins']:
        assert sha(row['path']) == row['sha256'], row['path']
    allowed = {row['path'] for row in p['oldCoreFiles']}
    for directory in [ROOT, CANONICAL]:
        assert subprocess.check_output(['/usr/bin/git', 'rev-parse', 'HEAD'], cwd=directory,
                                       text=True, timeout=3).strip() == HEAD
        dirty = subprocess.check_output(['/usr/bin/git', 'status', '--porcelain', '--untracked-files=all'],
                                        cwd=directory, text=True, timeout=3).splitlines()
        if directory == CANONICAL:
            assert not dirty
        else:
            assert set(dirty) == {'?? ' + str(Path(row).relative_to(ROOT)) for row in allowed}
    for row in p['oldCoreFiles']:
        assert sha(row['path']) == row['sha256']


def terminal_guard(path, flag):
    terminal = json.loads(Path(path).read_bytes())
    assert terminal[flag] is True
    live = {}
    for directory in Path('/proc').glob('[0-9]*'):
        try:
            f = (directory / 'stat').read_text().rsplit(') ', 1)[1].split()
            live[directory.name] = {'epoch': f[19], 'group': int(f[2])}
        except (FileNotFoundError, ProcessLookupError):
            pass
    for pid, row in terminal['epochs'].items():
        assert not (pid in live and live[pid]['epoch'] == row['start_ticks'])
    for group in terminal['group_absence']:
        assert not any(row['group'] == int(group) for row in live.values())


def node(*args):
    env = os.environ.copy()
    env.pop('NODE_PATH', None)
    env['NODE_COMPILE_CACHE'] = str(out / 'node-cache')
    return json.loads(subprocess.check_output([p['node'], p['cli'], *args],
                                              env=env, text=True, timeout=3))


new_plan = None
try:
    source_guard()
    terminal_guard(p['failedATerminal'], 'terminal_released')
    terminal_guard(p['nineControlsTerminal'], 'passed')
    terminal_guard(p['eightControlsTerminal'], 'passed')
    for name, count in [('nineControlsReceipt', 9), ('eightControlsReceipt', 8)]:
        controls = json.loads(Path(p[name]).read_bytes())
        assert controls['status'] == 'passed' and controls['source_pre_post_held']
        assert controls['controls_expected'] == count
    assert not NAMESPACE.exists() and not NAMESPACE.is_symlink()
    assert not PRESERVED_LINK.exists() and not PRESERVED_LINK.is_symlink()
    logical = ROOT / 'apps/web/.next'
    before = meta(logical)
    original = json.loads(Path(p['originalLinkRecord']).read_bytes())
    mapping = dict(zip(['dev', 'ino', 'mode', 'size', 'mtime_ns', 'ctime_ns', 'nlink'], before.values()))
    assert mapping == original['link_lstat'] and os.readlink(logical) == str(OLD_TARGET)
    assert logical.resolve(strict=True) == OLD_TARGET
    preserved = old_output()
    inventory = durable('failed-a-preserved-files.json', preserved)
    durable('layout-intent.json', {'logical': str(logical), 'before': before,
                                 'oldTarget': str(OLD_TARGET), 'retainedLink': str(PRESERVED_LINK),
                                 'newNamespace': str(NAMESPACE), 'sourceHead': HEAD,
                                 'oldOutputInventorySha256': sha(inventory)})
    # All three fresh owned names are admitted explicitly. No target/source unlink.
    mutations_started = True
    NAMESPACE.mkdir(mode=0o700)
    (NAMESPACE / 'next').mkdir(mode=0o700)
    (NAMESPACE / 'node_modules').symlink_to(ROOT / 'node_modules', target_is_directory=True)
    os.rename(logical, PRESERVED_LINK)
    after = meta(PRESERVED_LINK)
    assert all(before[k] == after[k] for k in before if k != 'st_ctime_ns')
    assert os.readlink(PRESERVED_LINK) == str(OLD_TARGET)
    logical.symlink_to(NAMESPACE / 'next', target_is_directory=True)
    durable('old-link-retained.json', {'path': str(PRESERVED_LINK), 'before': before,
                                     'after': after, 'raw': os.readlink(PRESERVED_LINK)})
    proof = durable('bridge-proof.json', node('capture', str(ROOT), str(NAMESPACE), str(logical)))
    assert node('verify', str(proof)) == {
        'held': True, 'next': {'allocatedBytes': 0, 'regularBytes': 0,
                            'regularFiles': 0, 'symlinksNotFollowed': 0}}
    assert old_output() == preserved
    original_plan = json.loads(Path(p['originalBuildPlan']).read_bytes())
    assert original_plan['schema'] == 'walkthu-final-integrated-gate/v2'
    assert original_plan['source_head'] == HEAD and original_plan['stage'] == 'build'
    identity = str(uuid.uuid4())
    new_plan = dict(original_plan)
    new_plan.update(schema='walkthu-final-integrated-gate/v3-owned-output-bridge',
                    next_output=str(NAMESPACE / 'next'), initial_next_allocated_bytes=0,
                    label='final-build-' + identity,
                    output='/dev/shm/walkthu-final-bridge-build-actual-' + identity,
                    bridge_guard_cli=p['cli'], bridge_proof=pin(proof),
                    bridge_guard_pins=[pin(p['cli']), pin(p['module']), pin(proof)],
                    preserved_failed_output_files=preserved['files'],
                    prior_outputs=p['oldCoreFiles'])
    old_runner = '/tmp/walkthu-capture-runtime-qualification/docs/research/current-app-gate-final/run-final-integrated.py'
    new_plan['pins'] = [row for row in original_plan['pins'] if row['path'] != old_runner]
    new_plan['pins'] += [pin(p['runner']), pin(p['cli']), pin(p['module']), pin(proof),
                         pin(p['failedAReceipt']), pin(p['failedATerminal']),
                         pin(p['originalBuildPlan']), pin(inventory), pin(Path(__file__).resolve()),
                         pin(p['nineControlsReceipt']), pin(p['eightControlsReceipt'])]
    new_plan['evidence_limits'] += [
        'Layout A production failed at generated Node PostCSS dependency resolution; original failed outputs and link inode retained.',
        'NEW layout B has only child next output plus exact sibling node_modules alias into isolated root; actual support still unqualified.',
        'Exact original95cd source/dependency manifests reused after held A pre/post guards; actual B full-body pre/post guards remain mandatory.',
        'Bridge body/path/identity guards run at admission, every resource sample and full pre/post; all internal output symlinks are refused.',
    ]
    plan_path = durable('build-plan.json', new_plan)
    source_guard()
    assert old_output() == preserved
    assert node('verify', str(proof))['held'] is True
except BaseException as error:
    failure = repr(error)
result = {'schema': 'walkthu-fixed-output-bridge-setup-result/v1',
          'status': 'passed' if failure is None else 'failed', 'failure': failure,
          'sourceHead': HEAD, 'mutationsStarted': mutations_started,
          'oldAOutputsPreserved': failure is None, 'oldALinkInodeRetained': failure is None,
          'buildPlan': None if failure or new_plan is None else pin(out / 'build-plan.json'),
          'elapsed_s': time.monotonic() - START, 'buildExecuted': False,
          'limits': ['No automatic rollback, cleanup, retry, install, app/config/root/bundler/font or NODE_PATH changes.',
                     'Partial new layout, durable intent and failed evidence remain on failure.',
                     'Default production command requires new exact plan and fresh root admission.']}
durable('receipt.json', result)
print(json.dumps(result), flush=True)
raise SystemExit(0 if failure is None else 1)
