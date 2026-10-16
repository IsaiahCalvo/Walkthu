"""MIT exact-clock comparison after all isolated browser candidates finish.

Reuses the frozen original parity predicates, without running a candidate or
exposing references to its WASI host. No trajectory fit, scale, or oracle origin.
"""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
STAGE = Path('/workspace/scratch/basalt-vio-wasm-external')
NATIVE = Path('/workspace/scratch/basalt-runtime-external/authored-data')
NAMES = ['stereo', 'mono', 'empty', 'stereo-prefix', 'stereo-future']


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load_comparison():
    # Original helper imports use sibling prepare/build modules.
    import sys
    sys.path.insert(0, str(HERE.parent / 'basalt-vio-wasm'))
    spec = importlib.util.spec_from_file_location('frozen_vio_parity', HERE.parent / 'basalt-vio-wasm/replay.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('result', type=Path)
    args = parser.parse_args()
    result = json.loads(args.result.read_text())
    if result['status'] != 'candidates-completed-awaiting-independent-comparison':
        raise ValueError('All five candidate exits must precede reference access')
    result['status'] = 'comparison-pending'
    args.result.write_text(json.dumps(result, indent=2) + '\n')
    try:
        frozen = json.loads((STAGE / 'execution-stage2.json').read_text())
        if sha(STAGE / 'execution-stage2.json') != result['stage2_receipt_sha256']:
            raise ValueError('Stage2 comparison receipt changed')
        for name, digest in frozen['source_freeze'].items():
            if sha(HERE.parent / 'basalt-vio-wasm' / name) != digest:
                raise ValueError('Frozen estimator/parity source changed')
        if set(result['cases']) != set(NAMES) or any(result['cases'][n]['status'] != 'completed' or result['cases'][n]['exitCode'] != 0 for n in NAMES):
            raise ValueError('Missing/failed browser case')
        for name, digest in result['source_freeze'].items():
            if sha(HERE / name) != digest:
                raise ValueError('Browser source changed before comparison')
        if (result['controls']['normal']['exit_code'] != 0 or
                not result['controls']['throw']['hard_exception_marker'] or
                not result['controls']['malformed']['hard_exception_marker']):
            raise ValueError('Required actual browser controls did not pass')
        parity = load_comparison()
        outputs = {}
        # All candidate processes have exited before the following output/reference reads.
        for name in NAMES:
            entry = result['cases'][name]
            output = args.result.parent / (name + '-output.txt')
            if sha(output) != entry['output_sha256']:
                raise ValueError('Browser output changed: ' + name)
            outputs[name] = parity.rows(output)
            events = parity.rows(STAGE / 'cases-stage2' / name / 'events.jsonl')
            if sha(STAGE / 'cases-stage2' / name / 'events.jsonl') != entry['input_sha256']:
                raise ValueError('Expected query input changed')
            expected = [row['t_ns'] for row in events if row.get('type') == 'camera']
            entry['coverage'] = parity.coverage(expected, outputs[name])
            if sha(STAGE / 'cases-stage2' / name / 'output.jsonl') != frozen['cases'][name]['output_sha256']:
                raise ValueError('Node comparison output changed')
            entry['node_parity'] = parity.compare(parity.rows(STAGE / 'cases-stage2' / name / 'output.jsonl'), outputs[name])
            entry['finite_states'] = sum(row.get('finite') is True for row in outputs[name])
            entry['eligible_states'] = sum(row.get('synthetic_support_eligible') is True for row in outputs[name])
            if name in ['stereo', 'mono', 'empty']:
                native = NATIVE / (name + '-output.jsonl')
                if sha(native) != frozen['cases'][name]['native_reference_sha256']:
                    raise ValueError('Native comparison output changed')
                entry['native_parity'] = parity.compare(parity.rows(native), outputs[name])
        for name in ['stereo-prefix', 'stereo-future']:
            result['cases'][name]['prefix_control'] = parity.compare(outputs['stereo'][:61], outputs[name][:61], True)
        result['passed'] = all(entry['coverage']['passed'] and entry['node_parity']['passed'] and
            entry.get('native_parity', entry.get('prefix_control'))['passed'] for entry in result['cases'].values()) and result['cases']['empty']['eligible_states'] == 0
        result['status'] = 'success' if result['passed'] else 'failed'
    except BaseException as error:
        result['status'] = 'failed'
        result['passed'] = False
        result['comparison_error'] = str(error)
        raise
    finally:
        args.result.write_text(json.dumps(result, indent=2) + '\n')
    print(json.dumps({'passed': result['passed'], 'cases': len(result['cases']), 'result_path': str(args.result)}))
    return 0 if result['passed'] else 2


if __name__ == '__main__':
    raise SystemExit(main())
