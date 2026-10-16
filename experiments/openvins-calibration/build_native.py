"""Explicit-slot bounded native build. No benchmark paths are accepted/opened.

The separate reviewer/parent must release the compiler slot before --execute.
This helper only builds the genuine source and runs six no-sensor parser smokes.
All attempts, including failed preflight, get fresh immutable external receipts.
"""
import argparse
import hashlib
import json
import math
import os
import re
from pathlib import Path
import selectors
import shutil
import signal
import subprocess
import time
import uuid

HERE = Path(__file__).resolve().parent
MAX_SECONDS = 900
MAX_BUILD_BYTES = 2 * 1024**3
MAX_LOG_BYTES = 128 * 1024**2
POSTCHECK_RESERVE_SECONDS = 60
CMAKE = Path('/workspace/scratch/basalt-runtime-external/tools-venv/bin/cmake')
NINJA = Path('/workspace/scratch/basalt-runtime-external/tools-venv/bin/ninja')


def sha(path):
    h = hashlib.sha256()
    with Path(path).open('rb') as f:
        while block := f.read(65536):
            h.update(block)
    return h.hexdigest()


def tree_bytes(root):
    return sum(p.stat().st_size for p in root.rglob('*') if p.is_file() and not p.is_symlink())


def terminate_group(process):
    # A tool can exit while a descendant still holds stdout. Terminate the
    # original fresh process group even when its leader has already exited.
    outcome = {'sigterm_sent': False, 'sigkill_sent': False}
    try:
        os.killpg(process.pid, signal.SIGTERM)
        outcome['sigterm_sent'] = True
    except ProcessLookupError:
        pass
    if process.poll() is None:
        try:
            process.wait(timeout=1)
        except subprocess.TimeoutExpired:
            try:
                os.killpg(process.pid, signal.SIGKILL)
                outcome['sigkill_sent'] = True
            except ProcessLookupError:
                pass
            process.wait(timeout=2)
    try:
        os.killpg(process.pid, signal.SIGKILL)
        outcome['sigkill_sent'] = True
    except ProcessLookupError:
        pass
    outcome['leader_exit_code'] = process.poll()
    try:
        os.killpg(process.pid, 0)
        outcome['original_process_group_still_present'] = True
    except ProcessLookupError:
        outcome['original_process_group_still_present'] = False
    return outcome


class ProcessFailure(ValueError):
    def __init__(self, message, evidence):
        super().__init__(message)
        self.evidence = evidence


def bounded_process(command, log, deadline, build, env):
    process = None
    selector = selectors.DefaultSelector()
    count = 0
    started = time.monotonic()
    evidence = {'command': command, 'started': False, 'exit_code': None, 'timed_out': False,
                'termination': None, 'wall_s': 0, 'log_sha256': None, 'log_bytes': 0}
    failure = None
    try:
        if time.monotonic() >= deadline:
            evidence['timed_out'] = True
            raise ValueError('Whole native-attempt deadline exhausted before spawn')
        if tree_bytes(build) > MAX_BUILD_BYTES or shutil.disk_usage(build).free < MAX_BUILD_BYTES:
            raise ValueError('Native output reservation unavailable before spawn')
        with log.open('xb') as stream:
            process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                       start_new_session=True, env=env)
            evidence.update(started=True, pid=process.pid)
            selector.register(process.stdout, selectors.EVENT_READ)
            last_disk = started
            while selector.get_map():
                if time.monotonic() >= deadline:
                    evidence['timed_out'] = True
                    raise ValueError('Whole native-attempt deadline exceeded')
                if time.monotonic() - last_disk >= 1:
                    if tree_bytes(build) > MAX_BUILD_BYTES:
                        raise ValueError('Native output bound exceeded')
                    last_disk = time.monotonic()
                for key, _ in selector.select(timeout=0.1):
                    block = os.read(key.fd, 65536)
                    if not block:
                        selector.unregister(key.fileobj)
                        continue
                    if count + len(block) > MAX_LOG_BYTES:
                        raise ValueError('Native process log bound exceeded')
                    stream.write(block)
                    count += len(block)
            try:
                returncode = process.wait(timeout=max(0.01, deadline - time.monotonic()))
            except subprocess.TimeoutExpired:
                evidence['timed_out'] = True
                raise ValueError('Whole native-attempt deadline exceeded')
        if returncode:
            raise ValueError('Native process returned nonzero: ' + str(returncode))
    except Exception as error:
        failure = error
    finally:
        selector.close()
        if process is not None:
            evidence['termination'] = terminate_group(process)
            evidence['exit_code'] = process.poll()
            if process.stdout:
                process.stdout.close()
        evidence.update(wall_s=time.monotonic() - started, log_bytes=count,
                        log_sha256=sha(log) if log.is_file() else None)
    if failure:
        raise ProcessFailure(str(failure), evidence) from failure
    return evidence


