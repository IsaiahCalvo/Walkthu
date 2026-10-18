# SPDX-License-Identifier: MIT
"""Feature-first admission, then the unchanged opaque two-member ZIP acquirer.

Root must separately authorize the exact enabled resource plan. No optical CSV
parser, coordinate value, matcher or unit/frame qualification is used here.
"""
import hashlib
import json
import os
from pathlib import Path
import resource
import signal
import sys
import time

from empirical_reference_admission import ROLES, admit
from acquire_empirical_members import memory


def sha(path):
    result = hashlib.sha256()
    with Path(path).open('rb') as stream:
        for block in iter(lambda: stream.read(32768), b''):
            result.update(block)
    return result.hexdigest()


def pinned_body(path):
    with Path(path).open('rb') as stream:
        if os.fstat(stream.fileno()).st_size > 8 * 1024**2:
            raise ValueError('bounded pinned feature artifact required')
        result = stream.read(8 * 1024**2 + 1)
    if len(result) > 8 * 1024**2:
        raise ValueError('feature artifact grew beyond bound')
    return result


def main():
    resource.setrlimit(resource.RLIMIT_AS, (128 * 1024**2, 128 * 1024**2))
    os.sched_setaffinity(0, {1})
    start = time.monotonic()
    plan_path, expected = sys.argv[1:]
    if Path(plan_path).stat().st_size > 65536 or sha(plan_path) != expected:
        raise ValueError('bounded exact reference acquisition plan required')
    plan = json.loads(Path(plan_path).read_text())
    if plan.get('reference_acquisition_enabled') is not True:
        raise ValueError('reference acquisition disabled pending root admission')
    if plan.get('numeric_reference_parsing_allowed') is not False:
        raise ValueError('only opaque reference acquisition is admitted here')
    def prefix_timeout(signum, frame):
        raise TimeoutError('five-second feature-first admission prefix deadline')
    signal.signal(signal.SIGALRM, prefix_timeout)
    signal.alarm(5)
    def resource_guard():
        state = memory()
        growth = plan.get('forecast_other_growth_bytes')
        if type(growth) is not int or growth < 0:
            raise ValueError('fresh concurrent-other growth required before admission')
        if state['actual_accounted'] + 128 * 1024**2 + 192 * 1024**2 + growth + 1024**3 >= state['ceiling']:
            raise RuntimeError('feature-first prefix memory admission refused')
        free = os.statvfs('/dev/shm').f_bavail * os.statvfs('/dev/shm').f_frsize
        needed = sum(m['compressed'] + m['uncompressed'] for m in plan['members'] if m['id'] in ('test2_bbg', 'test3_bbg'))
        if free < needed + 513 * 1024**2:
            raise RuntimeError('complete opaque reference bytes plus external floor do not fit')
        roots = plan.get('raw_reservation_roots')
        if not roots or len(roots) != len(set(roots)):
            raise ValueError('explicit existing raw reservation roots required')
        existing = 0
        for name in roots:
            root = Path(name)
            if not root.resolve().is_relative_to(Path('/dev/shm')) or root.is_symlink() or not root.is_dir():
                raise ValueError('existing raw roots must be real external directories')
            for path in root.iterdir():
                if path.is_symlink() or not path.is_file():
                    raise ValueError('flat regular existing raw artifacts required')
                existing += path.stat().st_size
        if existing + needed + 1024**2 > 192 * 1024**2:
            raise RuntimeError('existing raw plus complete reference forecast exceeds 192 MiB')
        return state
    initial = resource_guard()
    inputs = plan.get('feature_first_artifact_inputs', {})
    if set(inputs) != set(ROLES):
        raise ValueError('all six actual complete feature artifacts required')
    expected_artifacts = plan.get('feature_first_artifact_sha256', {})
    pins = {row['path']: row for row in plan['pins'] + plan.get('reference_gate_pins', [])}
    needed = set(inputs.values()) | {str(Path(__file__).resolve()), plan['legacy_acquirer_pin_path'],
                                    plan['qualified_feature_producer_pin_path'], plan['execution_owner_pin_path']}
    if not needed <= pins.keys() or len(pins) != len(plan['pins']) + len(plan.get('reference_gate_pins', [])):
        raise ValueError('all feature artifacts and execution code must be uniquely pinned')
    for path, pin in pins.items():
        source = Path(path)
        if source.is_symlink() or source.stat().st_size != pin['bytes'] or sha(source) != pin['sha256']:
            raise ValueError('reference source/tool/feature-artifact pin changed')
    if sha(plan_path) != expected:
        raise ValueError('reference plan changed during admission')
    evidence = admit({role: pinned_body(inputs[role]) for role in ROLES}, expected_artifacts,
                     plan['qualified_feature_producer_pin_path'], plan['execution_owner_pin_path'],
                     pins[plan['qualified_feature_producer_pin_path']]['sha256'],
                     pins[plan['execution_owner_pin_path']]['sha256'])
    output = Path(plan['reference_output_path'])
    receipt = Path(plan['reference_admission_receipt_path'])
    prefix = Path(plan['no_reused_pyc_prefix'])
    if (any(not path.resolve().is_relative_to(Path('/dev/shm')) for path in (output, receipt, prefix))
            or output.exists() or receipt.exists() or prefix.exists()):
        raise ValueError('fresh external reference/output/receipt/unused-cache paths required')
    if (time.monotonic() - start > 5
            or resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * 1024 > 128 * 1024**2):
        raise RuntimeError('feature-first admission prefix exceeded five seconds or RSS cap')
    evidence.update({'reference_plan_sha256': expected, 'admission_seconds': time.monotonic() - start,
                     'reference_member_bodies_opened': 0, 'numeric_optical_values_consumed': False,
                     'resource_before': initial, 'resource_after': resource_guard()})
    with receipt.open('x') as stream:
        json.dump(evidence, stream, indent=2, allow_nan=False)
        stream.write('\n')
        stream.flush()
        os.fsync(stream.fileno())
    # The legacy acquirer creates its own fresh output directory. Do not create
    # it here; admission has a separate exclusive receipt, avoiding shared mkdir.
    interpreter = plan['python_pin_path']
    if interpreter not in pins:
        raise ValueError('exact Python interpreter must be pinned')
    signal.alarm(0)
    os.execv(interpreter, [interpreter, '-B', '-X', 'pycache_prefix=' + str(prefix),
                          plan['legacy_acquirer_pin_path'], plan_path, expected, 'references', str(output)])


if __name__ == '__main__':
    raise SystemExit(main())
