"""MIT exact-cache continuation. Compilation/runtime require a new CPU release.

freeze/verify use Ninja dry-run and dependency metadata only, never a compiler.
The original failed attempt and its source freeze are immutable inputs.
"""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import re
import subprocess
import time
from types import SimpleNamespace
import uuid

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('original_native_method', HERE / 'native_parity.py')
original = importlib.util.module_from_spec(spec)
spec.loader.exec_module(original)
ROOT = original.ROOT
BUILD = ROOT / 'native-build'
RESULTS = HERE / 'results'
FREEZE = HERE / 'continuation-freeze.json'
DEADLINE = None
FINALIZATION_RESERVE_S = 20
TARGETS = ['frontend_threaded', 'frontend_direct', 'frontend_scalar', 'detector_compare']
EXPECTED_COMPILES = {
    'CMakeFiles/frontend_scalar.dir/probe.cpp.o',
    'CMakeFiles/frontend_scalar.dir/workspace/scratch/basalt-browser-frontend-external/detector-port/basalt_detect_entry.cpp.o',
    'CMakeFiles/detector_compare.dir/detector_probe.cpp.o',
    'CMakeFiles/detector_compare.dir/workspace/scratch/basalt-browser-frontend-external/detector-port/basalt_detect_native.cpp.o',
    'CMakeFiles/detector_compare.dir/workspace/scratch/basalt-browser-frontend-external/detector-port/basalt_detect_scalar.cpp.o',
}
SYSTEM_ROOTS = [
    '/usr/include/c++/14', '/usr/include/x86_64-linux-gnu/c++/14',
    '/usr/lib/gcc/x86_64-linux-gnu/14/include',
    '/usr/include/x86_64-linux-gnu/bits', '/usr/include/x86_64-linux-gnu/sys',
    '/usr/include/x86_64-linux-gnu/asm', '/usr/include/asm-generic', '/usr/include/linux',
]


def sha(path):
    digest = hashlib.sha256()
    with Path(path).open('rb') as stream:
        while True:
            remaining_time()
            chunk = stream.read(1024 * 1024)
            if not chunk:
                break
            digest.update(chunk)
    remaining_time()
    return digest.hexdigest()


def remaining_time():
    seconds = 180 if DEADLINE is None else DEADLINE - time.monotonic()
    if seconds <= 0:
        raise TimeoutError('Inclusive continuation180s deadline exhausted')
    return seconds


def metadata(args):
    """No shell; only fixed Ninja -n/-t or ldd introspection callers below."""
    output = subprocess.check_output([str(x) for x in args], timeout=min(5, remaining_time()))
    if len(output) > 1024 * 1024:
        raise ValueError('Source metadata exceeds1MiB')
    remaining_time()
    return output.decode()


def plan():
    text = metadata([original.NINJA, '-C', BUILD, '-n', '-v'])
    actions = []
    for line in text.splitlines():
        match = re.match(r'^\[\d+/\d+\] (.*)$', line)
        if match:
            actions.append(match.group(1))
    return actions


def validate_plan(actions):
    """Reject any regeneration, reused-object rebuild, altered target or subset."""
    import shlex
    compiles, links = set(), set()
    if len(actions) != 7:
        raise ValueError('Exactly five remaining compilations and two links required')
    for action in actions:
        words = shlex.split(action)
        if '-o' not in words or not any(Path(w).name == 'x86_64-linux-gnu-g++-14' for w in words):
            raise ValueError('Unexpected regeneration/tool action')
        output = words[words.index('-o') + 1]
        if '-c' in words:
            compiles.add(output)
        else:
            links.add(output)
    if compiles != EXPECTED_COMPILES or links != {'frontend_scalar', 'detector_compare'}:
        raise ValueError('Plan would rebuild preserved input or change remaining targets')


