"""Original MIT outer measurement; future explicit lease only, no retry or timeout increase."""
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
    if action not in ('controls', 'browser', 'telemetry-controls', 'batch-controls', 'monitor-controls'):
        raise ValueError('fixed-action')
    cap = 180 if action == 'browser' else 60 if action in ('telemetry-controls','batch-controls','monitor-controls') else 20
    run_id = str(uuid.uuid4())
    folder, inner = ROOT / 'leases' / run_id, ROOT / 'runs' / run_id
    if any(p.is_symlink() for p in [folder, *folder.parents]):
        raise ValueError('no-symlink-output-ancestors')
    folder.mkdir(parents=True)
    target = folder / 'outer.json'
    result = {'uuid': run_id, 'action': action, 'status': 'pending', 'whole_cap_s': cap,
              'source_freeze_sha256': frozen, 'inner_run': str(inner), 'native_qualified_positions': 0}
    def save():
        target.write_text(json.dumps(result, indent=2) + '\n')
    def disk():
        total = 0
        for root in (folder, inner):
            for p in root.rglob('*'):
                if p.is_symlink():
                    raise ValueError('output-symlink')
                if p.is_file():
                    size = p.stat().st_size
                    if size > 33554432:
                        raise ValueError('file-cap')
                    total += size
        if total > 128 * 1024 * 1024:
            raise ValueError('phase-disk-cap')
    save()
    child, owned, accounting = None, set(), None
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
        raw = (HERE / 'source-pins.json').read_bytes()
        if hashlib.sha256(raw).hexdigest() != frozen:
            raise ValueError('reviewed-freeze-required')
        pins = json.loads(raw)
        if str(HERE) != pins['execution_tree']:
            raise ValueError('exact-execution-tree-required')
        for p in pins['sources']:
            file = Path(p['path']) if p['path'].startswith('/') else HERE / p['path']
            if file.stat().st_size != p['bytes'] or sha(file) != p['sha256']:
                raise ValueError('source-mismatch')
        sys.path.insert(0, str(HERE.parent.parent / 'basalt-vio-reactor'))
        sys.path.insert(0, str(HERE.parent.parent / 'go-webview-vio-bridge'))
        from processes import cleanup
        from monitoring import Accounting, watch
        accounting = Accounting()
        from reaping import cleanup_adopted, enable_subreaper
        result['subreaper'] = enable_subreaper()
        remaining = cap - 4 - (time.monotonic() - started)
        if remaining <= 0:
            raise ValueError('no-launch-budget')
        env = dict(os.environ)
        env['WALKTHU_BRIDGE_RUN_UUID'] = run_id
        env['PYTHONDONTWRITEBYTECODE'] = '1'
        with (folder / 'supervisor-stdout.txt').open('wb') as log:
            child = subprocess.Popen([sys.executable, str(HERE / 'supervise.py'), action, frozen],
                                     cwd=HERE, env=env, stdout=log, stderr=subprocess.STDOUT,
                                     start_new_session=True, preexec_fn=limits)
            result['supervisor_pid'] = child.pid
            try:
                result['exit_code'] = watch(child, remaining, owned, monitor=disk, accounting=accounting)
            except subprocess.TimeoutExpired:
                result.update(exit_code=124, timed_out=True)
            finally:
                result['cleanup'] = accounting.call('cleanup', lambda: cleanup(child, owned))
                result['adopted_cleanup'] = accounting.call('adopted-cleanup', cleanup_adopted)
                result['supervisor_actual_exit_code'] = child.returncode
        result['complete_inner_process_wall_s'] = time.monotonic() - started
        disk()
        result['status'] = 'passed' if result['exit_code'] == 0 else 'failed'
    except BaseException as error:
        result.update(status='failed', reason=str(error)[:400])
        if child is not None:
            result['cleanup'] = accounting.call('cleanup', lambda: cleanup(child, owned))
            result['adopted_cleanup'] = accounting.call('adopted-cleanup', cleanup_adopted)
    finally:
        if child is not None:
            try:
                os.killpg(child.pid, 0)
                result['owned_supervisor_group_absent'] = False
            except ProcessLookupError:
                result['owned_supervisor_group_absent'] = True
            if result.get('owned_supervisor_group_absent') is not True or result.get('cleanup', {}).get('active_owned_processes_after_cleanup', 1) or result.get('adopted_cleanup', {}).get('remaining_owned_children', [None]):
                result['status'] = 'failed'
        try:
            disk()
            if hashlib.sha256((HERE / 'source-pins.json').read_bytes()).hexdigest() != frozen:
                raise ValueError('final-freeze-mismatch')
            for p in pins['sources']:
                file = Path(p['path']) if p['path'].startswith('/') else HERE / p['path']
                if file.stat().st_size != p['bytes'] or sha(file) != p['sha256']:
                    raise ValueError('final-source-mismatch')
            result['final_guards'] = 'passed'
        except Exception as error:
            result.update(status='failed', final_guard_error=str(error)[:300])
        log = folder / 'supervisor-stdout.txt'
        if log.exists():
            try: result['supervisor_stdout'] = {'bytes': log.stat().st_size, 'sha256': sha(log)}
            except Exception as error: result.update(status='failed', supervisor_stdout_hash='incomplete', log_hash_error=str(error)[:300])
        result['monitor_accounting'] = accounting.snapshot() if accounting is not None else {'status': 'not-imported-before-source-guards'}
        result['wall_s'] = time.monotonic() - started
        result['measurement_scope'] = 'includes complete inner supervisor process return/stdout, cleanup, finalguards/hashes; excludes this final publication/return tail'
        if result['wall_s'] > cap:
            result.update(status='failed', inclusive_deadline_exceeded=True)
        save()
        after_write = time.monotonic() - started
        if after_write > cap:
            result.update(status='failed', inclusive_deadline_exceeded=True, post_publication_s=after_write)
            save()
    print(json.dumps(result))
    return 0 if result['status'] == 'passed' else 1

if __name__ == '__main__':
    raise SystemExit(main())
