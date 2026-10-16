"""Original MIT post-candidate comparison; no truth/model fitting/tuning."""
import argparse
import hashlib
import importlib.util
import json
import uuid
from pathlib import Path

HERE = Path(__file__).resolve().parent
BASE = HERE.parent / 'basalt-vio-wasm'
NAMES = ['stereo', 'mono', 'empty', 'stereo-prefix', 'stereo-future']
sha = lambda path: hashlib.sha256(path.read_bytes()).hexdigest()


def load(path):
    if not path.is_file() or path.is_symlink() or path.stat().st_size > 16 * 1024 * 1024:
        raise ValueError('aggregate-or-output-file-cap/type')
    return json.loads(path.read_text())


def ns(value):
    if not isinstance(value, str) or not value.isascii() or not value.isdecimal() or (len(value) > 1 and value[0] == '0') or not 0 <= int(value) <= 2**63 - 1:
        raise ValueError('noncanonical-exact-clock')
    return int(value)


def normalized(path):
    if not path.is_file() or path.is_symlink() or path.stat().st_size > 16 * 1024 * 1024:
        raise ValueError('output-file-cap/type')
    result = []
    for line in path.read_text().splitlines():
        if not line.strip():
            continue
        row = json.loads(line)
        for key in ['target_ns', 'consumed_imu_ns', 'emission_steady_ns', 'receipt_steady_ns', 'maximum_consumed_imu_gap_ns']:
            row[key] = ns(row[key])
        if type(row.get('revision')) is not int or row['revision'] != 0 or type(row.get('finite')) is not bool or type(row.get('synthetic_support_eligible')) is not bool:
            raise ValueError('strict-output-types')
        result.append(row)
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--node-result', required=True)
    parser.add_argument('--browser-result', required=True)
    args = parser.parse_args()
    paths = {'node': Path(args.node_result).resolve(), 'browser': Path(args.browser_result).resolve()}
    receipts = {name: load(path) for name, path in paths.items()}
    # Do not open a candidate/reference row until BOTH candidate processes ended
    # and every fixed case/control has a complete result.
    for name, receipt in receipts.items():
        if receipt.get('runtime') != name or receipt.get('status') != 'candidates-completed-awaiting-independent-comparison' or receipt.get('source_unchanged') is not True:
            raise ValueError('all-candidate-exits-required')
        if set(receipt['cases']) != set(NAMES) or any(value.get('status') != 'completed' for value in receipt['cases'].values()):
            raise ValueError('fixed-five-case-coverage')
        if set(receipt['controls']) != {'invalid-gyro-shape', 'invalid-source-valid', 'fractional-feature-id'} or any(value.get('passed') is not True for value in receipt['controls'].values()):
            raise ValueError('malformed-control-coverage')
    if receipts['node']['module_sha256'] != receipts['browser']['module_sha256'] or receipts['node']['host_sha256'] != receipts['browser']['host_sha256']:
        raise ValueError('cross-runtime-module-host-identity')
    freeze = receipts['node']['source_freeze']
    if receipts['browser']['source_freeze'] != freeze or any(sha(HERE / name) != digest for name, digest in freeze.items()):
        raise ValueError('candidate-source-changed')
    # Pin the reused comparison implementation before importing it.
    if sha(BASE / 'replay.py') != '5695c003d9b1d613f20af0ede5544bfb0a43e47b78763bb64af8c9071eb85d93':
        raise ValueError('comparison-helper-identity')
    closure_path = Path('/workspace/scratch/basalt-vio-wasm-external/build-stage2.json')
    if sha(closure_path) != '512b1dd54598607040a218ad06c4395a20b11972ba05469348fd233dcd679f48':
        raise ValueError('baseline-source-receipt-identity')
    closure = load(closure_path)['source_freeze']
    if any(sha(BASE / name) != digest for name, digest in closure.items()):
        raise ValueError('comparison-transitive-source-closure-changed')
    import sys
    sys.path.insert(0, str(BASE))
    spec = importlib.util.spec_from_file_location('baseline_parity', BASE / 'replay.py')
    base = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(base)
    out = {'passed': False, 'native_qualified_positions': 0, 'scope': 'authored persistent ABI numerical/causal parity; no physical qualification',
           'input_receipts': {name: sha(path) for name, path in paths.items()}, 'cases': {}, 'prefixes': {}}
    outputs = {}
    for runtime, receipt in receipts.items():
        outputs[runtime] = {}
        for name in NAMES:
            file = paths[runtime].parent / (name + '-output.jsonl')
            if sha(file) != receipt['cases'][name]['output_sha256']:
                raise ValueError('candidate-output-identity')
            outputs[runtime][name] = normalized(file)
    baseline_root = Path('/workspace/scratch/basalt-vio-wasm-external/cases-stage2')
    baseline_receipt_path = baseline_root.parent / 'execution-stage2.json'
    if sha(baseline_receipt_path) != '6420707de8a5a7bcf85ed9bc7f58d0acf3ef3bee9bcd10a7b87f0eb105883de8':
        raise ValueError('reference-receipt-changed')
    baseline = load(baseline_receipt_path)
    native_root = Path('/workspace/scratch/basalt-vio-incremental-external')
    native_path = native_root / 'execution-native.json'
    if sha(native_path) != '4a5b2552b06b4d0692b829632231ab27dac628197e72c24cc2e694a8db3ec606':
        raise ValueError('native-incremental-phase-identity')
    native = load(native_path)
    if native.get('selected_phase_passed') is not True or native.get('source_unchanged') is not True or native.get('native_qualified_positions') != 0:
        raise ValueError('actual-native-incremental-phase-required')
    out['native_phase_sha256'] = sha(native_path)
    for name in NAMES:
        reference_path = baseline_root / name / 'output.jsonl'
        if sha(reference_path) != baseline['cases'][name]['output_sha256']:
            raise ValueError('reference-output-identity')
        reference = base.rows(reference_path)
        native_file = native_root / native['run_id'] / 'cases/native' / name / 'output.jsonl'
        if sha(native_file) != native['cases']['native-' + name]['output_sha256'] or native['cases']['native-' + name]['input_sha256'] != baseline['cases'][name]['input_sha256']:
            raise ValueError('actual-native-output-or-input-identity')
        native_rows = base.rows(native_file)
        expected = [row['target_ns'] for row in native_rows]
        if len(expected) != (61 if name == 'stereo-prefix' else 121):
            raise ValueError('native-fixed-query-denominator')
        entry = {'node': base.compare(reference, outputs['node'][name]), 'browser': base.compare(reference, outputs['browser'][name]),
                 'node_browser': base.compare(outputs['node'][name], outputs['browser'][name]),
                 'native_node': base.compare(native_rows, outputs['node'][name]), 'native_browser': base.compare(native_rows, outputs['browser'][name]),
                 'node_coverage': base.coverage(expected, outputs['node'][name]), 'browser_coverage': base.coverage(expected, outputs['browser'][name])}
        out['cases'][name] = entry
        if name == 'empty' and any(row['synthetic_support_eligible'] for runtime in outputs.values() for row in runtime[name]):
            raise ValueError('empty-support-promotion')
    for runtime, cases in outputs.items():
        out['prefixes'][runtime] = {name: base.compare(cases['stereo'][:61], cases[name][:61], True) for name in ['stereo-prefix', 'stereo-future']}
    out['passed'] = all(check['passed'] for entry in out['cases'].values() for check in entry.values()) and all(check['passed'] for entry in out['prefixes'].values() for check in entry.values())
    out['finite_states_per_runtime'] = {runtime: sum(row['finite'] for rows in cases.values() for row in rows) for runtime, cases in outputs.items()}
    # Save aggregates separately; never rewrite candidate evidence or raw rows.
    destination = COMPARISON_RECEIPT
    destination.write_text(json.dumps(out, indent=2) + '\n')
    print(json.dumps(out))
    return 0 if out['passed'] else 2


if __name__ == '__main__':
    root = Path('/workspace/scratch/basalt-vio-reactor-external')
    if any(path.is_symlink() for path in [root, *root.parents]):
        raise ValueError('external-symlink-ancestor')
    folder = root / 'comparisons'
    folder.mkdir(parents=True, exist_ok=True)
    COMPARISON_RECEIPT = folder / (str(uuid.uuid4()) + '.json')
    COMPARISON_RECEIPT.write_text(json.dumps({'status': 'pending', 'passed': False, 'fixed_cases': 5, 'expected_queries_per_runtime': 545}) + '\n')
    try:
        code = main()
    except BaseException as error:
        COMPARISON_RECEIPT.write_text(json.dumps({'status': 'failed', 'passed': False, 'error': str(error), 'fixed_cases': 5, 'expected_queries_per_runtime': 545}) + '\n')
        raise
    raise SystemExit(code)