def verify_files(root, files):
    for name, expected in files.items():
        path = root / name
        if not path.is_file() or sha(path) != expected:
            raise ValueError('Frozen preflight file mismatch: ' + name)


def remaining_budget(previous, started, now):
    values = [row['wall_s'] for row in previous]
    if any(type(value) not in (int, float) or not math.isfinite(value) or value < 0 for value in values):
        raise ValueError('Prior attempt wall budget is malformed')
    if not math.isfinite(now - started) or now < started:
        raise ValueError('Current attempt monotonic wall clock invalid')
    return MAX_SECONDS - sum(values) - (now - started)


def actual_loaded_libraries(text, approved):
    if 'not found' in text:
        raise ValueError('Actual loader has an unresolved library')
    rows = []
    for line in text.splitlines():
        if 'linux-vdso.so' in line:
            continue
        match = re.search(r'(?:=>\s*)?(/\S+)\s+\(0x[0-9a-fA-F]+\)', line)
        if not match:
            if line.strip():
                raise ValueError('Unrecognized actual loader observation')
            continue
        path = Path(match[1]).resolve()
        expected = approved.get(str(path))
        if expected is None or sha(path) != expected:
            raise ValueError('Loaded library differs from approved ELF closure')
        rows.append({'path': str(path), 'sha256': expected})
    if not rows:
        raise ValueError('No actual loader observations')
    return rows


