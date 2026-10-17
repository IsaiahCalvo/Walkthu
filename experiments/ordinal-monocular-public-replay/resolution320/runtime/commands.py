"""MIT. Exact public320 frontend-only actions. No bootstrap or PnP import."""
import hashlib
import json
import os
import pathlib
import sys

H = pathlib.Path(__file__).resolve().parents[1]
C = H / 'controls/results/actual-v1'
BASE = H / 'plan.json'
BASE_SHA = '5bfcf55a59ef46528245c81dd2061cbefef4c9c5668b20e78e017f01deed6826'
CONTROL_SHA = 'f4736b245612cf703d9f734d5e80a3f72cc8fb868809a362d1d30b8abcd90924'
NODE = '/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node'

def sha(body):
    return hashlib.sha256(body).hexdigest()

def write_new(path, value):
    body = (json.dumps(value, indent=2, sort_keys=True) + '\n').encode()
    with path.open('xb') as stream:
        stream.write(body)
        stream.flush()
        os.fsync(stream.fileno())
    return sha(body)

def admit_controls():
    receipt = json.loads((C / 'receipt.json').read_text())
    counts = json.loads((C / 'actual-counts.json').read_text())
    tool = json.loads((C / 'tool-observation.json').read_text())
    caller = json.loads((C / 'caller-result.json').read_text())
    post = json.loads((C / 'post-write-observation.json').read_text())
    assert receipt['status'] == 'passed'
    assert receipt['source_plan_sha256'] == CONTROL_SHA
    assert receipt['source_pre_post_held'] and receipt['source_final_held']
    assert receipt['remaining_owned'] == [] and all(receipt['group_absence'].values())
    assert len(receipt['phases']) == 4 and all(p['exit_code'] == 0 for p in receipt['phases'])
    assert counts['total'] == 18 and counts['authored_projection'] == 4 and counts['inverse'] == 1
    assert counts['node'] == {'tests': 13, 'pass': 13, 'fail': 0, 'cancelled': 0, 'skipped': 0, 'todo': 0}
    assert tool['actual_tool_exit'] == 0 and tool['authored_tests_passed'] == 18
    assert caller['actual_inner_command_exit'] == 0 and caller['actual_outer_monotonic_s'] < 120
    assert caller['original_outer_identity_absent'] and caller['outer_group_absent'] and not caller['pid_reused']
    assert post['status'] == 'passed' and post['observation']['remaining_owned'] == []
    assert all(post['observation']['group_absence'].values())
    for stage in [receipt['initial_resources'], receipt['final_resources'], post['observation']['resources']]:
        assert all(stage[k] == 0 for k in ['oom', 'oom_kill', 'oom_group_kill'])
    return {'actual18_controls': True, 'actual_tool_exit': 0, 'source_pre_post_held': True,
            'known_outer_and_inner_groups_absent': True, 'saved_preexecution_observer_AST_witness': None,
            'scope': 'authored controls only; no provided-image or streaming/pose qualification'}

