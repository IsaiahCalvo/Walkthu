"""Separately frozen six-case native experiment; NO execution on import.

All sensor paths are literal existing public input paths. Candidate subprocesses
receive only narrow staged camera/IMU inputs and guessed config. References are
not searched/opened until every candidate has exited or failed without a child.
"""
import argparse
import json
import os
from pathlib import Path
import re
import resource
import selectors
import shutil
import subprocess
import time
import uuid

from build_native import sha, terminate_group, tree_bytes, validate_frozen_inputs, verify_files
from metrics import audit, load_truth
from stage import MAX_DERIVATIVE_BYTES, stage
from controls import run_controls
from acquire_source import validate_body

HERE = Path(__file__).resolve().parent
ARCHIVE = Path('/workspace/scratch/basalt-public-replay-external/dataset-room1_512_16.tar')
DATASET = Path('/workspace/scratch/basalt-public-replay-external/room1-extracted/dataset-room1_512_16')
ARCHIVE_SHA256 = '20354392eab5cc82c9770ed29cf0130c5acce0db54a257571499008fb34c398f'
FILE_LIMIT = 128 * 1024**2
METADATA_RESERVE = 1024**2


def durable_json(path, value):
    temporary = path.with_name(path.name + '.pending-' + str(uuid.uuid4()))
    with temporary.open('x') as stream:
        stream.write(json.dumps(value, indent=2, allow_nan=False) + '\n')
        stream.flush()
        os.fsync(stream.fileno())
    os.replace(temporary, path)
    descriptor = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)


def case_manifest():
    return [{'index': index, 'focal_fraction': fraction, 'refine': refine, 'status': 'not-executed',
             'query_denominator': 601, 'suffix_denominator': 200}
            for index, (fraction, refine) in enumerate((f, r) for f in (.25, .5, 1.) for r in (False, True))]


def limited_file_size():
    _, hard = resource.getrlimit(resource.RLIMIT_FSIZE)
    limit = FILE_LIMIT if hard == resource.RLIM_INFINITY else min(FILE_LIMIT, hard)
    resource.setrlimit(resource.RLIMIT_FSIZE, (limit, limit))


def run_candidate(command, log, output, run_root, deadline, env, on_start=None, cleanup_reserve_s=4):
    started = time.monotonic()
    record = {'command': command, 'started': False, 'exit_code': None, 'timed_out': False,
              'status': 'pending', 'termination': None, 'wall_s': 0,
              'budget_exhausted_before_spawn': False, 'cleanup_reserve_s': cleanup_reserve_s}
    process = None
    selector = selectors.DefaultSelector()
    count = 0
    try:
        execution_deadline = deadline - cleanup_reserve_s
        if time.monotonic() >= execution_deadline:
            record['budget_exhausted_before_spawn'] = True
            raise ValueError('Candidate deadline exhausted before spawn')
        if output.exists():
            raise ValueError('Candidate output already exists; no overwrite/replay')
        # Two worst-case files plus metadata are reserved against the combined
        #1GiB cap BEFORE this process can create either file.
        if tree_bytes(run_root) + 2 * FILE_LIMIT + METADATA_RESERVE > MAX_DERIVATIVE_BYTES:
            raise ValueError('Combined derivative reservation unavailable before spawn')
        if shutil.disk_usage(run_root).free < 2 * FILE_LIMIT + METADATA_RESERVE:
            raise ValueError('Physical free-space reservation unavailable before spawn')
        with log.open('xb') as stream:
            process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                       start_new_session=True, preexec_fn=limited_file_size, env=env)
            record.update(started=True, pid=process.pid)
            if on_start is not None:
                on_start(dict(record))
            selector.register(process.stdout, selectors.EVENT_READ)
            while selector.get_map():
                if time.monotonic() >= execution_deadline:
                    record['timed_out'] = True
                    raise ValueError('Candidate deadline exceeded')
                for key, _ in selector.select(.1):
                    block = os.read(key.fd, 65536)
                    if not block:
                        selector.unregister(key.fileobj)
                    else:
                        if count + len(block) > FILE_LIMIT:
                            raise ValueError('Candidate log cap exceeded')
                        stream.write(block)
                        count += len(block)
            try:
                code = process.wait(timeout=max(.01, execution_deadline - time.monotonic()))
            except subprocess.TimeoutExpired:
                record['timed_out'] = True
                raise ValueError('Candidate deadline exceeded')
        if code:
            raise ValueError('Candidate returned nonzero')
        if not output.is_file() or output.stat().st_size > FILE_LIMIT:
            raise ValueError('Candidate output missing or over cap')
        record['status'] = 'exited'
    except Exception as error:
        record.update(status='failed', failure_type=type(error).__name__, failure=str(error))
    finally:
        selector.close()
        if process is not None:
            record['termination'] = terminate_group(process)
            record['exit_code'] = process.poll()
            process.stdout.close()
        record.update(log_bytes=count, log_sha256=sha(log) if log.is_file() else None,
                      output_sha256=sha(output) if output.is_file() else None,
                      output_bytes=output.stat().st_size if output.is_file() else None)
        ended = time.monotonic()
        record.update(wall_s=ended - started, within_budget=ended <= deadline)
        record['no_children_remaining'] = not record['termination'] or not record['termination']['original_process_group_still_present']
        if not record['no_children_remaining']:
            record.update(status='failed', failure='Original candidate process group still present')
        if not record['within_budget']:
            record.update(status='failed', failure='Inclusive candidate allowance exceeded')
    return record


