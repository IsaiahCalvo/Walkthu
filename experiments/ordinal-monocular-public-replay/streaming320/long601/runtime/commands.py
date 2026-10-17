# SPDX-License-Identifier: MIT
"""Fixed real streaming320905. Existing evidence only; no GT/seed/reseed authority."""
import hashlib
import json
import os
from pathlib import Path
import sys

H = Path(__file__).resolve().parents[1]
R = H / 'runtime'
C = H.parent / 'checks/results/actual-v1'
BASE_SHA = None  # Exact immutable base SHA is independently pinned in runtime/plan.json.
CONTROL_SHA = '29524e0ba57a213972be914952f93a7836281fcb894e0b117f1f9e139aaa5d09'
sys.path.insert(0, str(H.parent))
from admission import qualify as qualify_existing_evidence

def sha(body):
    return hashlib.sha256(body).hexdigest()

def write_new(path, value):
    body = (json.dumps(value, indent=2, sort_keys=True) + '\n').encode()
    with path.open('xb') as stream:
        stream.write(body)
        stream.flush()
        os.fsync(stream.fileno())
    return {'path': str(path), 'bytes': len(body), 'sha256': sha(body)}

def pin(path):
    body = path.read_bytes()
    return {'path': str(path), 'bytes': len(body), 'sha256': sha(body)}

def validate():
    value = qualify_existing_evidence()
    receipt = json.loads((C / 'receipt.json').read_text())
    counts = json.loads((C / 'actual-counts.json').read_text())
    tool = json.loads((C / 'tool-observation.json').read_text())
    caller = json.loads((C / 'caller-result.json').read_text())
    post = json.loads((C / 'post-write-observation.json').read_text())
    assert receipt['schema'] == 'provided-public320-streaming-binding12-owned/v1'
    assert receipt['status'] == 'passed' and receipt['source_plan_sha256'] == CONTROL_SHA
    assert receipt['source_pre_post_held'] and receipt['source_final_held']
    assert receipt['remaining_owned'] == [] and receipt['group_absence'] and all(receipt['group_absence'].values())
    assert len(receipt['phases']) == 3 and all(p['exit_code'] == 0 for p in receipt['phases'])
    assert counts['counts'] == {'tests': 12, 'pass': 12, 'fail': 0, 'cancelled': 0, 'skipped': 0, 'todo': 0}
    assert tool['actual_tool_exit'] == 0 and tool['actual_controls'] == 12
    assert tool['saved_complete_observer_hash_and_AST_verified_immediately_before_execute']
    assert caller['actual_inner_command_exit'] == 0 and caller['actual_outer_monotonic_s'] < 120
    assert caller['original_outer_identity_absent'] and caller['outer_group_absent'] and not caller['pid_reused']
    assert post['status'] == 'passed' and post['observation']['remaining_owned'] == []
    for sample in [receipt['initial_resources'], receipt['final_resources'], post['observation']['resources']]:
        assert all(sample[k] == 0 for k in ['oom', 'oom_kill', 'oom_group_kill'])
    return {'inherited_evidence': value, 'actual_binding12': True,
            'actual_binding_plan_sha256': CONTROL_SHA, 'no_new_reference_execution': True}