def dependency_files():
    text = metadata([original.NINJA, '-C', BUILD, '-t', 'deps'])
    paths = set()
    for line in text.splitlines():
        if not line.startswith('    '):
            continue
        path = Path(line.strip())
        path = path if path.is_absolute() else BUILD / path
        if not path.is_file():
            raise ValueError('Missing observed dependency: ' + str(path))
        paths.add(path)
    return paths


def loaded_files(binary):
    text = metadata(['ldd', binary])
    if 'not found' in text:
        raise ValueError('Missing loaded dependency')
    return {Path(word) for line in text.splitlines() for word in line.split() if word.startswith('/')}


def hash_files(paths):
    return {str(p): sha(p) for p in sorted(set(paths))}


def check_hashes(files):
    for path, digest in files.items():
        if sha(Path(path)) != digest:
            raise ValueError('Continuation input changed: ' + path)


def bounded_git_output(args, **kwargs):
    if not args or args[0] != 'git':
        raise ValueError('Only inherited Git source metadata is permitted')
    kwargs['timeout'] = min(5, remaining_time(), kwargs.get('timeout', 5))
    output = subprocess.check_output(args, **kwargs)
    remaining_time()
    return output


def freeze():
    original.verify()
    actions = plan()
    validate_plan(actions)
    failed = json.loads((RESULTS / 'native-build.json').read_text())
    if failed.get('passed') or failed['steps'][-1]['exit_code'] != 124:
        raise ValueError('Expected preserved original timed-out attempt')
    cache = [p for p in BUILD.rglob('*') if p.is_file()]
    preserved = [p for p in cache if p.name not in ['.ninja_deps', '.ninja_log']]
    dependencies = dependency_files()
    paths = list(dependencies)
    paths += [p for folder in SYSTEM_ROOTS for p in Path(folder).rglob('*') if p.is_file()]
    paths += list(Path('/usr/include').glob('*.h'))
    tools = [Path('/usr/libexec/gcc/x86_64-linux-gnu/14') / n for n in ['cc1plus', 'collect2', 'lto-wrapper']]
    tools += [Path('/usr/bin/as').resolve(), Path('/usr/bin/ld').resolve()]
    for binary in tools + [BUILD / n for n in TARGETS[:2]]:
        paths.append(binary)
        paths += list(loaded_files(binary))
    paths += [HERE / n for n in ['continuation.py', 'continuation-method.md', 'test_continuation.py', 'native-freeze.json']]
    paths += [RESULTS / n for n in ['native-build.json', 'native-attempt-outcome.json', 'native-partial-external-inventory.json']]
    state = {
        'status': 'source-only-exact-cache-continuation-before-compile',
        'original_freeze_sha256': sha(HERE / 'native-freeze.json'),
        'original_failure_receipt_sha256': sha(RESULTS / 'native-build.json'),
        'historical_child_wall_s': sum(x['wall_s'] for x in failed['steps']),
        'historical_compile_child_wall_s': failed['steps'][-1]['wall_s'],
        'new_build_inclusive_cap_s': 180,
        'inside_cap_final_verification_reserve_s': FINALIZATION_RESERVE_S,
        'unspent_authored_runtime_cap_s': 30,
        'remaining_actions': actions,
        'cache_before_sha256': hash_files(cache),
        'preserved_cache_sha256': hash_files(preserved),
        'additional_inputs_sha256': hash_files(paths),
        'observed_dependency_paths': sorted(str(p) for p in dependencies),
        'selected_system_header_roots': SYSTEM_ROOTS,
        'postcompile_new_unpinned_dependency_policy': 'fail; never promote',
        'jobs': original.JOBS,
        'native_qualified_positions': 0,
    }
    FREEZE.write_text(json.dumps(state, indent=2) + '\n')
    return True