def load_rows(path):
    if not path.is_file():
        return []
    if path.stat().st_size > FILE_LIMIT:
        raise ValueError('Output exceeds frozen file limit')
    with path.open() as stream:
        rows = [json.loads(line, parse_constant=lambda _: (_ for _ in ()).throw(ValueError('Nonfinite JSON'))) for line in stream if line.strip()]
    if len(rows) > 601:
        raise ValueError('Excess driver query publications')
    return rows


def reference_camera_model(source):
    # Called only after all candidate receipts are final/no-child. This source
    # calibration is NOT copied into candidate YAML or used to warp images.
    text = (source / 'config/tum_vi/kalibr_imucam_chain.yaml').read_text().split('\ncam1:')[0]
    values = []
    for key in ('intrinsics', 'distortion_coeffs'):
        matches = re.findall(r'^  ' + key + r': \[([^\]]+)\]', text, re.M)
        if len(matches) != 1:
            raise ValueError('Source reference camera model malformed')
        row = [float(x.strip()) for x in matches[0].split(',')]
        if len(row) != 4:
            raise ValueError('Source reference camera dimensions malformed')
        values.extend(row)
    return values


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--external', type=Path, required=True)
    p.add_argument('--build-receipt', type=Path, required=True)
    p.add_argument('--execute', action='store_true')
    args = p.parse_args()
    external = args.external.resolve()
    parent = external / 'replay-attempts'
    parent.mkdir(exist_ok=True)
    root = parent / str(uuid.uuid4())
    root.mkdir()
    result = {'attempt': root.name, 'status': 'pending', 'cases': case_manifest(), 'sensors_opened': False,
              'sensor_access_started': False,
              'ground_truth_opened_after_all_candidates': False, 'native_qualified_positions': 0,
              'no_children_remaining': True}
    result_path = root / 'result.json'
    durable_json(result_path, result)
    try:
        if not args.execute:
            raise ValueError('Separately reviewed replay execution switch absent')
        freeze = json.loads((HERE / 'replay-freeze.json').read_text())
        verify_files(HERE, freeze['owned_files'])
        build = json.loads(args.build_receipt.read_text())
        if build['status'] != 'passed' or not build['no_children_remaining'] or build['frozen_inputs_postcheck']['status'] != 'passed':
            raise ValueError('No successfully reviewed original native build')
        if build['freeze_sha256'] != freeze['native_build_freeze_sha256']:
            raise ValueError('Built native source freeze differs from reviewed replay')
        validate_frozen_inputs(external, json.loads((HERE / 'preflight-freeze.json').read_text()))
        binary = Path(build['binary'])
        if sha(binary) != build['binary_sha256'] or sha(binary.parent / 'libov_msckf_lib.so') != build['library_sha256']:
            raise ValueError('Built native runtime changed')
        previous = [json.loads(path.read_text()) for path in parent.glob('*/result.json') if path != result_path]
        if any(row['status'] == 'pending' for row in previous):
            raise ValueError('Prior replay still pending')
        if any(case.get('execution', {}).get('started') is True or
               (case.get('execution', {}).get('launch_intent') is True and case.get('execution', {}).get('started') is not False)
               for row in previous for case in row.get('cases', [])):
            raise ValueError('A prior six-case batch already started; no seventh/restarted candidate')
        spent = sum(case['execution']['wall_s'] for row in previous for case in row.get('cases', []) if 'execution' in case)
        if spent >= 600:
            raise ValueError('All-attempt six-case execution budget exhausted')
        preparation = json.loads((HERE / 'results/native-preparation.json').read_text())
        if len(preparation['seed_configs']) != 6 or any(case['focal_fraction'] != expected['focal_fraction'] or case['refine'] != expected['refine']
                                                       for case, expected in zip(preparation['seed_configs'], result['cases'])):
            raise ValueError('Frozen six-case order differs from native preparation')
        for case in preparation['seed_configs']:
            verify_files(Path(case['directory']), case['files'])
        env = os.environ.copy()
        library_dir = external / 'native-prefix/usr/lib/x86_64-linux-gnu'
        env['LD_LIBRARY_PATH'] = ':'.join(map(str, [library_dir / 'blas', library_dir / 'lapack', library_dir])) + ':/usr/lib/x86_64-linux-gnu'
        for key in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'BLAS_NUM_THREADS'):
            env[key] = '1'
        controls = run_controls(binary, Path(preparation['seed_configs'][0]['directory']) / 'estimator_config.yaml',
                                root / 'authored-native-controls', env)
        result['authored_native_controls'] = controls
        if controls['status'] != 'passed':
            raise ValueError('Authored actual native controls did not pass; public inputs blocked')
        if sha(ARCHIVE) != ARCHIVE_SHA256:
            raise ValueError('Existing publisher-checksummed archive changed')
        source_rows = json.loads((HERE / 'source-allowlist.json').read_text())['files']
        for row in source_rows:
            validate_body(row, (external / 'source' / row['path']).read_bytes())
        result.update(replay_freeze_sha256=sha(HERE / 'replay-freeze.json'),
                      build_receipt_sha256=sha(args.build_receipt), dataset_archive_sha256=ARCHIVE_SHA256)
        stage_root = root / 'candidate-input'
        # Staging can fail after reading only a prefix. Persist unknown access
        # completion before any index/image/IMU read rather than claim no access.
        result.update(sensor_access_started=True, sensors_opened=None)
        durable_json(result_path, result)
        staged = stage(DATASET, stage_root)
        result.update(sensors_opened=True, stage_sha256=sha(stage_root / 'stage.json'))
        execution_started = time.monotonic()
        deadline = execution_started + 600 - spent
        for index, case in enumerate(preparation['seed_configs']):
            directory = Path(case['directory'])
            verify_files(directory, case['files'])
            name = f'case-{index}'
            output = root / (name + '-driver-publications.jsonl')
            log = root / (name + '-native.log')
            record = result['cases'][index]
            record.update(status='pending', execution={'launch_intent': True, 'started': None, 'status': 'pending'})
            result['no_children_remaining'] = None
            # Durable intent precedes Popen. Even a crash in the tiny interval
            # before the started callback cannot authorize a fresh six-case run.
            durable_json(result_path, result)
            command = [str(binary), str(directory / 'estimator_config.yaml'), str(stage_root / 'imu.tsv'),
                       str(stage_root / 'camera.tsv'), str(output), staged['source_epoch_ns'],
                       str(case['focal_fraction']), 'refine' if case['refine'] else 'frozen', 'source-clock-relative-seconds-only']
            def started_callback(evidence):
                record['execution'] = dict(evidence, launch_intent=True)
                result['no_children_remaining'] = False
                durable_json(result_path, result)
            execution = run_candidate(command, log, output, root, min(deadline, time.monotonic() + 100), env,
                                      on_start=started_callback)
            execution['launch_intent'] = True
            record.update(status=execution['status'], execution=execution)
            result['no_children_remaining'] = execution['no_children_remaining']
            if not execution['no_children_remaining']:
                raise ValueError('Candidate child still present; reference stage blocked')
            durable_json(result_path, result)
        # A completed failed candidate may have partial publications. Retain
        # them and all fixed denominators; never run/restart a seventh case.
        result['candidate_execution_wall_s'] = time.monotonic() - execution_started
        result['candidate_batch_within_budget'] = result['candidate_execution_wall_s'] <= 600 - spent
        if len(result['cases']) != 6 or any(c['status'] not in ('exited', 'failed') for c in result['cases']):
            raise ValueError('Reference stage before all six candidates final')
        truth_path = next((DATASET / 'mav0' / name / 'data.csv' for name in ('state_groundtruth_estimate0', 'gt', 'mocap0')
                           if (DATASET / 'mav0' / name / 'data.csv').is_file()), None)
        if truth_path is None:
            raise ValueError('No original reference; scores unavailable')
        truth = load_truth(truth_path)
        result['ground_truth_opened_after_all_candidates'] = True
        reference_k = reference_camera_model(external / 'source')
        targets = [int(ns) for ns in staged['camera_source_targets_ns']]
        for index, record in enumerate(result['cases']):
            try:
                rows = load_rows(root / f'case-{index}-driver-publications.jsonl')
                record['aggregate'] = audit(rows, targets, truth, reference_k, int(staged['source_epoch_ns']))
                record['aggregate']['candidate_completed_successfully'] = record['execution']['status'] == 'exited'
                if record['execution']['status'] != 'exited':
                    record['aggregate']['diagnostic_seed_recovery'] = False
            except Exception as error:
                record['aggregate'] = {'selected_queries': 601, 'suffix_queries': 200,
                                       'status': 'unavailable', 'failure_type': type(error).__name__,
                                       'failure': str(error), 'diagnostic_seed_recovery': False,
                                       'native_qualified_positions': 0}
        if sha(stage_root / 'imu.tsv') != staged['inertial']['input_tsv_sha256'] or sha(stage_root / 'camera.tsv') != staged['camera_tsv_sha256']:
            raise ValueError('Candidate input index changed')
        for image in json.loads((stage_root / 'source-images.json').read_text()):
            if sha(stage_root / 'images' / image['filename']) != image['sha256']:
                raise ValueError('Source image bytes changed across candidate executions')
        for case in preparation['seed_configs']:
            verify_files(Path(case['directory']), case['files'])
        for row in source_rows:
            validate_body(row, (external / 'source' / row['path']).read_bytes())
        verify_files(HERE, freeze['owned_files'])
        validate_frozen_inputs(external, json.loads((HERE / 'preflight-freeze.json').read_text()))
        result.update(status='completed', no_children_remaining=True,
                      execution_integrity=result['candidate_batch_within_budget'] and all(c['execution']['within_budget'] for c in result['cases'])
                                          and all(c['aggregate'].get('status') != 'unavailable' for c in result['cases']),
                      derivative_bytes=tree_bytes(root), reference_sha256=sha(truth_path))
    except Exception as error:
        result.update(status='failed', failure_type=type(error).__name__, failure=str(error), execution_integrity=False)
    finally:
        durable_json(result_path, result)
        print(json.dumps({'result': str(result_path), 'status': result['status'], 'sha256': sha(result_path)}))
    return 0 if result['status'] == 'completed' else 1


if __name__ == '__main__':
    raise SystemExit(main())