def materialized(base):
    evidence = validate()
    controls = json.loads((R / 'plan.json').read_text())['new_source7_completed_proof']
    assert controls is not None, 'new-source-controls7-actual-proof-missing-runtime-held'
    proof_raw = Path(controls['path']).read_bytes()
    assert len(proof_raw) == controls['bytes'] and sha(proof_raw) == controls['sha256']
    proof = json.loads(proof_raw)
    assert proof['schema'] == 'provided-streaming320-long601-source7-completed/v1'
    assert proof['status'] == 'passed' and proof['actual_tool_exit'] == 0
    assert proof['tests'] == 7 and proof['pass'] == 7 and proof['fail'] == 0 and proof['skip'] == 0
    assert proof['source_pre_post_final_held'] and proof['remaining_owned'] == []
    previous = json.loads((H / 'baseline-input-seals.json').read_text())
    receipt = json.loads(Path(previous['receipt']['path']).read_text())
    tool = json.loads(Path(previous['tool']['path']).read_text())
    assert receipt['status'] == 'passed' and receipt['source_pre_post_held'] and receipt['source_final_held']
    assert receipt['source_plan_sha256'] == '929825ba38fa357e3e261030935d3cbb981dfd3923f568ca72b0f596cbf3ba28'
    assert receipt['remaining_owned'] == [] and all(receipt['group_absence'].values())
    assert tool['actual_tool_exit'] == 0 and tool['actual_outer_monotonic_s'] < 180
    assert tool['poses'] == 0 and tool['internal_accepted_seeds'] == 0
    result = dict(base)
    result['runtime_admission'] = {'protocol': 'provided-streaming320905-research-runtime/v1',
                                   'actual_binding12_tool': pin(C / 'tool-observation.json'),
                                   'base_source_plan_sha256': sha((H / 'plan.json').read_bytes()),
                                   'external_root_execution_lease_required': True,
                                   'JSON_is_execution_authorization': False}
    result['streaming_backend_admission'] = {'protocol': 'provided-streaming320-source-only-admission/v1',
                                             'derivation': pin(H / 'derivation.json'),
                                             'evidence': evidence, 'physical_or_native_qualified': False}
    result['prerequisites'] = {'existing_sealed_evidence': evidence,
                              'current_binding12_tool': pin(C / 'tool-observation.json'),
                              'source_derivation': pin(H / 'derivation.json')}
    assert {key for key in set(base) | set(result) if base.get(key) != result.get(key)} == {'runtime_admission', 'streaming_backend_admission', 'prerequisites'}
    return result

