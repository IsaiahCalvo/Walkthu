"""Explicit-slot bounded native build. No benchmark paths are accepted/opened.

The separate reviewer/parent must release the compiler slot before --execute.
This helper only builds the genuine source and runs six no-sensor parser smokes.
All attempts, including failed preflight, get fresh immutable external receipts.
"""
import argparse
import hashlib
import json
import os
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
    try:
        os.killpg(process.pid, signal.SIGTERM)
    except ProcessLookupError:
        pass
    if process.poll() is None:
        try:
            process.wait(timeout=1)
        except subprocess.TimeoutExpired:
            try:
                os.killpg(process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            process.wait(timeout=2)
    try:
        os.killpg(process.pid, signal.SIGKILL)
    except ProcessLookupError:
        pass


def bounded_process(command, log, deadline, build, env):
    if time.monotonic() >= deadline:
        raise ValueError('Whole native-attempt deadline exhausted before spawn')
    if tree_bytes(build) > MAX_BUILD_BYTES or shutil.disk_usage(build).free < MAX_BUILD_BYTES:
        raise ValueError('Native output reservation unavailable before spawn')
    process = None
    selector = selectors.DefaultSelector()
    count = 0
    started = time.monotonic()
    try:
        with log.open('xb') as stream:
            process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                       start_new_session=True, env=env)
            selector.register(process.stdout, selectors.EVENT_READ)
            last_disk = started
            while selector.get_map():
                if time.monotonic() >= deadline:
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
            returncode = process.wait(timeout=max(0.01, deadline - time.monotonic()))
        if returncode:
            raise ValueError('Native process returned nonzero: ' + str(returncode))
        return {'command': command, 'exit_code': returncode, 'wall_s': time.monotonic() - started,
                'log_sha256': sha(log), 'log_bytes': count}
    finally:
        selector.close()
        if process is not None:
            terminate_group(process)
            if process.stdout:
                process.stdout.close()


def verify_files(root, files):
    for name, expected in files.items():
        path = root / name
        if not path.is_file() or sha(path) != expected:
            raise ValueError('Frozen preflight file mismatch: ' + name)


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
               'compiler_started': False, 'benchmark_started': False, 'native_qualified': False}
    receipt_path = attempt / 'receipt.json'
    receipt_path.write_text(json.dumps(receipt, indent=2) + '\n')
    started = time.monotonic()
    execution_started = None
    try:
        if not args.execute:
            raise ValueError('Explicit compiler-slot execution switch absent')
        previous = [json.loads(path.read_text()) for path in attempts.glob('*/receipt.json') if path != receipt_path]
        if any(row['status'] == 'pending' for row in previous):
            raise ValueError('Prior native attempt still pending; resolve no-child state first')
        spent = sum(row.get('execution_wall_s', 0) for row in previous)
        if spent >= MAX_SECONDS:
            raise ValueError('All-attempt native deadline exhausted')
        freeze = json.loads((HERE / 'preflight-freeze.json').read_text())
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
                raise ValueError('Audited runtime changed before compiler')
        build = attempt / 'build'
        build.mkdir()
        if shutil.disk_usage(build).free < MAX_BUILD_BYTES:
            raise ValueError('Native output reservation unavailable')
        prefix = external / 'native-prefix/usr'
        libraries = prefix / 'lib/x86_64-linux-gnu'
        source = source_tree / 'ov_msckf'
        env = os.environ.copy()
        env['LD_LIBRARY_PATH'] = str(libraries) + ':/usr/lib/x86_64-linux-gnu'
        env['OMP_NUM_THREADS'] = '1'
        env['OPENBLAS_NUM_THREADS'] = '1'
        env['BLAS_NUM_THREADS'] = '1'
        commands = [[str(CMAKE), '-S', str(source), '-B', str(build), '-G', 'Ninja',
                     '-DCMAKE_MAKE_PROGRAM=' + str(NINJA), '-DCMAKE_CXX_COMPILER=/usr/bin/g++',
                     '-DCMAKE_BUILD_TYPE=Release', '-DCMAKE_CXX_FLAGS_RELEASE=-O1 -DNDEBUG -g0',
                     '-DCMAKE_EXPORT_COMPILE_COMMANDS=ON', '-DENABLE_ROS=OFF', '-DENABLE_ARUCO_TAGS=OFF',
                     '-DOpenCV_DIR=' + str(external / 'opencv-real-eight'),
                     '-DCMAKE_PREFIX_PATH=' + str(prefix),
                     '-DCMAKE_BUILD_RPATH=' + str(libraries)],
                    [str(CMAKE), '--build', str(build), '--target', 'walkthu_calibration_driver', '--parallel', '1']]
        execution_started = time.monotonic()
        deadline = execution_started + MAX_SECONDS - spent
        receipt['compiler_started'] = True
        receipt['freeze_sha256'] = sha(HERE / 'preflight-freeze.json')
        receipt['tools'] = {str(path): sha(path) for path in (CMAKE, NINJA, Path('/usr/bin/g++').resolve())}
        receipt_path.write_text(json.dumps(receipt, indent=2) + '\n')
        for index, command in enumerate(commands):
            stage = {'command': command, 'status': 'pending', 'log': str(attempt / f'process-{index}.log')}
            receipt['processes'].append(stage)
            receipt_path.write_text(json.dumps(receipt, indent=2) + '\n')
            stage.update(bounded_process(command, attempt / f'process-{index}.log', deadline, build, env), status='passed')
            receipt_path.write_text(json.dumps(receipt, indent=2) + '\n')
        binary = build / 'walkthu_calibration_driver'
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
                log = Path(stage['log'])
                if log.is_file():
                    stage.update(log_sha256=sha(log), log_bytes=log.stat().st_size)
    finally:
        receipt['wall_s'] = time.monotonic() - started
        receipt['execution_wall_s'] = time.monotonic() - execution_started if execution_started is not None else 0
        receipt['checker_sha256'] = sha(__file__)
        receipt_path.write_text(json.dumps(receipt, indent=2, allow_nan=False) + '\n')
        print(json.dumps({'receipt': str(receipt_path), 'status': receipt['status'], 'sha256': sha(receipt_path)}))
    return 0 if receipt['status'] == 'passed' else 1


if __name__ == '__main__':
    raise SystemExit(main())
