"""Bounded authored-input checks of the actual built original native parser.

Never invoke on benchmark inputs. Smoke configurations/masks are source priors;
all inertial/camera-index bodies below are authored and intentionally rejected
before VioManager construction or opening an indexed image.
"""
import json
from pathlib import Path
import time
import contextlib
import build_native

from build_native import sha


@contextlib.contextmanager
def hard_control_limits():
    # Same audited pipe/group wrapper with stricter harness-only limits. This
    # process is serial; restore globals before returning to the replay runner.
    previous = build_native.MAX_LOG_BYTES, build_native.MAX_BUILD_BYTES
    build_native.MAX_LOG_BYTES = 1024**2
    build_native.MAX_BUILD_BYTES = 1024**3
    try:
        yield
    finally:
        build_native.MAX_LOG_BYTES, build_native.MAX_BUILD_BYTES = previous


def negative_cases(root, config, binary):
    epoch = 1_000_000_000_000_000_000
    camera = root / 'camera.tsv'
    camera.write_text(''.join(f'{epoch + i * 50_000_000}\t{root / "must-not-open.png"}\n' for i in range(601)))
    camera_short = root / 'camera-short.tsv'
    camera_short.write_text('\n'.join(camera.read_text().splitlines()[:600]) + '\n')
    good = f'{epoch}\t0\t0\t0\t0\t0\t9.81\n{epoch + 5_000_000}\t0\t0\t0\t0\t0\t9.81\n'
    bodies = {'empty': '', 'nonfinite': good.replace('9.81', 'nan'),
              'reversed': '\n'.join(reversed(good.strip().splitlines())) + '\n',
              'negative-clock': good.replace(str(epoch), '-1', 1),
              'outside-source-epoch': good.replace(str(epoch), str(epoch + 121_000_000_000), 1),
              'camera-denominator': good}
    cases = []
    for name, body in bodies.items():
        imu = root / (name + '-imu.tsv')
        imu.write_text(body)
        command = [str(binary), str(config), str(imu), str(camera_short if name == 'camera-denominator' else camera),
                   str(root / (name + '-must-not-publish.jsonl')), str(epoch), '0.25', 'frozen', 'source-clock-relative-seconds-only']
        cases.append((name, command))
    cases += [('wrong-supplied-seed', [str(binary), '--smoke', str(config), '0.5', 'frozen']),
              ('unknown-calibration-mode', [str(binary), '--smoke', str(config), '0.25', 'unsupported'])]
    return cases


def run_controls(binary, config, root, env):
    root.mkdir(exist_ok=False)
    cases = negative_cases(root, config, binary)
    started = time.monotonic()
    result = {'scope': 'Actual original native parser with eight authored rejected inputs; no benchmark/estimator/image indexed input',
              'status': 'pending', 'cases': [],
              'binary_sha256': sha(binary), 'source_code_sha256': sha(__file__),
              'native_qualification': None}
    receipt = root / 'controls.json'
    receipt.write_text(json.dumps(result, indent=2) + '\n')
    try:
        for name, command in cases:
            record = {'name': name, 'status': 'pending', 'exit_code': None, 'timed_out': False}
            result['cases'].append(record)
            receipt.write_text(json.dumps(result, indent=2) + '\n')
            remaining = 10 - (time.monotonic() - started)
            if remaining <= 0:
                raise ValueError('Whole authored native-control deadline exceeded')
            evidence = None
            expected_exit = False
            case_started = time.monotonic()
            inclusive_deadline = min(started + 10, case_started + 2)
            with hard_control_limits():
                try:
                    evidence = build_native.bounded_process(command, root / (name + '.log'),
                                                           inclusive_deadline - .5, root, env)
                except build_native.ProcessFailure as error:
                    evidence = error.evidence
                    expected_exit = str(error) == 'Native process returned nonzero: 2'
            record.update(evidence)
            record.update(wall_s=time.monotonic() - case_started, within_budget=time.monotonic() <= inclusive_deadline)
            record['expected_rejection'] = (expected_exit and evidence['started'] and evidence['exit_code'] == 2
                                            and not evidence['timed_out'] and evidence['termination'] is not None
                                            and not evidence['termination']['original_process_group_still_present']
                                            and record['within_budget'])
            if not record['expected_rejection']:
                raise ValueError('Actual native authored-input guard failed: ' + name)
            record['status'] = 'passed'
            receipt.write_text(json.dumps(result, indent=2) + '\n')
        if any(root.glob('*must-not-publish.jsonl')):
            raise ValueError('Malformed native input created a publication file')
        result['status'] = 'passed'
    except Exception as error:
        result.update(status='failed', failure_type=type(error).__name__, failure=str(error))
        for record in result['cases']:
            if record['status'] == 'pending':
                record.update(status='failed', failure=str(error))
    finally:
        result['wall_s'] = time.monotonic() - started
        result['within_budget'] = result['wall_s'] <= 10
        if not result['within_budget']:
            result.update(status='failed', failure='Inclusive authored-control batch allowance exceeded')
        receipt.write_text(json.dumps(result, indent=2, allow_nan=False) + '\n')
    return result