def counted(out):
    summary = json.loads((out / 'summary.json').read_text())
    assert summary['status'] == 'worker-complete-not-whole-proof' and summary['transactions'] == 905 and summary['causalPrefix']
    expected = {'empty': 1, 'frozen': 2, 'prefix': 301, 'nominal': 601}
    assert {c['name']: c['transactions'] for c in summary['cases']} == expected
    source_frames = json.loads((H / 'plan.json').read_text())['frames']
    safe = []
    for case in summary['cases']:
        name = case['name']
        assert case['producerExit'] == {'code': 0, 'signal': None} and case['stderrBytes'] == 0
        assert len(case['rowsSha256']) == len(case['normalizedRowsSha256']) == expected[name]
        phases = {}; reasons = {}; features = {}; bootstrap_reasons = {}; maintenance = {}; frontend_states = {}; at_least24 = 0
        pose_count = 0; fulfilled_current = 0; previous_accepted = 0; previous_pnp = 0; first_terminal = None
        first_seed = None; first_pose = None; last_pose = None; maximum_landmarks = 0; maximum_pending = 0
        with (out / (name + '.jsonl')).open('rb') as stream:
            for ordinal, line in enumerate(stream):
                assert sha(line) == case['rowsSha256'][ordinal]
                row = json.loads(line)
                current = row['input']; output = row['output']; source = row['providedSource']
                assert source['sourceIndex'] == ordinal and source['sourceNs'] == source_frames[ordinal]['sourceNs']
                assert current['features'] == row['localPort']['features'] and current['readOrdinal'] == ordinal
                assert current['requestSequence'] == ordinal + 1 and current['rawCaptureTimestampNs'] is None
                assert current['captureClock'] is None and current['nativeFrameId'] is None
                phase = output['phase']; reason = output['reason']; n = len(current['features'])
                phases[phase] = phases.get(phase, 0) + 1; reasons[reason] = reasons.get(reason, 0) + 1
                features[str(n)] = features.get(str(n), 0) + 1
                state = row['localPort']['state']; frontend_states[state] = frontend_states.get(state, 0) + 1
                at_least24 += int(n >= 24)
                if phase == 'waiting': bootstrap_reasons[reason] = bootstrap_reasons.get(reason, 0) + 1
                assert output['receivedCalls'] == ordinal + 1
                assert output['acceptedRequests'] - previous_accepted in [0, 1]
                assert output['actualPnPCalls'] - previous_pnp in [0, 1]
                previous_accepted = output['acceptedRequests']; previous_pnp = output['actualPnPCalls']
                if output['sourceCurrent'] is not None:
                    fulfilled_current += 1
                    assert output['sourceCurrent']['readOrdinal'] == ordinal and output['sourceCurrent']['requestId'] == current['requestId']
                    for key in ['epoch', 'ownerEpoch', 'imageFrameId', 'pixelTransformId', 'processingImplementationSha256', 'modelKey']:
                        assert output['sourceCurrent'][key] == current[key]
                last = output['lastConsumedSource']
                if last is not None:
                    assert last['readOrdinal'] <= ordinal and last['requestSequence'] == last['readOrdinal'] + 1
                    assert output['consumed']['lastReadOrdinal'] == last['readOrdinal']
                assert output['consumed']['acceptedRequests'] == output['acceptedRequests']
                assert output['metricScale'] is None and output['physicalUp'] is None and output['walkingHeadingRad'] is None
                if first_terminal is None and phase in ['lost', 'failed', 'retired']:
                    first_terminal = {'readOrdinal': ordinal, 'phase': phase, 'reason': reason}
                if output['seed'] is not None and first_seed is None:
                    first_seed = {'readOrdinal': ordinal, 'anchorReadOrdinal': output['seed']['anchorReadOrdinal'], 'landmarks': output['seed']['landmarks']}
                if output['pose'] is not None:
                    pose_count += 1; last_pose = ordinal
                    if first_pose is None: first_pose = ordinal
                    assert output['pose']['effectiveReadOrdinal'] == ordinal and output['pose']['effectiveRequestId'] == current['requestId']
                    assert output['pose']['scale'] == 'unit-baseline-gauge-not-metres'
                maximum_landmarks = max(maximum_landmarks, output['landmarks'])
                maximum_pending = max(maximum_pending, output['pendingLandmarks'])
                if 'mapMaintenance' in output:
                    m = output['mapMaintenance']; assert m['insertionAfterCurrentPnP'] and m['automaticReseed'] is False
                    for key in ['inserted', 'duplicateWorldCandidates', 'checkedPending', 'createdPending']:
                        maintenance[key] = maintenance.get(key, 0) + m[key]
            assert ordinal + 1 == expected[name]
        assert phases == case['phases'] and reasons == case['reasons'] and pose_count == case['poses']
        if name in ['empty', 'frozen']:
            assert pose_count == 0 and first_seed is None and previous_pnp == 0 and features == {'0': expected[name]}
        snapshot = case['snapshot']
        assert snapshot['acceptedRequests'] == previous_accepted and snapshot['actualPnPCalls'] == previous_pnp
        assert fulfilled_current == previous_accepted
        safe.append({'name': name, 'transactions': expected[name], 'phases': phases, 'reasons': reasons,
                     'inputFeatureCountHistogram': features, 'frontendStateHistogram': frontend_states,
                     'currentInputAtLeast24Count': at_least24, 'waitingBootstrapReasons': bootstrap_reasons,
                     'acceptedSeed': first_seed, 'poses': pose_count, 'firstPoseReadOrdinal': first_pose,
                     'lastPoseReadOrdinal': last_pose, 'firstTerminal': first_terminal,
                     'actualPnPCalls': previous_pnp, 'successfulPnPFrames': snapshot['successfulPnPFrames'],
                     'actualBootstrapSolverCalls': None, 'bootstrapSolverCallTelemetry': 'not emitted by this unchanged tracker; not inferred from reasons',
                     'acceptedRequests': previous_accepted, 'currentOutputSourceJoins': fulfilled_current,
                     'lastConsumedReadOrdinal': snapshot['lastConsumedSource']['readOrdinal'] if snapshot['lastConsumedSource'] else None,
                     'maxLandmarks': maximum_landmarks, 'maxPendingLandmarks': maximum_pending,
                     'insertedLandmarks': snapshot['insertedLandmarks'], 'prunedAbsentLandmarks': snapshot['prunedAbsentLandmarks'],
                     'mapMaintenanceTotals': maintenance, 'old185_full_record_equality_requires_separate_sealed_comparison': True,
                     'producerExit': case['producerExit'], 'producerStderrBytes': case['stderrBytes']})
    nominal = next(c for c in summary['cases'] if c['name'] == 'nominal')
    prefix = next(c for c in summary['cases'] if c['name'] == 'prefix')
    assert nominal['normalizedRowsSha256'][:301] == prefix['normalizedRowsSha256']
    write_new(out / 'actual905-counts.json', {'schema': 'provided-streaming320-real905-safe-counts/v1',
              'transactions': 905, 'cases': safe, 'causalPrefix301': True,
              'old185_full_record_equality_requires_separate_sealed_comparison': True, 'GT_read': False,
              'physical_Expo_native_metric_up_heading_qualified': False,
              'perFrameProcessingLatency': None,
              'latencyScope': 'unchanged driver has no per-frame timing; supervisor phase wall is producer+tracker+geometry+durable ACK, not pure solver latency'})
    print(json.dumps({'all905_sealed_counts': True, 'raw_vectors_or_poses_printed': False}), flush=True)

