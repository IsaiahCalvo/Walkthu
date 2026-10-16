"""Original MIT. Compile only the thin persistent ABI against the proved kernel."""
import argparse
import hashlib
import json
import math
import resource
from pathlib import Path
import subprocess
import time
from processes import cleanup, watch

HERE = Path(__file__).resolve().parent
ROOT = Path('/workspace/scratch/basalt-vio-reactor-external')
sha = lambda path: hashlib.sha256(Path(path).read_bytes()).hexdigest()


def checked_root(value):
    requested = Path(value).absolute()
    if requested != ROOT or any(path.is_symlink() for path in [requested, *requested.parents]):
        raise ValueError('dedicated-external-root-required/no-symlink-ancestors')
    requested.mkdir(parents=True, exist_ok=True)
    return requested


def snapshot():
    return {str(file.relative_to(HERE)): sha(file) for file in sorted(HERE.rglob('*'))
            if file.is_file() and 'results' not in file.parts and '__pycache__' not in file.parts}


def matching(freeze):
    try:
        return all(sha(name) == digest for name, digest in freeze.items())
    except OSError:
        return False


def anchor(root, previous):
    path = root / 'compile-budget.json'
    if path.exists():
        budget = json.loads(path.read_text())
    elif previous is not None:
        raise ValueError('missing-original-compile-budget')
    else:
        budget = {'first_start_epoch_s': time.time(), 'budget_s': 300}
        budget['deadline_epoch_s'] = budget['first_start_epoch_s'] + 300
        path.write_text(json.dumps(budget, indent=2) + '\n')
    start, end = budget.get('first_start_epoch_s'), budget.get('deadline_epoch_s')
    if any(type(value) not in [float, int] or not math.isfinite(value) for value in [start, end]) or budget.get('budget_s') != 300 or end - start != 300 or not start <= time.time() < end:
        raise ValueError('compile-budget-invalid-or-exhausted')
    return budget


def limits():
    resource.setrlimit(resource.RLIMIT_FSIZE, (16 * 1024 * 1024, 16 * 1024 * 1024))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))


