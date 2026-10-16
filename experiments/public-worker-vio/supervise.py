"""Original MIT. Future lease only; fresh receipt, process ownership and inclusive cap."""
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
sys.path.insert(0, str(HERE.parent / 'basalt-vio-reactor'))
sys.path.insert(0, str(HERE.parent / 'go-webview-vio-bridge'))
ROOT = Path('/workspace/scratch/public-worker-vio-external/runs')

def limits():
    resource.setrlimit(resource.RLIMIT_FSIZE, (16777216, 16777216))

def main():
    started = time.monotonic()
    sys.dont_write_bytecode = True
    action = sys.argv[1]
    if action not in ('controls', 'browser', 'negative-controls', 'negative-browser', 'startup-controls'):
        raise ValueError('fixed-action-required')
    cap = 120 if action == 'browser' else 60 if action == 'negative-browser' else 20
    if any(p.is_symlink() for p in [ROOT, *ROOT.parents]):
        raise ValueError('no-symlink-output-ancestors')
    run_uuid = os.environ.get('WALKTHU_BRIDGE_RUN_UUID', '')
    if str(uuid.UUID(run_uuid)) != run_uuid:
        raise ValueError('outer-lease-run-UUID-required')
    folder = ROOT / run_uuid
    folder.mkdir(parents=True)
    receipt = {'uuid': folder.name, 'action': action, 'status': 'pending', 'whole_cap_s': cap,
               'cleanup_reserved_s': 4, 'exit_code': None, 'native_qualified_positions': 0,
               'target_execution': 'not-started', 'public_input': action in ('browser', 'negative-browser'), 'expected_controls': {'source_normalization': 1, 'startup_node': 9} if action == 'startup-controls' else {'retirement': 4} if action == 'negative-controls' else {'prepare': 5, 'v2': 5, 'v1_contract': 16, 'v1_bridge': 12, 'prefix_compare': 3} if action == 'controls' else None,
               'expected_cases': {'empty': 1, 'frozen': 2} if action == 'negative-browser' else {'nominal': 40, 'prefix': 20, 'empty': 1, 'frozen': 2} if action == 'browser' else None}
    target = folder / 'supervisor.json'
    def save():
        target.write_text(json.dumps(receipt, indent=2) + '\n')
    def disk():
        total = 0
        for p in folder.rglob('*'):
            if p.is_symlink():
                raise ValueError('output-symlink')
            if p.is_file():
                size = p.stat().st_size
                if size > 16777216:
                    raise ValueError('file-cap')
                total += size
        if total > 128 * 1024 * 1024:
            raise ValueError('aggregate-cap')
    save()
    child, owned, pins = None, set(), None
    try:
        if str(HERE) != '/workspace/scratch/indoor-go-webview-vio-bridge/experiments/public-worker-vio':
            raise ValueError('reviewed-isolated-execution-tree-required')
        # Source guards are checked before even the controls import inspected glue.
        raw_pins = (HERE / 'source-pins.json').read_bytes()
        if len(sys.argv) != 3 or hashlib.sha256(raw_pins).hexdigest() != sys.argv[2]:
            raise ValueError('explicit-reviewed-freeze-hash-required')
        receipt['freeze_sha256'] = sys.argv[2]
        pins = json.loads(raw_pins)
        for p in pins['sources']:
            file = Path(p['path']) if p['path'].startswith('/') else HERE / p['path']
            if not file.is_file() or file.stat().st_size != p['bytes'] or hashlib.sha256(file.read_bytes()).hexdigest() != p['sha256']:
                raise ValueError('source-pin-mismatch:' + str(file))
        from processes import cleanup, watch
        from reaping import cleanup_adopted, enable_subreaper
        receipt['subreaper'] = enable_subreaper()
        if action == 'controls':
            command = ['/workspace/scratch/rgbd-odometry-venv/bin/python', str(HERE / 'controls.py')]
        elif action == 'startup-controls':
            command = [sys.executable, str(HERE / 'startup_controls.py')]
        elif action == 'negative-controls':
            command = ['node', '--test', str(HERE / 'retirement.test.mjs')]
        elif action == 'negative-browser':
            command = ['node', str(HERE / 'browser.cjs'), str(folder), sys.argv[2], 'negative-only']
        else:
            command = ['node', str(HERE / 'browser.cjs'), str(folder), sys.argv[2]]
        remaining = cap - 4 - (time.monotonic() - started)
        if remaining <= 0:
            raise ValueError('no-child-budget')
        with (folder / 'stdout.log').open('wb') as log:
            child = subprocess.Popen(command, cwd=HERE, stdout=log, stderr=subprocess.STDOUT,
                                     start_new_session=True, preexec_fn=limits)
            receipt.update(target_execution='started', pid=child.pid)
            save()
            try:
                receipt['exit_code'] = watch(child, remaining, owned, monitor=disk)
            except subprocess.TimeoutExpired:
                receipt.update(exit_code=124, timed_out=True)
            finally:
                receipt['cleanup'] = cleanup(child, owned)
                receipt['actual_exit_code'] = child.returncode
                receipt['adopted_cleanup'] = cleanup_adopted()
        disk()
        receipt['status'] = 'passed' if receipt['exit_code'] == 0 else 'failed'
    except BaseException as error:
        receipt.update(status='failed', reason=str(error)[:400])
        if child is not None:
            receipt['cleanup'] = cleanup(child, owned)
            receipt['adopted_cleanup'] = cleanup_adopted()
    finally:
        if child is not None and (receipt.get('cleanup', {}).get('active_owned_processes_after_cleanup', 1) or
                                  receipt.get('adopted_cleanup', {}).get('remaining_owned_children', [None])):
            receipt['status'] = 'failed'
        if child is not None:
            try:
                os.killpg(child.pid, 0)
                receipt['process_group_absent'] = False
            except ProcessLookupError:
                receipt['process_group_absent'] = True
            if receipt.get('process_group_absent') is not True:
                receipt.update(status='failed', cleanup_qualification='group-present-or-unknown')
        browser_receipt = folder / 'browser.json'
        if browser_receipt.exists() and receipt['status'] != 'passed':
            try:
                state = json.loads(browser_receipt.read_text())
                state['status'] = 'failed'
                for case in state['cases'].values():
                    if case['status'] == 'started':
                        case['status'] = 'timed-out' if receipt.get('timed_out') else 'interrupted-failed'
                browser_receipt.write_text(json.dumps(state, indent=2) + '\n')
            except Exception as error:
                receipt['browser_receipt_error'] = str(error)[:300]
        try:
            disk()
            if hashlib.sha256((HERE / 'source-pins.json').read_bytes()).hexdigest() != receipt['freeze_sha256']:
                raise ValueError('post-freeze-mismatch')
            for p in pins['sources']:
                file = Path(p['path']) if p['path'].startswith('/') else HERE / p['path']
                if file.stat().st_size != p['bytes'] or hashlib.sha256(file.read_bytes()).hexdigest() != p['sha256']:
                    raise ValueError('post-source-pin-mismatch')
            receipt['post_source_guards'] = 'passed'
        except Exception as error:
            receipt.update(status='failed', post_source_guards='failed', post_guard_error=str(error)[:300])
        receipt['retained_files'] = {p.name: {'bytes': p.stat().st_size, 'sha256': hashlib.sha256(p.read_bytes()).hexdigest()}
                                     for p in folder.iterdir() if p.is_file() and p != target}
        receipt['wall_s'] = time.monotonic() - started
        receipt['wall_measurement'] = 'lower-bound-through-all-final-guards-and-artifact-hashes; post-write observation separately gates success'
        if receipt['wall_s'] > cap:
            receipt.update(status='failed', inclusive_deadline_exceeded=True)
        save()
        after_write = time.monotonic() - started
        # Observe complete primary receipt publication; if it crossed the cap, correct success to failure.
        if after_write > cap:
            receipt.update(status='failed', inclusive_deadline_exceeded=True, observed_publication_s=after_write)
            save()
        receipt['observed_publication_s'] = after_write
        receipt['terminal_observation_scope'] = 'through complete receipt publication; final stdout serialization/process return excluded from this lower bound'
    print(json.dumps(receipt))
    return 0 if receipt['status'] == 'passed' else 1

if __name__ == '__main__':
    raise SystemExit(main())
