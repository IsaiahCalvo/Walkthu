"""MIT. Complete-process observation without a third periodic /proc scanner."""
import hashlib
import json
import os
from pathlib import Path
import resource
import subprocess
import sys
import time
import uuid

HERE = Path(__file__).resolve().parent
ROOT = Path('/workspace/scratch/native-worker-vio-external/public-observer')


def limits():
    resource.setrlimit(resource.RLIMIT_FSIZE, (33554432, 33554432))


def main():
    started = time.monotonic()
    sys.dont_write_bytecode = True
    action, frozen = sys.argv[1:]
    if action not in ('browser', 'monitor-controls'):
        raise ValueError('fixed-action')
    cap = 180 if action == 'browser' else 60
    folder = ROOT / 'observations' / str(uuid.uuid4())
    if any(p.is_symlink() for p in [folder, *folder.parents]):
        raise ValueError('no-symlink-observation-ancestors')
    folder.mkdir(parents=True)
    result = {'status': 'pending', 'action': action, 'whole_cap_s': cap,
              'safety_observer_cap_s': cap + 8, 'freeze': frozen,
              'public_input': action == 'browser', 'native_qualified_positions': 0,
              'periodic_proc_sampling': False,
              'observer_scope': 'waits on complete lease process; no third periodic scanner; original final starttick cleanup and fresh subreaper remain mandatory'}
    target = folder / 'observation.json'
    def save(): target.write_text(json.dumps(result, indent=2) + '\n')
    save()
    print(json.dumps({'observation_folder': str(folder)}), flush=True)
    child, owned, accounting = None, set(), None
    try:
        pins_bytes = (HERE / 'source-pins.json').read_bytes()
        if hashlib.sha256(pins_bytes).hexdigest() != frozen:
            raise ValueError('exact-freeze-required')
        pins = json.loads(pins_bytes)
        if pins['execution_tree'] != str(HERE):
            raise ValueError('exact-execution-tree-required')
        helpers = [HERE / 'observe.py', HERE / 'monitoring.py', HERE.parent.parent / 'basalt-vio-reactor/processes.py', HERE.parent.parent / 'go-webview-vio-bridge/reaping.py']
        selected = {p['path']: p for p in pins['sources']}
        # Only helper imports happen here. The lease verifies the complete
        # existing source/tool closure before spawning the inner supervisor.
        for path in helpers:
            pin = selected[str(path)]
            raw = path.read_bytes()
            if len(raw) != pin['bytes'] or hashlib.sha256(raw).hexdigest() != pin['sha256']:
                raise ValueError('observer-helper-mismatch')
        sys.path.insert(0, str(HERE.parent.parent / 'basalt-vio-reactor'))
        sys.path.insert(0, str(HERE.parent.parent / 'go-webview-vio-bridge'))
        from processes import cleanup
        from monitoring import Accounting
        from reaping import cleanup_adopted, enable_subreaper
        accounting = Accounting()
        result['subreaper'] = enable_subreaper()
        remaining = cap + 4 - (time.monotonic() - started)
        if remaining <= 0:
            raise ValueError('no-observer-child-budget')
        with (folder / 'outer-stdout.txt').open('wb') as log:
            child = subprocess.Popen([sys.executable, str(HERE / 'lease.py'), action, frozen],
                                     cwd=HERE, stdout=log, stderr=subprocess.STDOUT,
                                     start_new_session=True, preexec_fn=limits,
                                     env={**os.environ, 'PYTHONDONTWRITEBYTECODE': '1'})
            result['pid'] = child.pid
            try:
                result['exit_code'] = accounting.call('complete-lease-wait', lambda: child.wait(timeout=remaining))
            except subprocess.TimeoutExpired:
                result.update(exit_code=124, timed_out=True)
            finally:
                result['cleanup'] = accounting.call('cleanup', lambda: cleanup(child, owned))
                result['adopted_cleanup'] = accounting.call('adopted-cleanup', cleanup_adopted)
        result['status'] = 'passed' if result['exit_code'] == 0 else 'failed'
    except BaseException as error:
        result.update(status='failed', error=str(error)[:300])
        if child is not None:
            result['cleanup'] = accounting.call('cleanup', lambda: cleanup(child, owned))
            result['adopted_cleanup'] = accounting.call('adopted-cleanup', cleanup_adopted)
    finally:
        if child is not None:
            try:
                os.killpg(child.pid, 0)
                result['group_absent'] = False
            except ProcessLookupError:
                result['group_absent'] = True
            if not result.get('group_absent') or result.get('cleanup', {}).get('active_owned_processes_after_cleanup', 1) or result.get('adopted_cleanup', {}).get('remaining_owned_children', [None]):
                result['status'] = 'failed'
        log = folder / 'outer-stdout.txt'
        if log.exists():
            result['stdout'] = {'bytes': log.stat().st_size, 'sha256': hashlib.sha256(log.read_bytes()).hexdigest()}
            if log.stat().st_size > 33554432:
                result.update(status='failed', observer_file_cap_exceeded=True)
        result['monitor_accounting'] = accounting.snapshot() if accounting is not None else {'status': 'not-imported-before-helper-guards'}
        result['complete_process_wall_s'] = time.monotonic() - started
        if result['complete_process_wall_s'] > cap + 8:
            result.update(status='failed', safety_observer_cap_exceeded=True)
        save()
    print(json.dumps(result), flush=True)
    return 0 if result['status'] == 'passed' else 1


if __name__ == '__main__':
    raise SystemExit(main())
