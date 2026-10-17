"""MIT. Freeze copied sources and safe metadata only; no image/CV/NumPy/solver imports."""
import hashlib
import json
import pathlib

H = pathlib.Path(__file__).resolve().parent
OLD = H.parent
FRONT = OLD / 'resolution320'
sha = lambda body: hashlib.sha256(body).hexdigest()

def pin(path):
    path = pathlib.Path(path)
    body = path.read_bytes()
    return {'path': str(path), 'realpath': str(path.resolve()), 'bytes': len(body), 'sha256': sha(body)}

def load(path):
    return json.loads(pathlib.Path(path).read_text())

def copied_plan_pins(path):
    plan = load(path)
    return {name[name.index('/experiments/') + 1:]: value for name, value in plan['pins'].items() if '/experiments/' in name}

base_raw = (FRONT / 'plan.json').read_bytes()
assert sha(base_raw) == '5bfcf55a59ef46528245c81dd2061cbefef4c9c5668b20e78e017f01deed6826'
base = json.loads(base_raw)
derivation = load(H / 'derivation.json')
assert derivation['backend_files'] == 26 and len(derivation['files']) == 30
source28 = copied_plan_pins(H / 'prerequisites/streaming28/plan.json')
source53 = copied_plan_pins(H / 'prerequisites/streaming53/plan.json')
source34 = copied_plan_pins(H / 'prerequisites/current34/plan.json')
joins = {'actual28_runtime': 0, 'actual53_overlap': 0, 'actual34_overlap': 0}
for file in derivation['files']:
    body = (H / file['path']).read_bytes()
    assert sha(body) == file['derived_sha256']
    text = body.decode()
    for edit in reversed(file['edits']):
        assert text.count(edit['after']) == edit['count']
        text = text.replace(edit['after'], edit['before'])
    assert sha(text.encode()) == file['original_sha256']
    source = file.get('original_git_path')
    if file['path'].startswith('backend/') and file['path'].endswith(('.mjs', '.cjs')):
        assert source28[source]['sha256'] == file['original_sha256']
        joins['actual28_runtime'] += 1
        for key, pins in [('actual53_overlap', source53), ('actual34_overlap', source34)]:
            if source in pins:
                assert pins[source]['sha256'] == file['original_sha256']
                joins[key] += 1
assert joins['actual28_runtime'] == 14
p28 = load(H / 'prerequisites/streaming28/summary.json')
p53 = load(H / 'prerequisites/streaming53/summary.json')
p34 = load(H / 'prerequisites/current34/summary.json')
p42 = load(H / 'prerequisites/initializer42/worker.json')
t42 = load(H / 'prerequisites/initializer42/tool.json')
for value, count in [(p28, 28), (p53, 53), (p34, 34)]:
    assert value['actual_tool_exit'] == 0 and value['actual_counts']['pass'] == count
    assert value['actual_counts']['tests'] == count and value['actual_counts']['fail'] == 0 and value['actual_counts']['skipped'] == 0
    assert value['source_pre_held'] and value['source_post_held']
assert p42['actual_test_exit'] == 0 and p42['authored_tests'] == 42 and p42['observed_TAP_counts']['pass'] == 42
assert p42['observed_TAP_counts']['fail'] == 0 and p42['observed_TAP_counts']['skipped'] == 0
assert p42['source_pre_held'] and p42['source_post_held'] and t42['actual_tool_exit'] == 0
reference = load(H / 'prerequisites/independent11/completed-proof.json')
assert reference['role'] == 'fixed-map-PnP-reference-v2'
assert reference['schema'] == 'walkthu-root-reviewed-ordinal-completed-proof/v1'
reference_metadata = []
for name in ['tool', 'worker', 'runner_plan', 'owner']:
    original = reference['files'][name]
    current = pin(original['path'])
    assert current['bytes'] == original['bytes'] and current['sha256'] == original['sha256']
    reference_metadata.append(current)
worker11 = load(reference['files']['worker']['path'])
tool11 = load(reference['files']['tool']['path'])
assert worker11['status'] == 'passed' and worker11['child_exit'] == 0
assert tool11['actual_tool_exit'] == 0
controls = FRONT / 'controls/results/actual-v1'
frontend = FRONT / 'runtime/results/actual-v1'
c18 = load(controls / 'actual-counts.json')
t18 = load(controls / 'tool-observation.json')
r18 = load(controls / 'receipt.json')
f185 = load(frontend / 'actual185-counts.json')
t185 = load(frontend / 'tool-observation.json')
assert c18['total'] == 18 and t18['actual_tool_exit'] == 0 and r18['source_pre_post_held'] and r18['source_final_held']
assert f185['transactions'] == 185 and f185['causal_prefix61'] and t185['actual_tool_exit'] == 0 and t185['source_pre_post_held'] and t185['source_final_held']
selected = list(base['source_inputs']) + [pin(FRONT / 'plan.json')]
selected += reference_metadata
for path in sorted(H.rglob('*')):
    if path.is_file() and path not in [H / 'plan.json', H / 'processing.json'] and not path.is_relative_to(H / 'checks') and 'results' not in path.parts and '__pycache__' not in path.parts:
        selected.append(pin(path))
