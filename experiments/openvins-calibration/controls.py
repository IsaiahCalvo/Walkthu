"""Bounded authored-input checks of the actual built original native parser.

Never invoke on benchmark inputs. Smoke configurations/masks are source priors;
all inertial/camera-index bodies below are authored and intentionally rejected
before VioManager construction or opening an indexed image.
"""
import json
import hashlib
from pathlib import Path
import subprocess
import time

from build_native import sha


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
            try:
                # These guards execute only bounded parser paths, not the
                # estimator; subprocess.run kills/waits on timeout. The fixed
                # source starts no descendants before these rejections.
                process = subprocess.run(command, env=env, capture_output=True, timeout=min(2, remaining))
            except subprocess.TimeoutExpired as error:
                record.update(status='failed', timed_out=True,
                              stdout_sha256=hashlib.sha256(error.stdout or b'').hexdigest(),
                              stderr_sha256=hashlib.sha256(error.stderr or b'').hexdigest())
                raise ValueError('Actual native authored-input control timed out') from error
            record.update(exit_code=process.returncode, expected_rejection=process.returncode == 2,
                          stdout_sha256=hashlib.sha256(process.stdout).hexdigest(),
                          stderr_sha256=hashlib.sha256(process.stderr).hexdigest(),
                          no_direct_child_remaining=True)
            if len(process.stdout) + len(process.stderr) > 1024**2:
                raise ValueError('Authored native-control log unexpectedly large')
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
        receipt.write_text(json.dumps(result, indent=2, allow_nan=False) + '\n')
    return result