def main():
    mode = sys.argv[1]
    out = pathlib.Path(sys.argv[2])
    base_raw = BASE.read_bytes()
    assert sha(base_raw) == BASE_SHA
    base = json.loads(base_raw)
    if mode == 'admission':
        witness = admit_controls()
        assert base['frontend_runtime_admission'] is None and base['streaming_backend_admission'] is None
        derived = dict(base)
        derived['frontend_runtime_admission'] = {
            'protocol': 'public320-current-tracker-frontend-only-admission/v1',
            'control_plan_sha256': CONTROL_SHA, 'control_witness': witness,
            'external_root_execution_lease_required': True, 'root_execution_lease_asserted_in_JSON': None,
            'no_bootstrap_PnP_or_pose_entrypoint': True}
        changed = {key for key in set(base) | set(derived) if base.get(key) != derived.get(key)}
        assert changed == {'frontend_runtime_admission'}
        derived_sha = write_new(out / 'runtime-input-plan.json', derived)
        write_new(out / 'validated-prerequisites.json', {
            'schema': 'ordinal-public320-frontend-prerequisites/v1', 'base_plan_sha256': BASE_SHA,
            'derived_input_plan_sha256': derived_sha, 'changed_fields': sorted(changed),
            'controls': witness, 'transactions': 185, 'streaming_backend_admission': None})
        print(json.dumps({'actual18_admitted': True, 'frontend_runtime_lease_is_external': True}), flush=True)
        return
    if mode == 'replay':
        admit_controls()
        derived_raw = (out / 'runtime-input-plan.json').read_bytes()
        derived = json.loads(derived_raw)
        assert derived['frontend_runtime_admission'] is not None and derived['streaming_backend_admission'] is None
        assert {key for key in set(base) | set(derived) if base.get(key) != derived.get(key)} == {'frontend_runtime_admission'}
        remove = {'NODE_OPTIONS', 'NODE_PATH', 'NODE_REPL_EXTERNAL_MODULE', 'PYTHONPATH', 'PYTHONHOME', 'LD_PRELOAD', 'LD_AUDIT'}
        env = {key: value for key, value in os.environ.items() if key not in remove}
        env.update(NODE_DISABLE_COMPILE_CACHE='1', NODE_COMPILE_CACHE=str(out / 'node-cache'),
                   PYTHONDONTWRITEBYTECODE='1', PYTHONPYCACHEPREFIX=str(out / 'python-cache'),
                   OMP_NUM_THREADS='1', OPENBLAS_NUM_THREADS='1', MKL_NUM_THREADS='1',
                   NUMEXPR_NUM_THREADS='1', OPENCV_FOR_THREADS_NUM='1')
        os.execve(NODE, [NODE, '--max-old-space-size=192', str(H / 'frontend-driver.mjs'),
                        str(out / 'runtime-input-plan.json'), sha(derived_raw), str(out)], env)
    if mode != 'denominators':
        raise ValueError('fixed-frontend-only-action')
    summary = json.loads((out / 'summary.json').read_text())
    assert summary['status'] == 'frontend-worker-complete-not-whole-proof'
    assert summary['transactions'] == 185 and summary['causalPrefix'] is True
    assert summary['bootstrap_or_PnP_or_pose_executed'] is False
    expected = {'empty': 1, 'frozen': 2, 'prefix': 61, 'nominal': 121}
    assert len(summary['cases']) == len(expected)
    safe = []
    for case in summary['cases']:
        count = expected.pop(case['name'])
        assert case['transactions'] == count and len(case['rowsSha256']) == count
        assert len(case['normalizedRowsSha256']) == count
        assert case['producerExit'] == {'code': 0, 'signal': None} and case['stderrBytes'] == 0
        assert sum(case['featureCountHistogram'].values()) == count
        assert sum(case['portStates'].values()) == count and sum(case['frontendReasons'].values()) == count
        if case['name'] in ['empty', 'frozen']:
            assert case['featureCountHistogram'] == {'0': count}
        lines = (out / (case['name'] + '.jsonl')).read_bytes().splitlines(keepends=True)
        assert len(lines) == count
        for line, expected_sha in zip(lines, case['rowsSha256']):
            assert sha(line) == expected_sha
        safe.append({key: value for key, value in case.items() if key not in ['rowsSha256', 'normalizedRowsSha256']})
    assert not expected
    nominal = next(c for c in summary['cases'] if c['name'] == 'nominal')
    prefix = next(c for c in summary['cases'] if c['name'] == 'prefix')
    assert nominal['normalizedRowsSha256'][:61] == prefix['normalizedRowsSha256']
    write_new(out / 'actual185-counts.json', {
        'schema': 'ordinal-public320-current-frontend185-denominators/v1', 'transactions': 185,
        'cases': safe, 'causal_prefix61': True, 'bootstrap_PnP_pose_or_GT_executed': False,
        'provided_image_decode_DS_remap_tracker_adapter_and_port_executed': True,
        'physical_Expo_or_native_capture_qualified': False})
    print(json.dumps({'actual185_frontend_denominators': True, 'no_pose_API': True}), flush=True)

if __name__ == '__main__':
    main()
