"""Parent-authorized one bounded original CMake dependency diagnostic; no data."""
import json
import os
from pathlib import Path
import time
import uuid
import build_native as native

HERE = Path(__file__).resolve().parent
EXTERNAL = Path('/workspace/scratch/openvins-calibration-external')


def main():
    started = time.monotonic()
    root = EXTERNAL / 'build-attempts' / str(uuid.uuid4())
    root.mkdir()
    receipt = {'scope': 'Original glog/Ceres target discovery only; no source target/estimator/sensors',
               'attempt': root.name, 'status': 'pending', 'processes': [], 'wall_s': 0,
               'benchmark_started': False, 'native_qualified': False, 'compiler_started': None}
    path = root / 'receipt.json'
    path.write_text(json.dumps(receipt, indent=2) + '\n')
    pins = json.loads((HERE / 'glog-diagnostic-pins.json').read_text())['files']
    previous = [json.loads(p.read_text()) for p in root.parent.glob('*/receipt.json') if p != path]
    try:
        if any(row['status'] == 'pending' for row in previous):
            raise ValueError('Another native attempt pending')
        if native.remaining_budget(previous, started, time.monotonic()) < 20:
            raise ValueError('Original cumulative budget cannot reserve diagnostic')
        native.verify_files(Path('/'), pins)
        if (root / 'build').exists():
            raise ValueError('Fresh diagnostic only')
        prefix = EXTERNAL / 'native-prefix/usr'
        libs = prefix / 'lib/x86_64-linux-gnu'
        command = [str(native.CMAKE), '-S', str(HERE / 'glog-diagnostic'), '-B', str(root / 'build'), '-G', 'Ninja',
                   '-DCMAKE_MAKE_PROGRAM=' + str(native.NINJA), '-DCMAKE_CXX_COMPILER=/usr/bin/g++',
                   '-DCMAKE_PREFIX_PATH=' + str(prefix), '-DCMAKE_MODULE_PATH=' + str(prefix / 'share/glog/cmake'),
                   '-DCMAKE_LIBRARY_PATH=' + ';'.join(map(str, [libs / 'blas', libs / 'lapack', libs])),
                   '-DEXPECTED_GLOG=' + str(libs / 'libglog.so.0.6.0'),
                   '-DEXPECTED_UNWIND=' + str(libs / 'libunwind.so'),
                   '-DEXPECTED_CERES=' + str(libs / 'libceres.so.2.2.0')]
        receipt['command'] = command
        path.write_text(json.dumps(receipt, indent=2) + '\n')
        env = os.environ.copy()
        env['LD_LIBRARY_PATH'] = ':'.join(map(str, [libs / 'blas', libs / 'lapack', libs])) + ':/usr/lib/x86_64-linux-gnu'
        native.MAX_LOG_BYTES, native.MAX_BUILD_BYTES = 1024**2, 16*1024**2
        receipt['processes'].append(native.bounded_process(command, root / 'configure.log', started + 18, root, env))
        receipt['actual_targets_sha256'] = native.sha(root / 'build/actual-targets.txt')
        receipt['status'] = 'passed'
    except native.ProcessFailure as error:
        receipt['processes'].append(error.evidence)
        receipt.update(status='failed', failure=str(error))
    except Exception as error:
        receipt.update(status='failed', failure_type=type(error).__name__, failure=str(error))
    finally:
        try:
            native.verify_files(Path('/'), pins)
            receipt['posthash'] = 'passed'
        except Exception as error:
            receipt.update(status='failed', posthash='failed', posthash_failure=str(error))
        receipt['wall_s'] = time.monotonic() - started
        receipt['within_budget'] = receipt['wall_s'] <= 20
        receipt['no_children_remaining'] = all(not row['termination']['original_process_group_still_present'] for row in receipt['processes'])
        if not receipt['within_budget']:
            receipt.update(status='failed', failure='Inclusive20s diagnostic exceeded')
        receipt['aggregate_remaining_wall_s'] = native.remaining_budget(previous, started, time.monotonic())
        receipt['source_pins_sha256'] = native.sha(HERE / 'glog-diagnostic-pins.json')
        path.write_text(json.dumps(receipt, indent=2, allow_nan=False) + '\n')
        print(json.dumps({'receipt': str(path), 'status': receipt['status'], 'sha256': native.sha(path)}))
    return 0 if receipt['status'] == 'passed' else 1


if __name__ == '__main__':
    raise SystemExit(main())
