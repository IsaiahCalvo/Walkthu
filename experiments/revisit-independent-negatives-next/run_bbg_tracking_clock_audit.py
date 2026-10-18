# SPDX-License-Identifier: MIT
"""Separately disabled bounded receive-clock/tracking audit; no pose parser."""
import json
import os
from pathlib import Path
import resource
import signal
import sys
import time

from acquire_empirical_references import pinned_body
from bbg_clock_admission import ROLES as REFERENCE_ROLES, qualify
from bbg_tracking_clock_audit import audit, read_complete
from empirical_reference_admission import ROLES, admit
from run_reference_admission_controls import ident, resources, sha, write

MIB, GIB = 1024**2, 1024**3


def main():
    resource.setrlimit(resource.RLIMIT_AS, (128 * MIB, 128 * MIB))
    resource.setrlimit(resource.RLIMIT_CPU, (18, 18))
    resource.setrlimit(resource.RLIMIT_FSIZE, (MIB, MIB))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    os.sched_setaffinity(0, {1})
    plan_path, expected = sys.argv[1:]
    if Path(plan_path).stat().st_size > 65536 or sha(plan_path) != expected:
        raise ValueError('bounded exact clock audit plan required')
    plan = json.loads(Path(plan_path).read_text())
    # This must precede access to real artifact bodies or source streams.
    if plan.get('clock_tracking_only_enabled') is not True:
        raise ValueError('clock/tracking parser disabled pending separate root admission')
    if plan.get('position_attitude_numeric_parse_allowed') is not False:
        raise ValueError('optical pose parsing is outside this audit')
    output = Path(plan['output_path'])
    if (not output.resolve().is_relative_to(Path('/dev/shm')) or output.is_symlink()
            or output.exists()):
        raise ValueError('fresh external output path required')
    output.mkdir()
    start = time.monotonic()
    record = {'status': 'failed', 'plan_sha256': expected, 'initial': resources(),
              'source_pre_held': False, 'source_post_held': False, 'source_final_held': False,
              'optical_position_attitude_values_consumed': False, 'network_requests': 0,
              'physical_FPR': None, 'automaticFixAuthorized': False, 'entry_epochs': [], 'samples': []}
    pid = os.getpid()
    for _ in range(3):
        row = ident(pid)
        if row is None:
            break
        record['entry_epochs'].append(row)
        pid = row['ppid']
    error, last = None, -1.0

    def timeout(signum, frame):
        raise TimeoutError('fixed 15 s clock/tracking audit deadline')

    signal.signal(signal.SIGALRM, timeout)
    signal.signal(signal.SIGTERM, timeout)
    signal.signal(signal.SIGINT, timeout)
    signal.alarm(15)

    def source_guard():
        if sha(plan_path) != expected:
            raise ValueError('exact audit plan changed')
        for pin in plan['pins']:
            path = Path(pin['path'])
            if path.is_symlink() or not path.is_file() or path.stat().st_size != pin['bytes'] or sha(path) != pin['sha256']:
                raise ValueError('pinned source/tool/artifact changed')

    def guard(force=False):
        nonlocal last
        since = time.monotonic() - start
        if since > 15:
            raise TimeoutError('fixed 15 s complete-stream audit bound')
        if not force and since - last < .25:
            return
        last = since
        state = resources()
        rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * 1024
        record['samples'].append({'since_entry_s': since, 'owned_peak_rss': rss, **state})
        growth = plan.get('forecast_other_growth_bytes')
        if type(growth) is not int or growth < 0:
            raise ValueError('fresh concurrent-other forecast required')
        if state['conservative'] + 128 * MIB + MIB + growth + GIB >= state['ceiling']:
            raise RuntimeError('own 128 MiB/output 1 MiB/other growth/inside 1 GiB strict 15 GiB refusal')
        if rss > 128 * MIB or state['devshm_free'] < 512 * MIB:
            raise RuntimeError('RSS 128 MiB or external 512 MiB floor')
        total, owned = 0, 0
        roots = plan['raw_reservation_roots'] + [str(output)]
        if len(set(roots)) != len(roots):
            raise ValueError('unique raw reservation roots required')
        for name in roots:
            root = Path(name)
            if root.is_symlink() or not root.resolve().is_relative_to(Path('/dev/shm')):
                raise ValueError('real external raw root required')
            for path in root.iterdir():
                if path.is_symlink() or not path.is_file():
                    raise ValueError('flat regular raw/output artifacts required')
                total += path.stat().st_size
                if root == output:
                    owned += path.stat().st_size
        if total + MIB > 192 * MIB or owned > MIB:
            raise RuntimeError('combined 192 MiB raw / 1 MiB new output limit')

    try:
        pins = {pin['path']: pin for pin in plan['pins']}
        feature_inputs, reference_inputs = plan['feature_inputs'], plan['reference_inputs']
        needed = set(feature_inputs.values()) | set(reference_inputs.values()) | {str(Path(__file__).resolve())}
        needed |= {source['path'] for source in plan['raw_sources'].values()}
        if (set(feature_inputs) != set(ROLES) or set(reference_inputs) != set(REFERENCE_ROLES)
                or not needed <= pins.keys() or len(pins) != len(plan['pins'])):
            raise ValueError('all exact execution/artifact/source identities must be uniquely pinned')
        guard(True)
        source_guard()
        record['source_pre_held'] = True
        feature = admit({role: pinned_body(feature_inputs[role]) for role in ROLES},
                        plan['feature_sha256'], plan['producer_path'], plan['producer_owner_path'],
                        pins[plan['producer_path']]['sha256'], pins[plan['producer_owner_path']]['sha256'])
        reference = qualify({role: pinned_body(reference_inputs[role]) for role in REFERENCE_ROLES},
                            plan['reference_sha256'], feature)
        if set(plan['raw_sources']) != {'test2', 'test3'}:
            raise ValueError('both fixed complete reference source episodes required')
        references, source_counts = {}, {}
        for episode in ('test2', 'test3'):
            source = plan['raw_sources'][episode]
            declared = reference['sources'][episode]
            if source['bytes'] != declared['bytes'] or source['sha256'] != declared['sha256']:
                raise ValueError('clock source differs from complete opaque receipt')
            with Path(source['path']).open('rb') as stream:
                rows, counts, monotonic = read_complete(stream, source['bytes'], source['sha256'], guard)
            references[episode] = (rows, monotonic)
            source_counts[episode] = {**counts, 'strict_receipt_clock_order': monotonic}
        result = audit(pinned_body(feature_inputs['inventory']), plan['feature_sha256']['inventory'], references)
        result['source_counts'] = source_counts
        guard(True)
        source_guard()
        record.update(status='passed', source_post_held=True, result=result)
    except BaseException as exc:
        # Omit exception messages: decoders may include raw row bytes or times.
        error = type(exc).__name__ + ': details withheld'
    finally:
        signal.alarm(0)
        if record['source_pre_held']:
            try:
                source_guard()
                record['source_final_held'] = True
            except BaseException:
                record['status'] = 'failed'
                error = (error or '') + '; final source guard failed'
        record.update(error=error, seconds=time.monotonic() - start, final=resources(),
                      owned_peak_rss=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * 1024)
        record['oom_deltas'] = {key: record['final'][key] - record['initial'][key]
                                for key in ('oom', 'oom_kill', 'oom_group_kill')}
        if (error is not None or any(record['oom_deltas'].values()) or record['seconds'] >= 20
                or record['owned_peak_rss'] > 128 * MIB or not record['source_final_held']):
            record['status'] = 'failed'
        write(output / 'receipt.json', record)
        print(json.dumps({'status': record['status'], 'seconds': record['seconds'],
                          'receipt_sha256': sha(output / 'receipt.json'), 'error': error}))
    return 0 if record['status'] == 'passed' else 1


if __name__ == '__main__':
    raise SystemExit(main())