def verify(before=False):
    frozen = json.loads(FREEZE.read_text())
    old_sha = original.sha
    old_subprocess = original.subprocess
    try:
        original.sha = sha
        original.subprocess = SimpleNamespace(check_output=bounded_git_output)
        original.verify()
    finally:
        original.sha = old_sha
        original.subprocess = old_subprocess
    check_hashes(frozen['additional_inputs_sha256'])
    check_hashes(frozen['cache_before_sha256'] if before else frozen['preserved_cache_sha256'])
    if before:
        actions = plan()
        validate_plan(actions)
        if actions != frozen['remaining_actions']:
            raise ValueError('Dry-run actions changed; no regeneration or rebuild allowed')
    return frozen


def check_compiled_closure(frozen):
    old = json.loads((HERE / 'native-freeze.json').read_text())['files_sha256']
    runtime = json.loads((original.PUBLIC / 'runtime-freeze.json').read_text())['files_sha256']
    known = {str(Path(p).resolve()): h for p, h in {**runtime, **old, **frozen['additional_inputs_sha256']}.items()}
    deps = dependency_files()
    for target in TARGETS:
        binary = BUILD / target
        if not binary.is_file():
            raise ValueError('All four binaries required before any authored job')
        deps |= loaded_files(binary)
    # Newly produced objects are outputs, not predeclared header/library inputs.
    generated_objects = {str((BUILD / x).resolve()) for x in EXPECTED_COMPILES}
    for path in deps:
        require_pinned_dependency(path, known, generated_objects)
    return {'actual_dependency_files_sha256': hash_files(deps), 'binaries_sha256': {t: sha(BUILD / t) for t in TARGETS}}


def require_pinned_dependency(path, known, generated_objects):
    if str(path.resolve()) in generated_objects:
        return
    if known.get(str(path.resolve())) != sha(path):
        raise ValueError('Actual compiled/loaded dependency not pre-pinned: ' + str(path))


def build(state, started):
    with (ROOT / 'native-continuation.claim').open('x') as claim:
        claim.write(state['action_id'] + '\n')
    frozen = verify(before=True)
    remaining = remaining_time() - FINALIZATION_RESERVE_S
    state['child'] = original.command([original.NINJA, '-C', BUILD, '-v', '-j1'], ROOT / 'native-continuation.log', remaining, 64)
    state['disk_after_child'] = original.disk_snapshot()
    original.save('continuation-build.json', state)
    original.enforce_disk(state['disk_after_child'])
    if state['child']['exit_code'] != 0:
        raise ValueError('Exact-cache continuation compilation failed')
    if plan():
        raise ValueError('Remaining actions after supposedly complete build')
    verify()
    state.update(check_compiled_closure(frozen))
    state['disk_before_success'] = original.enforce_disk()
    state['inclusive_wall_s'] = time.monotonic() - started
    if state['inclusive_wall_s'] > 180:
        raise ValueError('Continuation exceeds inclusive180s including verification and cleanup')
    state.update(status='passed', passed=True, independent_compiled_audit_required=True)


def dispatch(action):
    global DEADLINE
    if action in ['freeze', 'verify']:
        return 0 if (freeze() if action == 'freeze' else verify(before=True)) else 1
    started = time.monotonic()
    DEADLINE = started + 180
    state = {'action_id': uuid.uuid4().hex, 'status': 'pending', 'passed': False,
             'source_freeze_sha256': None, 'runtime_launched': False,
             'jobs': {t + '-' + m: {'status': 'not-executed'} for t, m in original.JOBS}}
    path = RESULTS / 'continuation-build.json'
    if path.exists():
        history = RESULTS / 'history'
        history.mkdir(exist_ok=True)
        (history / (state['action_id'] + '-continuation-build.json')).write_bytes(path.read_bytes())
    original.save(path.name, state)
    try:
        state['source_freeze_sha256'] = sha(FREEZE)
        build(state, started)
    except Exception as error:
        state.update(status='failed', passed=False, error=str(error),
                     inclusive_wall_s=time.monotonic() - started,
                     disk_failure_snapshot=original.disk_snapshot())
    original.save(path.name, state)
    DEADLINE = None
    return 0 if state['passed'] else 1


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=['freeze', 'verify', 'build'])
    raise SystemExit(dispatch(parser.parse_args().action))
