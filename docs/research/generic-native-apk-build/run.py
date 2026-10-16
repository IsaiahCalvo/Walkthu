"""Unreleased cached APK orchestration; delegates compilation/inspection unchanged.

No guest or SDK installation. A separate exact released plan is required. The
shared monitor/cleanup sources are read once, verified, then loaded from those
same bytes; they are not copied or strengthened retroactively.
"""
import argparse
import ctypes
import hashlib
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import threading
import time
import types
import uuid
import zipfile

START = time.monotonic()  # Includes plan admission and verified helper loading.
CAPS = {'admission': 120, 'prebuild': 180, 'build': 900, 'inspect': 120,
        'sdk_fingerprint': 180, 'immutable_copy': 30, 'cleanup': 30, 'publication': 30}
ROOT = Path('/workspace/scratch/indoor-native-apk')
BASE = Path('/workspace/scratch/android-local-apk-delivery')
PRESERVED_GENERATED = (
    'apps/mobile/modules/walkthu-arcore-pose/android/build',
    'apps/mobile/modules/walkthu-camera-handoff/android/build',
    'apps/mobile/modules/walkthu-indoor-capture/android/build',
    'apps/mobile/modules/walkthu-vio-assets/android/build',
)
SDK_OVERRIDES = ('EXPO_UPDATES_FINGERPRINT_OVERRIDE', 'EXPO_UPDATES_WORKFLOW_OVERRIDE')


def sha(path):
    h = hashlib.sha256()
    with Path(path).open('rb') as source:
        for body in iter(lambda: source.read(1024**2), b''): h.update(body)
    return h.hexdigest()


def loaded(entry, name):
    body = Path(entry['path']).read_bytes()
    if hashlib.sha256(body).hexdigest() != entry['sha256']: raise ValueError('Helper source changed')
    module = types.ModuleType(name)
    module.__file__ = entry['path']
    exec(compile(body, entry['path'], 'exec'), module.__dict__)
    return module


def source_status(root, git, paths):
    # Only untracked outputs in these four preserved build directories are exempt.
    # Tracked changes remain forbidden, including any tracked path inside them.
    tracked = subprocess.check_output([git, 'status', '--porcelain', '--untracked-files=no', '--', *paths], cwd=root, timeout=15)
    untracked = subprocess.check_output([git, 'ls-files', '--others', '--exclude-standard', '-z', '--', *paths,
                                        *(':(exclude)'+p for p in PRESERVED_GENERATED)], cwd=root, timeout=15)
    return tracked + untracked


def safe_environment(inherited, declared, node, node_options):
    if any(name in values for name in SDK_OVERRIDES for values in (inherited, declared)):
        raise ValueError('SDK fingerprint/workflow overrides are forbidden')
    return {**inherited, **declared, 'PATH':str(Path(node).parent)+os.pathsep+inherited['PATH'],
            'NODE_OPTIONS':node_options, 'PYTHONDONTWRITEBYTECODE':'1', 'EXPO_NO_DOTENV':'1'}


def phase_end(deadline):
    if time.monotonic() > deadline: raise TimeoutError('Phase includes its identity/publication work')