def validate_frozen_inputs(external, freeze):
    verify_files(HERE, freeze['owned_files'])
    for name, expected in freeze['tool_files'].items():
        if sha(name) != expected:
            raise ValueError('Frozen compiler/build tool changed')
    observer = json.loads((HERE / 'results/observer-preparation.json').read_text())
    preparation = json.loads((HERE / 'results/native-preparation.json').read_text())
    abi = json.loads((HERE / 'results/dependency-audit.json').read_text())
    source_tree = Path(observer['instrumented_source_directory']).resolve()
    if source_tree.parent != external or not source_tree.name.startswith('instrumented-source-'):
        raise ValueError('Instrumented source outside owned external generation')
    verify_files(source_tree, observer['instrumented_source_hashes'])
    verify_files(external / 'opencv-real-eight', preparation['real_descriptor'])
    for case in preparation['seed_configs']:
        verify_files(Path(case['directory']), case['files'])
    for row in abi['resolved_elf_closure'].values():
        if sha(row['path']) != row['sha256']:
            raise ValueError('Audited runtime changed')
    prefix_receipt = json.loads((HERE / 'results/prefix-files-freeze.json').read_text())
    inventory_path = Path(prefix_receipt['external_inventory'])
    if sha(inventory_path) != prefix_receipt['sha256']:
        raise ValueError('Dependency prefix inventory changed')
    inventory = json.loads(inventory_path.read_text())
    prefix = external / 'native-prefix'
    verify_files(prefix, inventory['files'])
    for name, target in inventory['symlinks'].items():
        path = prefix / name
        if not path.is_symlink() or os.readlink(path) != target:
            raise ValueError('Dependency prefix link changed')
    actual = {str(path.relative_to(prefix)) for path in prefix.rglob('*') if path.is_file() or path.is_symlink()}
    if actual != set(inventory['files']) | set(inventory['symlinks']):
        raise ValueError('Dependency prefix file set changed')
    return source_tree, preparation


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--external', type=Path, required=True)
    p.add_argument('--execute', action='store_true', help='Only after explicit parent compiler-slot release and independent source review')
    args = p.parse_args()
    external = args.external.resolve()
    attempts = external / 'build-attempts'
    attempts.mkdir(exist_ok=True)
    attempt = attempts / str(uuid.uuid4())
    attempt.mkdir()
    receipt = {'attempt': attempt.name, 'status': 'pending', 'processes': [],
               'scope': 'Original native OpenVINS build plus guessed-K option-parser smokes only; no sensors/reference',
               'native_process_started': False, 'compiler_started': False,
               'benchmark_started': False, 'native_qualified': False}
    receipt_path = attempt / 'receipt.json'
    receipt_path.write_text(json.dumps(receipt, indent=2) + '\n')
    started = time.monotonic()
    execution_started = None
    freeze = None
    try:
        if not args.execute:
            raise ValueError('Explicit compiler-slot execution switch absent')
        previous = [json.loads(path.read_text()) for path in attempts.glob('*/receipt.json') if path != receipt_path]
        if any(row['status'] == 'pending' for row in previous):
            raise ValueError('Prior native attempt still pending; resolve no-child state first')
        if remaining_budget(previous, started, time.monotonic()) <= POSTCHECK_RESERVE_SECONDS:
            raise ValueError('All-attempt native deadline exhausted')
        freeze = json.loads((HERE / 'preflight-freeze.json').read_text())
        source_tree, preparation = validate_frozen_inputs(external, freeze)
        build = attempt / 'build'
        build.mkdir()
        if shutil.disk_usage(build).free < MAX_BUILD_BYTES:
            raise ValueError('Native output reservation unavailable')
        prefix = external / 'native-prefix/usr'
        libraries = prefix / 'lib/x86_64-linux-gnu'
        runtime_library_dirs = [libraries / 'blas', libraries / 'lapack', libraries]
        source = source_tree / 'ov_msckf'
        env = os.environ.copy()
        env['LD_LIBRARY_PATH'] = ':'.join(map(str, runtime_library_dirs)) + ':/usr/lib/x86_64-linux-gnu'
        env['OMP_NUM_THREADS'] = '1'
        env['OPENBLAS_NUM_THREADS'] = '1'
        env['BLAS_NUM_THREADS'] = '1'
        commands = [[str(CMAKE), '-S', str(source), '-B', str(build), '-G', 'Ninja',
                     '-DCMAKE_MAKE_PROGRAM=' + str(NINJA), '-DCMAKE_CXX_COMPILER=/usr/bin/g++',
                     '-DCMAKE_BUILD_TYPE=Release', '-DCMAKE_CXX_FLAGS_RELEASE=-O1 -DNDEBUG -g0',
                     '-DCMAKE_EXPORT_COMPILE_COMMANDS=ON', '-DENABLE_ROS=OFF', '-DENABLE_ARUCO_TAGS=OFF',
                     '-DOpenCV_DIR=' + str(external / 'opencv-real-eight'),
                     # The initial QUIET OpenCV3 search rejects our genuine4
                     # descriptor and can replace OpenCV_DIR while searching.
                     # Keep our4 descriptor discoverable for the subsequent4
                     # call and ignore the known incomplete stock target map.
                     '-DCMAKE_PREFIX_PATH=' + str(external / 'opencv-real-eight') + ';' + str(prefix),
                     '-DCMAKE_IGNORE_PATH=' + str(libraries / 'cmake/opencv4'),
                     # Debian's generic math alternatives are real files in
                     # nested vendor dirs; find_library and the ELF loader do
                     # not recursively search the parent prefix directory.
                     '-DCMAKE_LIBRARY_PATH=' + ';'.join(map(str, runtime_library_dirs)),
                     # glog's unmodified exported module list hardcodes
                     # /usr/share/glog/cmake. Keep its real relocated
                     # FindUnwind module discoverable in the isolated prefix.
                     '-DCMAKE_MODULE_PATH=' + str(prefix / 'share/glog/cmake'),
                     # Ceres replaces the module path before discovering glog.
                     # Load the genuine glog/gflags/Unwind targets at project
                     # scope first, as verified by the bounded real diagnostic.
                     '-DCMAKE_PROJECT_ov_msckf_INCLUDE=' + str(HERE / 'glog-preimport.cmake'),
                     '-DCMAKE_BUILD_RPATH=' + ';'.join(map(str, runtime_library_dirs))],
                    [str(CMAKE), '--build', str(build), '--target', 'walkthu_calibration_driver', '--parallel', '1']]
        execution_started = time.monotonic()
        deadline = time.monotonic() + remaining_budget(previous, started, time.monotonic()) - POSTCHECK_RESERVE_SECONDS
        receipt['freeze_sha256'] = sha(HERE / 'preflight-freeze.json')
        receipt['tools'] = {str(path): sha(path) for path in (CMAKE, NINJA, Path('/usr/bin/g++').resolve())}
        receipt_path.write_text(json.dumps(receipt, indent=2) + '\n')
        for index, command in enumerate(commands):
            stage = {'command': command, 'status': 'pending', 'log': str(attempt / f'process-{index}.log')}
            receipt['processes'].append(stage)
            receipt_path.write_text(json.dumps(receipt, indent=2) + '\n')
            stage.update(bounded_process(command, attempt / f'process-{index}.log', deadline, build, env), status='passed')
            receipt['native_process_started'] = True
            # A configure can invoke compiler detection, but its process start
            # alone does not prove compilation. Successful fresh target build
            # plus actual binary below establishes the positive case.
            receipt['compiler_started'] = True if index == 1 else None
            receipt_path.write_text(json.dumps(receipt, indent=2) + '\n')
        binary = build / 'walkthu_calibration_driver'
        abi = json.loads((HERE / 'results/dependency-audit.json').read_text())
        approved = {str(Path(row['path']).resolve()): row['sha256'] for row in abi['resolved_elf_closure'].values()}
        approved[str((build / 'libov_msckf_lib.so').resolve())] = sha(build / 'libov_msckf_lib.so')
        stage = {'command': ['/usr/bin/ldd', str(binary)], 'status': 'pending', 'log': str(attempt / 'actual-loader.log')}
        receipt['processes'].append(stage)
        receipt_path.write_text(json.dumps(receipt, indent=2) + '\n')
        stage.update(bounded_process(stage['command'], Path(stage['log']), deadline, build, env))
        receipt['actual_loaded_runtime'] = actual_loaded_libraries(Path(stage['log']).read_text(), approved)
        stage['status'] = 'passed'
        for index, case in enumerate(preparation['seed_configs']):
            command = [str(binary), '--smoke', str(Path(case['directory']) / 'estimator_config.yaml'),
                       str(case['focal_fraction']), 'refine' if case['refine'] else 'frozen']
            stage = {'command': command, 'status': 'pending', 'log': str(attempt / f'smoke-{index}.log')}
            receipt['processes'].append(stage)
            receipt_path.write_text(json.dumps(receipt, indent=2) + '\n')
            stage.update(bounded_process(command, attempt / f'smoke-{index}.log', deadline, build, env))
            output = (attempt / f'smoke-{index}.log').read_text()
            if '"manager_and_initializer_guessed_K":true' not in output or '"no_sensors_opened":true' not in output:
                raise ValueError('Native no-sensor option smoke missing actual assertion')
            stage['status'] = 'passed'
        receipt.update(status='passed', binary=str(binary), binary_sha256=sha(binary),
                       library_sha256=sha(build / 'libov_msckf_lib.so'),
                       build_bytes=tree_bytes(build), no_children_remaining=True)
    except Exception as error:
        receipt.update(status='failed', failure_type=type(error).__name__, failure=str(error), no_children_remaining=True)
        for stage in receipt['processes']:
            if stage['status'] == 'pending':
                stage.update(status='failed', failure=str(error))
                if isinstance(error, ProcessFailure):
                    stage.update(error.evidence)
                    if error.evidence['started']:
                        receipt['native_process_started'] = True
                        if receipt['compiler_started'] is False:
                            receipt['compiler_started'] = None
                log = Path(stage['log'])
                if log.is_file():
                    stage.update(log_sha256=sha(log), log_bytes=log.stat().st_size)
    finally:
        if freeze is not None:
            try:
                validate_frozen_inputs(external, freeze)
                receipt['frozen_inputs_postcheck'] = {'status': 'passed'}
            except Exception as error:
                receipt['frozen_inputs_postcheck'] = {'status': 'failed', 'failure': str(error)}
                receipt['status'] = 'failed'
        else:
            receipt['frozen_inputs_postcheck'] = {'status': 'unavailable', 'reason': 'freeze-not-loaded'}
        receipt['wall_s'] = time.monotonic() - started
        receipt['execution_wall_s'] = time.monotonic() - execution_started if execution_started is not None else 0
        if 'previous' in locals():
            try:
                receipt['aggregate_remaining_wall_s'] = remaining_budget(previous, started, time.monotonic())
            except Exception as error:
                receipt['aggregate_remaining_wall_s'] = None
                receipt['budget_failure'] = str(error)
                receipt['status'] = 'failed'
            if receipt['aggregate_remaining_wall_s'] is not None and receipt['aggregate_remaining_wall_s'] < 0:
                receipt['status'] = 'failed'
                receipt['whole_attempt_deadline_exceeded'] = True
        receipt['checker_sha256'] = sha(__file__)
        receipt['no_children_remaining'] = all(not stage.get('termination', {}).get('original_process_group_still_present', False)
                                               for stage in receipt['processes'] if stage.get('termination') is not None)
        if not receipt['no_children_remaining']:
            receipt['status'] = 'failed'
        receipt_path.write_text(json.dumps(receipt, indent=2, allow_nan=False) + '\n')
        print(json.dumps({'receipt': str(receipt_path), 'status': receipt['status'], 'sha256': sha(receipt_path)}))
    return 0 if receipt['status'] == 'passed' else 1


if __name__ == '__main__':
    raise SystemExit(main())
