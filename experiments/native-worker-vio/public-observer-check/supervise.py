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
sys.path.insert(0, str(HERE.parent.parent / 'basalt-vio-reactor'))
sys.path.insert(0, str(HERE.parent.parent / 'go-webview-vio-bridge'))
ROOT = Path('/workspace/scratch/native-worker-vio-external/public-observer/runs')

def limits():
    resource.setrlimit(resource.RLIMIT_FSIZE, (33554432, 33554432))

def main():
    started = time.monotonic()
    sys.dont_write_bytecode = True
    action = sys.argv[1]
    if action not in ('controls', 'browser', 'telemetry-controls', 'batch-controls', 'monitor-controls'):
        raise ValueError('fixed-action-required')
    cap = 180 if action == 'browser' else 60 if action in ('telemetry-controls','batch-controls','monitor-controls') else 20
    if any(p.is_symlink() for p in [ROOT, *ROOT.parents]):
        raise ValueError('no-symlink-output-ancestors')
    run_uuid = os.environ.get('WALKTHU_BRIDGE_RUN_UUID', '')
    if str(uuid.UUID(run_uuid)) != run_uuid:
        raise ValueError('outer-lease-run-UUID-required')
    folder = ROOT / run_uuid
    folder.mkdir(parents=True)
    receipt = {'uuid': folder.name, 'action': action, 'status': 'pending', 'whole_cap_s': cap,
               'cleanup_reserved_s': 20 if action == 'browser' else 4, 'exit_code': None, 'native_qualified_positions': 0,
               'target_execution': 'not-started', 'public_input': action in ('browser', 'negative-browser'), 'expected_controls': 6 if action == 'controls' else 5 if action == 'telemetry-controls' else 7 if action == 'batch-controls' else 4 if action == 'monitor-controls' else None,
               'expected_cases': {'nominal':121,'prefix':60,'empty':1,'frozen':2} if action == 'browser' else None,
               'all_frame_denominators':184 if action=='browser' else 0}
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
                if size > 33554432:
                    raise ValueError('file-cap')
                total += size
        if total > 128 * 1024 * 1024:
            raise ValueError('aggregate-cap')
    save()
    child, owned, pins, accounting = None, set(), None, None
    def sha(file):
        value=hashlib.sha256()
        with file.open('rb') as handle:
            while True:
                if time.monotonic()-started>=cap: raise ValueError('whole-attempt-hash-deadline')
                block=handle.read(65536)
                if not block: break
                value.update(block)
        return value.hexdigest()
    try:
        if str(HERE) != '/workspace/scratch/indoor-go-webview-vio-bridge/experiments/native-worker-vio/public-observer-check':
            raise ValueError('reviewed-isolated-execution-tree-required')
        # Source guards are checked before even the controls import inspected glue.
        raw_pins = (HERE / 'source-pins.json').read_bytes()
        if len(sys.argv) != 3 or hashlib.sha256(raw_pins).hexdigest() != sys.argv[2]:
            raise ValueError('explicit-reviewed-freeze-hash-required')
        receipt['freeze_sha256'] = sys.argv[2]
        pins = json.loads(raw_pins)
        for p in pins['sources']:
            file = Path(p['path']) if p['path'].startswith('/') else HERE / p['path']
            if not file.is_file() or file.stat().st_size != p['bytes'] or sha(file) != p['sha256']:
                raise ValueError('source-pin-mismatch:' + str(file))
        from processes import cleanup
        from monitoring import Accounting, watch
        accounting = Accounting()
        from reaping import cleanup_adopted, enable_subreaper
        receipt['subreaper'] = enable_subreaper()
        if action == 'controls':
            command = ['node', '--test', str(HERE / 'journal.test.cjs'), str(HERE / 'compare.test.cjs')]
        elif action == 'monitor-controls':
            command = [sys.executable, str(HERE / 'monitoring_test.py'), '-v']
        elif action == 'batch-controls':
            command = ['node', '--test', str(HERE / 'trace-batches.test.cjs')]
        elif action == 'telemetry-controls':
            command = ['node', '--test', str(HERE / 'diagnostic-handoff.test.mjs'), str(HERE / 'entry-telemetry.test.mjs')]
        else:
            command = ['node', str(HERE / 'browser.cjs'), str(folder), sys.argv[2]]
        remaining = cap - (20 if action=='browser' else 4) - (time.monotonic() - started)
        if remaining <= 0:
            raise ValueError('no-child-budget')
        with (folder / 'stdout.txt').open('wb') as log:
            child = subprocess.Popen(command, cwd=HERE, stdout=log, stderr=subprocess.STDOUT,
                                     start_new_session=True, preexec_fn=limits)
            receipt.update(target_execution='started', pid=child.pid)
            save()
            try:
                receipt['exit_code'] = watch(child, remaining, owned, monitor=disk, accounting=accounting)
            except subprocess.TimeoutExpired:
                receipt.update(exit_code=124, timed_out=True)
            finally:
                receipt['cleanup'] = accounting.call('cleanup', lambda: cleanup(child, owned))
                receipt['actual_exit_code'] = child.returncode
                receipt['adopted_cleanup'] = accounting.call('adopted-cleanup', cleanup_adopted)
        disk()
        receipt['status'] = 'passed' if receipt['exit_code'] == 0 else 'failed'
    except BaseException as error:
        receipt.update(status='failed', reason=str(error)[:400])
        if child is not None:
            receipt['cleanup'] = accounting.call('cleanup', lambda: cleanup(child, owned))
            receipt['adopted_cleanup'] = accounting.call('adopted-cleanup', cleanup_adopted)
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
                if file.stat().st_size != p['bytes'] or sha(file) != p['sha256']:
                    raise ValueError('post-source-pin-mismatch')
            receipt['post_source_guards'] = 'passed'
        except Exception as error:
            receipt.update(status='failed', post_source_guards='failed', post_guard_error=str(error)[:300])
        try:
            receipt['retained_files'] = {p.name: {'bytes': p.stat().st_size, 'sha256': sha(p)}
                                         for p in folder.iterdir() if p.is_file() and p != target}
        except Exception as error:
            receipt.update(status='failed', retained_file_hashes='incomplete', retained_file_hash_error=str(error)[:300])
        receipt['monitor_accounting'] = accounting.snapshot() if accounting is not None else {'status': 'not-imported-before-source-guards'}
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
