"""MIT. Independent post-seal scoring with immutable inputs and aggregate receipts."""
import argparse
import io
import json
import os
from pathlib import Path
import platform
import signal
import sys
import time
import unittest
import uuid

import score

BASE = Path(__file__).resolve().parent


def identity(path):
    path = Path(path)
    return {'bytes': path.stat().st_size, 'sha256': score.math.sha(path)}


def sources():
    return {str(path.relative_to(BASE.parent)): identity(path) for path in
            [*(BASE/n for n in ('score.py', 'test_score.py', 'run.py', 'protocol.md', 'inputs.json', 'LICENSE')), score.MATH_PATH]}


def inputs(plan):
    result = {}
    for pin in plan['files']:
        path = Path(pin['path'])
        if path.is_symlink() or not path.is_file() or path.stat().st_size > 8*1024*1024:
            raise ValueError('bounded regular inputs')
        found = identity(path)
        if found != {k: pin[k] for k in ('bytes', 'sha256')}:
            raise ValueError('sealed input mismatch')
        result[pin['role']] = found
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', required=True)
    parser.add_argument('--protocol-sha256', required=True)
    args = parser.parse_args()
    start = time.monotonic()
    folder = Path(args.output)
    folder.mkdir(parents=True, exist_ok=False)
    receipt = {'id': str(uuid.uuid4()), 'status': 'pending', 'execution_cap_s': 170, 'whole_cap_s': 180,
               'cpu': 2, 'ground_truth_body_read': False, 'ground_truth_rows_parsed': False, 'raw_rows_published': False,
               'upstream_ground_truth_read': False, 'subprocesses_created': 0, 'steps': {}}
    phase = 'source-freeze'

    def save():
        (folder/'receipt.json').write_text(json.dumps(receipt, indent=2, allow_nan=False)+'\n')

    def deadline(_sig, _frame):
        raise TimeoutError('declared execution cap')

    save()
    try:
        signal.signal(signal.SIGALRM, deadline)
        signal.alarm(170)
        os.sched_setaffinity(0, {2})
        receipt['affinity'] = sorted(os.sched_getaffinity(0))
        receipt['python'] = {'version': platform.python_version(), **identity(Path(sys.executable).resolve())}
        receipt['source_before'] = sources()
        if identity(BASE/'protocol.md')['sha256'] != args.protocol_sha256:
            raise ValueError('caller protocol mismatch')
        plan = json.loads((BASE/'inputs.json').read_text())
        phase = 'new-adapter-controls'
        stream = io.StringIO()
        suite = unittest.defaultTestLoader.discover(str(BASE), pattern='test_score.py')
        result = unittest.TextTestRunner(stream=stream, verbosity=2).run(suite)
        (folder/'controls.log').write_text(stream.getvalue())
        receipt['steps'][phase] = {'passed': result.wasSuccessful(), 'tests': result.testsRun,
                                   'failures': len(result.failures), 'errors': len(result.errors)}
        if not result.wasSuccessful() or result.testsRun != 10:
            raise ValueError('adapter controls failed')
        phase = 'input-verification'
        # The pinned reference hash reads bytes without interpreting reference rows.
        receipt['ground_truth_body_read'] = True
        save()
        receipt['inputs_before'] = inputs(plan)
        pins = {p['role']: Path(p['path']) for p in plan['files']}
        upstream = json.loads(pins['upstream-receipt'].read_text())
        if upstream['status'] != 'completed-offline-comparison' or upstream['passed'] is not True or upstream['groundTruthRead'] is not False or upstream['remaining_owned'] != [] or len(upstream['cases']) != 16:
            raise ValueError('complete clean pre-GT upstream required')
        phase = 'sealed-case-validation'
        parsed = {}
        for method, rule in plan['methods'].items():
            summary = json.loads(pins[method+'-summary.json'].read_text())
            if summary['processed'] != 201 or summary['groundTruthRead'] is not False or summary['status'] != 'completed-offline-source-comparison' or summary['rawSha256'] != receipt['inputs_before'][method+'-raw.jsonl']['sha256']:
                raise ValueError('case terminal integrity')
            parsed[method] = score.load_rows(pins[method+'-raw.jsonl'], rule)
        if any(p[1] != next(iter(parsed.values()))[1] for p in parsed.values()):
            raise ValueError('four case source timelines must agree')
        phase = 'assessment'
        receipt['ground_truth_rows_parsed'] = True
        save()
        truth = score.math.load_truth(pins['reference'])
        aggregate = {'reference_rows': len(truth), 'cases': {method: score.assess_case(value, truth) for method, value in parsed.items()},
                     'upstream_operational_pass_is_tracking_success': False,
                     'automatic_promotion': False, 'native_phone_accuracy': None, 'carry_heading': None,
                     'shared_reference_is_postseal_only': True}
        (folder/'aggregate.json').write_text(json.dumps(aggregate, indent=2, allow_nan=False)+'\n')
        receipt['steps'][phase] = {'status': 'completed', 'cases': 4, 'full_source_queries': 804,
                                   'eligible_queries': sum(len(value[0]) for value in parsed.values())}
        phase = 'post-verification'
        receipt['source_after'] = sources()
        receipt['inputs_after'] = inputs(plan)
        if receipt['source_after'] != receipt['source_before'] or receipt['inputs_after'] != receipt['inputs_before']:
            raise ValueError('source/input drift')
        receipt['status'] = 'completed-independent-assessment'
    except BaseException as error:
        receipt['status'] = 'failed'
        receipt['failure'] = {'phase': phase, 'error_type': type(error).__name__}
    finally:
        signal.alarm(0)
        receipt['elapsed_s'] = time.monotonic()-start
        try:
            processes = [p for p in Path('/proc').iterdir() if p.name.isdecimal()]
            if len(processes) > 32768:
                raise ValueError('proc cap')
            children = []
            for p in processes:
                try:
                    fields = dict(line.split(':', 1) for line in (p/'status').read_text().splitlines() if ':' in line)
                    if int(fields['PPid'].strip()) == os.getpid():
                        children.append(p.name)
                except (FileNotFoundError, ProcessLookupError):
                    continue
            receipt['cleanup'] = {'owned_children_remaining': len(children), 'evidence': 'bounded PPid scan; no subprocess created'}
        except (OSError, ValueError, KeyError) as error:
            children = None
            receipt['cleanup'] = {'owned_children_remaining': None, 'error_type': type(error).__name__}
        if children is None or children or receipt['elapsed_s'] > 180:
            receipt['status'] = 'failed'
        save()
    print(json.dumps({'status': receipt['status'], 'elapsed_s': receipt['elapsed_s'], 'output': str(folder)}))
    return 0 if receipt['status'] == 'completed-independent-assessment' else 1


if __name__ == '__main__':
    sys.exit(main())