for name in ['actual-counts.json', 'tool-observation.json', 'receipt.json']:
    selected.append(pin(controls / name))
for name in ['actual185-counts.json', 'tool-observation.json', 'receipt.json', 'external-inventory.json']:
    selected.append(pin(frontend / name))
selected = list({item['path']: item for item in selected}.values())
processing = {'schema': 'provided-public320-streaming-camera-pipeline/v1',
              'byte_exact_pixel_transform_processing_sha256': base['processing_sha256'],
              'calibration_sha256': base['calibration']['sha256'], 'virtual_K': base['virtual_K'],
              'pixel_transform_id': base['pixel_transform_id'],
              'canonical_tracker_unchanged': True, 'replenishment': False,
              'backend_protocol': 'walkthu-causal-streaming-camera-map/v1',
              'monotonic_contract': 'monotonic-mint/v1', 'actual_source_joins': joins,
              'derivation_sha256': pin(H / 'derivation.json')['sha256'], 'sources': selected,
              'physical_or_phone_authority': False}
processing_body = (json.dumps(processing, sort_keys=True, separators=(',', ':')) + '\n').encode()
(H / 'processing.json').write_text(json.dumps(processing, indent=2, sort_keys=True) + '\n')
plan = {**base, 'schema': 'ordinal-provided-public320-streaming-replay-plan/v1',
        'source_inputs': selected + [pin(H / 'processing.json')], 'processing_sha256': sha(processing_body),
        'public_backend_path': str(H / 'backend/ordinal-monocular-streaming-tracking/tracker.mjs'),
        'driver_path': str(H / 'driver.mjs'), 'adapter_path': str(H / 'adapter.mjs'),
        'runtime_admission': None, 'frontend_runtime_admission': None,
        'streaming_backend_admission': None, 'future_backend_binding_controls': {'total': 12, 'status': 'UNRUN'},
        'prerequisites': {'actual53': pin(H / 'prerequisites/streaming53/summary.json'),
                          'actual42_worker': pin(H / 'prerequisites/initializer42/worker.json'),
                          'actual42_tool': pin(H / 'prerequisites/initializer42/tool.json'),
                          'actual34': pin(H / 'prerequisites/current34/summary.json'),
                          'independent11': pin(H / 'prerequisites/independent11/completed-proof.json'),
                          'actual28': pin(H / 'prerequisites/streaming28/summary.json'),
                          'actual18': pin(controls / 'tool-observation.json'),
                          'actual320_frontend185': pin(frontend / 'tool-observation.json'),
                          'current_streaming_binding12': None, 'root_reviewed_runtime_supervisor': None, 'root_execution_lease': None},
        'owner_policy': {'protocol': 'walkthu-streaming-monotonic-ordinal-owner/v1', 'featureLineageContract': 'monotonic-mint/v1'},
        'copied_streaming_policy': {'maxAcceptedFrames': 4096, 'maxReceivedCalls': 8192, 'preauthorityWindow': 64, 'maxSolverCallsPerCurrent': 1, 'automaticReseed': False},
        'old_fixed16_128_and_original185_changed': False,
        'public320_input_counts_are_not_geometric_pose_qualification': True,
        'future_resource_proposal': {**base['future_resource_proposal'], 'physical_estimate_bytes': 1073741824, 'owned_sampled_rss_bytes': 805306368}}
for key in ['frames', 'cases', 'calibration', 'camera_csv', 'virtual_K', 'pixel_transform_id', 'producer_path', 'local_port_path', 'tracker_path', 'observation_adapter_path']:
    assert plan[key] == base[key]
body = (json.dumps(plan, indent=2, sort_keys=True) + '\n').encode()
(H / 'plan.json').write_bytes(body)
print(json.dumps({'plan_sha256': sha(body), 'processing_sha256': plan['processing_sha256'],
                  'sources': len(plan['source_inputs']), 'backend_source_joins': joins,
                  'binding_controls_UNRUN': 12, 'public_images_or_numeric_solver_executed': False}))