def terminal_observation(result, receipt, remaining, abort):
    receipt_sha = sha(receipt)
    elapsed = time.monotonic()-START  # After the final receipt write and hash.
    passed = (result['status']=='passed-build-and-inspection-not-guest' and
              elapsed < sum(CAPS.values()) and not remaining and not abort)
    return {'schema':'walkthu-generic-native-apk-terminal/v1',
            'status':'passed-build-and-inspection-not-guest' if passed else 'failed',
            'receipt_status_lower_bound':result['status'], 'receipt':str(receipt),
            'receipt_sha256':receipt_sha, 'post_publication_s':elapsed,
            'within_whole_cap':elapsed < sum(CAPS.values()), 'remaining_owned':remaining,
            'admission_requires':'terminal pass AND receipt pass AND process exit0; receipt alone is insufficient'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--plan', type=Path, required=True)
    parser.add_argument('--plan-sha256', required=True)
    args = parser.parse_args()
    body = args.plan.read_bytes()
    if len(body) > 2**20 or hashlib.sha256(body).hexdigest() != args.plan_sha256: raise ValueError('Exact bounded plan required')
    plan = json.loads(body)
    if plan.get('release') is not True or plan.get('schema') != 'walkthu-generic-native-apk-build/v1': raise ValueError('Template is not released')
    if plan.get('phase_caps_s') != CAPS or plan.get('outer_cap_s') != sum(CAPS.values()): raise ValueError('Fixed phase/whole bounds required')
    if plan.get('projected_extra_bytes') != 3758096384: raise ValueError('Prospective3.5GiB forecast required; not an OS quota')
    if plan.get('root') != str(ROOT) or plan.get('node_options') != '--max-old-space-size=2048': raise ValueError('Owned source/Node budget required')
    if plan.get('source_commit') is None or not plan.get('source_files_sha256') or not plan.get('asset_files_sha256'): raise ValueError('Final source/assets not bound')
    if any(p.startswith('apps/mobile/android/') for p in plan['source_files_sha256']): raise ValueError('Generated Android has a separate phase inventory')
    tools = plan['tools']
    if Path(tools['wrapper']['path']).resolve() != Path(__file__).resolve() or Path(tools['python']['path']).resolve() != Path(sys.executable).resolve(): raise ValueError('Wrapper/interpreter binding')
    env = safe_environment(os.environ, plan['environment'], tools['node']['path'], plan['node_options'])
    # Reuse the actual v12 monitor and owned/subreaper cleanup, with verified inputs.
    monitor = loaded(tools['monitor'], 'apk_verified_resource_monitor')
    cleanup = loaded(tools['cleanup'], 'apk_verified_owned_cleanup')
    out = BASE/'generic-runs'/str(uuid.uuid4()); out.mkdir(parents=True, mode=0o700)
    start = START; result = {'schema': 'walkthu-generic-native-apk-result/v1', 'status': 'pending', 'plan_sha256': args.plan_sha256, 'phases': {}, 'guest_execution': False, 'native_qualified': False, 'out': str(out)}
    watch = monitor.ResourceWatch(out/'resource-samples.jsonl')
    stop = threading.Event(); abort = threading.Event(); stage = ['admission']; child = None
    def publish():
        result['elapsed_s_lower_bound'] = time.monotonic()-start
        tmp = out/'receipt.pending.json'
        with tmp.open('w') as stream:
            stream.write(json.dumps(result, indent=2)+'\n'); stream.flush(); os.fsync(stream.fileno())
        os.replace(tmp, out/'receipt.json')
    def sample():
        while not stop.wait(.5):
            try: watch.sample(stage[0])
            except Exception: abort.set()
    def guard():
        if abort.is_set() or time.monotonic()-start >= sum(CAPS.values())-30: raise RuntimeError('Resource/signal/whole-bound stop')
    def identities():
        guard()
        dirty = source_status(ROOT, tools['git']['path'], plan['source_guard_paths'])
        if dirty.strip(): raise ValueError('Guarded app/packaging source is not clean')
        for entry in tools.values():
            if sha(entry['path']) != entry['sha256']: raise ValueError('Tool drift: '+entry['path'])
        for name, expected in plan['source_files_sha256'].items():
            if sha(ROOT/name) != expected: raise ValueError('Source drift: '+name)
        for name, expected in plan['asset_files_sha256'].items():
            if sha(name) != expected: raise ValueError('Asset drift: '+name)
        for name, target in plan['preserved_aliases'].items():
            if not Path(name).is_symlink() or os.readlink(name) != target: raise ValueError('Preserved alias drift')
    def command(label, argv, deadline, cwd=ROOT):
        nonlocal child
        guard(); row = {'argv':argv, 'state':'started'}; result['phases'].setdefault(stage[0], []).append(row); publish()
        began = time.monotonic(); log = out/(label+'.log')
        with log.open('xb') as output:
            child = subprocess.Popen(argv, cwd=cwd, env=env, stdout=output, stderr=subprocess.STDOUT, start_new_session=True)
            row['pgid'] = child.pid; terminated = None
            try:
                while child.poll() is None:
                    now = time.monotonic()
                    if abort.is_set() or now >= deadline-20:
                        if terminated is None:
                            terminated = now
                            row['termination_reason'] = 'resource-or-signal' if abort.is_set() else 'phase-deadline-reserve'
                            try: os.killpg(child.pid, signal.SIGTERM)
                            except ProcessLookupError: pass
                        if now-terminated >= 5:
                            try: os.killpg(child.pid, signal.SIGKILL)
                            except ProcessLookupError: pass
                    if now >= deadline-10: break
                    time.sleep(.05)
            finally:
                row['cleanup'] = cleanup.cleanup(child, max(.1, min(10, deadline-time.monotonic())))
                row['exit'] = child.poll(); child = None
                row.update(wall_s=time.monotonic()-began, log_sha256=sha(log), state='finished'); publish()
        if terminated is not None or row['exit'] != 0 or row['cleanup']['remaining'] or time.monotonic() > deadline: raise RuntimeError('Phase exit/cleanup/bound failure: '+label)
        guard(); return log
    def git(*args): return subprocess.check_output([tools['git']['path'], *args], cwd=ROOT, text=True, timeout=15).strip()
    publish(); thread = None
    try:
        first = watch.sample('admission')
        if first['conservative']+plan['projected_extra_bytes'] > monitor.LIMIT or any(first['oom'].values()): raise RuntimeError('Fresh resource forecast/OOM admission failed')
        os.sched_setaffinity(0, {0})
        if ctypes.CDLL(None, use_errno=True).prctl(36,1,0,0,0) != 0: raise RuntimeError('Subreaper unavailable')
        signal.signal(signal.SIGTERM, lambda *_: abort.set()); signal.signal(signal.SIGINT, lambda *_: abort.set())
        thread = threading.Thread(target=sample, daemon=True); thread.start()
        identities()
        if git('rev-parse','HEAD') != plan['source_commit'] or git('diff','--name-only','HEAD'): raise ValueError('Final clean source commit required')
        if time.monotonic()-start >= CAPS['admission']: raise TimeoutError('Admission bound')
        node = tools['node']['path']; python = tools['python']['path']
        stage[0] = 'prebuild'; deadline = time.monotonic()+CAPS['prebuild']
        command('prebuild', [node,str(ROOT/'node_modules/expo/bin/cli'),'prebuild','--platform','android','--no-install'],deadline,ROOT/'apps/mobile')
        config = json.loads(command('public-config',[node,str(ROOT/'node_modules/expo/bin/cli'),'config','--type','public','--json'],deadline,ROOT/'apps/mobile').read_text())
        if config['android']['package'] != 'com.kalvoe.walkthu.indoor' or config['extra']['walkthuIndoorSelfTest'] is not True or config['extra']['walkthuIndoorAndroidBuild'] is not True or config['runtimeVersion'] != {'policy':'fingerprint'}: raise ValueError('Actual selftest/package/runtime config')
        links = command('autolinking',[node,str(ROOT/'node_modules/expo-modules-autolinking/bin/expo-modules-autolinking.js'),'resolve','--platform','android','--json'],deadline,ROOT/'apps/mobile').read_text()
        if not all(name in json.dumps(json.loads(links)) for name in plan['required_native_modules']): raise ValueError('Missing actual autolink registration')
        identities()  # App/config/packaging sources and all assets stay exact; generated Android alone may change.
        phase_end(deadline)
        stage[0] = 'build'; before = set((BASE/'builds').iterdir())
        deadline = time.monotonic()+CAPS['build']
        command('build',[python,tools['build']['path'],'assembleRelease','--abi','x86_64','--self-test','--jvm-heap-mib','1536','--jvm-metaspace-mib','768','--cap-seconds','900'],deadline)
        fresh = set((BASE/'builds').iterdir())-before
        if len(fresh) != 1: raise ValueError('Exactly one actual fresh build receipt required')
        build_path = fresh.pop()/'receipt.json'; built = json.loads(build_path.read_text()); result['build_receipt'] = {'path':str(build_path),'sha256':sha(build_path)}
        if built['status'] != 'passed' or not built['source_unchanged'] or built['abi'] != 'x86_64' or not built['self_test_requested'] or built['updates_fingerprint']['actual_refresh_markers'] != 1 or not built['updates_fingerprint']['packaged_matches_generated']: raise ValueError('Actual build/source/ABI/SDK freshness failure')
        identities(); apk = Path(built['apk']['path']); expected = built['apk']['sha256']
        if sha(apk) != expected: raise ValueError('Actual APK changed')
        phase_end(deadline)
        stage[0] = 'inspect'; inspected = out/'inspection.json'
        deadline = time.monotonic()+CAPS['inspect']
        command('inspect',[python,tools['inspect']['path'],str(apk),str(inspected),'--abi','x86_64','--require-self-test','--require-original-flow','--require-generic-flow'],deadline)
        if json.loads(inspected.read_text())['passed'] is not True: raise ValueError('Strict actual APK inspection failed')
        phase_end(deadline)
        stage[0] = 'sdk_fingerprint'; fingerprint_dir = out/'sdk-fingerprint'; fingerprint_dir.mkdir()
        deadline = time.monotonic()+CAPS['sdk_fingerprint']
        command('sdk-fingerprint',[node,tools['sdk_fingerprint']['path'],'android',str(ROOT/'apps/mobile'),str(fingerprint_dir),'only-fingerprint',str(ROOT/'apps/mobile/index.js')],deadline,ROOT/'apps/mobile')
        fresh_fingerprint = (fingerprint_dir/'fingerprint').read_bytes()
        with zipfile.ZipFile(apk) as archive: packaged = archive.read('assets/fingerprint')
        if fresh_fingerprint != packaged or fresh_fingerprint.decode('ascii') != built['updates_fingerprint']['generated_value']: raise ValueError('Fresh SDK/generated/packaged fingerprint mismatch')
        phase_end(deadline)
        stage[0] = 'immutable_copy'; began = time.monotonic(); target = out/'walkthu-generic-selftest-x86_64.apk'
        with apk.open('rb') as source, target.open('xb') as output:
            for chunk in iter(lambda:source.read(1024**2),b''): guard(); output.write(chunk)
            output.flush(); os.fsync(output.fileno())
        target.chmod(0o444)
        if sha(target) != expected or time.monotonic()-began > CAPS['immutable_copy']: raise ValueError('Immutable APK copy identity/bound')
        identities(); phase_end(began+CAPS['immutable_copy'])
        result.update(status='passed-build-and-inspection-not-guest', immutable_apk={'path':str(target),'sha256':expected,'bytes':target.stat().st_size},fresh_sdk_fingerprint=fresh_fingerprint.decode('ascii'))
    except BaseException as error:
        result.update(status='failed', error=repr(error))
    finally:
        stage[0] = 'cleanup'
        try:
            result['cleanup'] = cleanup.cleanup(child, CAPS['cleanup'])
            if result['cleanup']['remaining'] or result['cleanup']['elapsed_s'] > CAPS['cleanup']: result['status']='failed'
        except BaseException as error: result.update(status='failed', cleanup_error=repr(error))
        stage[0] = 'publication'; publication_start = time.monotonic()
        publish(); stop.set()
        if thread: thread.join(timeout=2)
        try:
            if thread and thread.is_alive(): raise RuntimeError('Monitor thread did not stop; do not close its stream concurrently')
            watch.sample('after-first-final-receipt')
            result['resources'] = watch.close()
        except BaseException as error: result.update(status='failed',resource_close_error=repr(error)); result['resources']={'failure':'resource-close-unknown'}
        if result['resources']['failure'] or abort.is_set() or time.monotonic()-start >= sum(CAPS.values()): result['status']='failed'
        publish()
    terminal = terminal_observation(result, out/'receipt.json', cleanup.owned(), abort.is_set())
    terminal['publication_within_phase_cap'] = time.monotonic()-publication_start <= CAPS['publication']
    if not terminal['publication_within_phase_cap']: terminal['status']='failed'
    print(json.dumps(terminal),flush=True)
    return 0 if (terminal['status']=='passed-build-and-inspection-not-guest' and
                 time.monotonic()-START < sum(CAPS.values()) and
                 time.monotonic()-publication_start <= CAPS['publication']) else 1


if __name__ == '__main__': raise SystemExit(main())