def main():
    mode = sys.argv[1]; out = Path(sys.argv[2])
    raw = (H / 'plan.json').read_bytes()
    runtime = json.loads((R / 'plan.json').read_text())
    assert sha(raw) == runtime['base_plan_sha256']
    base = json.loads(raw)
    if mode == 'admission':
        result = materialized(base)
        item = write_new(out / 'runtime-input-plan.json', result)
        write_new(out / 'validated-prerequisites.json', {'schema': 'provided-streaming320905-prerequisites/v1',
                  'base_plan_sha256': sha(raw), 'derived_plan': item,
                  'only_changed_fields': ['prerequisites', 'runtime_admission', 'streaming_backend_admission'],
                  'root_execution_lease_is_external': True, 'actual_binding12': True})
        print('genuine-streaming-source-and-binding12-admitted-for-external-lease', flush=True)
        return
    if mode == 'replay':
        derived_raw = (out / 'runtime-input-plan.json').read_bytes()
        assert json.loads(derived_raw) == materialized(base)
        remove = {'NODE_OPTIONS', 'NODE_PATH', 'NODE_REPL_EXTERNAL_MODULE', 'PYTHONPATH', 'PYTHONHOME', 'LD_PRELOAD', 'LD_AUDIT'}
        env = {k: v for k, v in os.environ.items() if k not in remove}
        env.update(NODE_DISABLE_COMPILE_CACHE='1', NODE_COMPILE_CACHE=str(out / 'node-cache'),
                   PYTHONDONTWRITEBYTECODE='1', PYTHONPYCACHEPREFIX=str(out / 'python-cache'),
                   OPENBLAS_NUM_THREADS='1', OMP_NUM_THREADS='1', MKL_NUM_THREADS='1', NUMEXPR_NUM_THREADS='1', OPENCV_FOR_THREADS_NUM='1')
        node = base['tools']['node']['path']
        os.execve(node, [node, '--max-old-space-size=192', str(H / 'driver.mjs'),
                        str(out / 'runtime-input-plan.json'), sha(derived_raw), str(out)], env)
    if mode != 'denominators': raise ValueError('fixed-real905-action')
    counted(out)

if __name__ == '__main__':
    main()