def capped_inventory(root):
    total = 0
    for file in root.rglob('*'):
        if file.is_symlink():
            raise ValueError('artifact-symlink')
        if file.is_file():
            size = file.stat().st_size
            if size > (64 if file.suffix == '.wasm' else 16) * 1024 * 1024:
                raise ValueError('artifact-file-cap')
            total += size
            if total > 128 * 1024 * 1024:
                raise ValueError('artifact-tree-cap')
    return total


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--external', required=True)
    parser.add_argument('--kernel-build', required=True)
    parser.add_argument('--kernel-build-sha256', required=True)
    parser.add_argument('--kernel-execution', required=True)
    parser.add_argument('--kernel-execution-sha256', required=True)
    args = parser.parse_args()
    root = checked_root(args.external)
    receipt = root / 'build.json'
    previous = json.loads(receipt.read_text()) if receipt.exists() else None
    history = [*previous.get('previous_runs', []), {k: v for k, v in previous.items() if k != 'previous_runs'}] if previous else []
    out = {'completed': False, 'status': 'pending-preflight', 'steps': [], 'previous_runs': history,
           'source_freeze': snapshot(), 'native_qualified_positions': 0}
    def save():
        receipt.write_text(json.dumps(out, indent=2) + '\n')
    save()
    started = time.monotonic()
    budget = None
    try:
        budget = anchor(root, previous)
        out['budget'] = budget
        if len(history) >= 3:
            raise ValueError('compile-attempt-cap')
        inputs = {str(Path(args.kernel_build).resolve()): args.kernel_build_sha256,
                  str(Path(args.kernel_execution).resolve()): args.kernel_execution_sha256}
        if not matching(inputs):
            raise ValueError('explicit-kernel-receipt-identities')
        kernel = json.loads(Path(args.kernel_build).read_text())
        execution = json.loads(Path(args.kernel_execution).read_text())
        if kernel.get('completed') is not True or kernel.get('source_unchanged') is not True or execution.get('selected_targets') != ['wasm'] or execution.get('selected_phase_passed') is not True or execution.get('source_unchanged') is not True or execution.get('native_qualified_positions') != 0:
            raise ValueError('proved-native-and-WASM-kernel-required')
        if execution.get('build_sha256') != args.kernel_build_sha256:
            raise ValueError('execution-build-binding')
        driver = kernel['successful_jobs']['wasm-driver']['command']
        link = kernel['successful_jobs']['wasm-driver-link']['command']
        kernel_source = Path(driver[driver.index('-c') + 1]).parent
        inputs.update({str(kernel_source / name): digest for name, digest in kernel['source_freeze'].items()})
        inputs.update(kernel['reused_source_freeze'])
        inputs.update(kernel['external_input_freeze'])
        for info in kernel['compiled_objects'].values():
            inputs[info['path']] = info['sha256']
        kernel_root = Path(args.kernel_build).resolve().parent
        inputs[str(kernel_root / 'execution-native.json')] = kernel['stage1_native_execution_sha256']
        if execution.get('native_phase_sha256') != kernel['stage1_native_execution_sha256']:
            raise ValueError('actual-native-phase-binding')
        # Every numerical link input remains the exact completed kernel object.
        for value in link:
            candidate = Path(value)
            if candidate.suffix in ['.o', '.a']:
                if not candidate.is_file():
                    raise ValueError('missing-kernel-link-object')
                if str(candidate) not in inputs or sha(candidate) != inputs[str(candidate)]:
                    raise ValueError('link-object-not-in-proved-kernel-freeze')
        if not matching(inputs):
            raise ValueError('kernel-source-object-or-proof-changed')
        import importlib.util, sys
        baseline_source = HERE.parent / 'basalt-vio-wasm'
        original_build = Path('/workspace/scratch/basalt-vio-wasm-external/build-stage2.json')
        if sha(original_build) != '512b1dd54598607040a218ad06c4395a20b11972ba05469348fd233dcd679f48':
            raise ValueError('original-baseline-source-receipt-changed')
        for name, digest in json.loads(original_build.read_text())['source_freeze'].items():
            if sha(baseline_source / name) != digest:
                raise ValueError('current-SDK-verifier-source-closure-changed')
        sys.path.insert(0, str(baseline_source))
        spec = importlib.util.spec_from_file_location('verified_baseline_builder', baseline_source / 'build.py')
        verifier = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(verifier)
        compiler = Path(driver[0]).resolve()
        if verifier.verify_sdk(compiler.parent.parent) != kernel['tool']:
            raise ValueError('proved-SDK-closure-changed')
        out['external_input_freeze'] = inputs
        out['tool'] = kernel['tool']
        total = capped_inventory(root)
        if total + 80 * 1024 * 1024 > 128 * 1024 * 1024:
            raise ValueError('compile-artifact-reservation')
        common = driver[:driver.index('-c')]
        if sha(common[0]) != kernel['tool']['compiler_sha256']:
            raise ValueError('proved-WASM-compiler-changed')
        inputs[common[0]] = kernel['tool']['compiler_sha256']
        if common.count('-fignore-exceptions') != 1:
            raise ValueError('explicit-hard-exception-mode-required')
        unit = root / 'reactor.o'
        module = root / 'reactor.wasm'
        old_driver = kernel['compiled_objects']['wasm-driver.o']['path']
        if link.count(old_driver) != 1 or link.count('-o') != 1:
            raise ValueError('one-original-driver-link-slot')
        linked = [str(unit) if value == old_driver else value for value in link]
        linked[linked.index('-o') + 1] = str(module)
        linked += ['-mexec-model=reactor', *['-Wl,--export=' + name for name in ['walkthu_alloc', 'walkthu_free', 'walkthu_call', 'walkthu_result_ptr', 'walkthu_result_len']]]
        jobs = [('compile-thin-ABI', [*common, '-c', str(HERE / 'reactor.cpp'), '-o', str(unit)], 180, unit),
                ('link-persistent-reactor', linked, 90, module)]
        out['status'] = 'running'
        save()
        for stage, command, cap, artifact in jobs:
            remaining = budget['deadline_epoch_s'] - time.time() - 4
            if remaining <= 0:
                raise ValueError('compile-deadline')
            artifact.unlink(missing_ok=True)
            step = {'stage': stage, 'command': command, 'status': 'pending', 'exit_code': None, 'timed_out': False}
            out['steps'].append(step)
            save()
            begin = time.monotonic()
            owned = set()
            with (root / (str(len(history) + 1) + '-' + stage + '.log')).open('wb') as log:
                child = subprocess.Popen(command, stdout=log, stderr=subprocess.STDOUT, start_new_session=True, preexec_fn=limits)
                try:
                    step['exit_code'] = watch(child, min(cap, remaining), owned, lambda: capped_inventory(root))
                except subprocess.TimeoutExpired:
                    step['timed_out'] = True
                finally:
                    step['cleanup'] = cleanup(child, owned)
                    step['actual_exit_code'] = child.returncode
            step['wall_s'] = time.monotonic() - begin
            step['status'] = 'completed' if step['exit_code'] == 0 and not step['timed_out'] and step['cleanup']['active_owned_processes_after_cleanup'] == 0 else 'failed'
            save()
            if step['status'] != 'completed':
                raise ValueError('compile-step-failed:' + stage)
            if artifact.stat().st_size > 64 * 1024 * 1024:
                raise ValueError('artifact-file-cap')
            out.setdefault('artifacts', {})[artifact.name] = {'path': str(artifact), 'bytes': artifact.stat().st_size, 'sha256': sha(artifact)}
        out['completed'] = True
        out['status'] = 'completed'
    except BaseException as error:
        out['status'] = 'failed'
        out['error'] = str(error)
        raise
    finally:
        out['wall_s'] = time.monotonic() - started
        out['cumulative_wall_s'] = time.time() - budget['first_start_epoch_s'] if budget else None
        out['source_unchanged'] = snapshot() == out['source_freeze'] and matching(out.get('external_input_freeze', {}))
        out['within_budget'] = bool(budget and time.time() <= budget['deadline_epoch_s'])
        try:
            out['artifact_bytes'] = capped_inventory(root)
        except ValueError as error:
            out['artifact_cap_failure'] = str(error)
        if not out['source_unchanged'] or not out['within_budget'] or 'artifact_cap_failure' in out:
            out['completed'] = False
            out['status'] = 'failed'
        save()
    print(json.dumps(out))
    return 0 if out['completed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
