"""MIT. Post-seal eligibility adapter; fixed rigid scoring math remains unchanged."""
import importlib.util
import json
from pathlib import Path

MATH_PATH = Path(__file__).resolve().parents[1] / 'public-device-translation-score' / 'assess.py'
EXTENT_PATH = Path(__file__).resolve().parents[1] / 'iteration-translation-score' / 'score.py'
def module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    value = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value)
    return value
math = module('rolling_fixed_rigid_math', MATH_PATH)
extent = module('rolling_fixed_extent_math', EXTENT_PATH)
MODULE_SHA = '659bc07edfef93fc786cd1c6314c1374b0053ae24c8fc8f88aaf70b23b63e701'
SCOPE = ('sourceClock', 'clockEpoch', 'frameEpoch', 'worldEpoch', 'profileId', 'profileRestartKey', 'reactorHandle', 'observerInstanceEpoch')

def load_rows(path, queries):
    path = Path(path)
    if path.is_symlink() or not path.is_file() or path.stat().st_size > 8*1024*1024:
        raise ValueError('bounded regular sealed rows')
    rows = []
    with path.open() as stream:
        for line in stream:
            if len(line.encode()) > 1024*1024 or len(rows) >= queries:
                raise ValueError('bounded complete rows')
            rows.append(json.loads(line, parse_constant=lambda _: (_ for _ in ()).throw(ValueError('nonfinite JSON'))))
    if len(rows) != queries:
        raise ValueError('complete query denominator required')
    return rows

def candidate(c, output, source, owner):
    if c['qualification'] != 'conditional' or c['nativeQualified'] is not False or c['artifactSha256'] != MODULE_SHA:
        raise ValueError('conditional artifact integrity')
    if c['targetNs'] != source or output['target_ns'] != source:
        raise ValueError('exact candidate target')
    for a,b in [('consumedImuNs','consumed_imu_ns'), ('emissionSteadyNs','emission_steady_ns'), ('receiptSteadyNs','receipt_steady_ns')]:
        if c[a] != output[b]:
            raise ValueError('exact source watermark/provenance')
        math.ns(c[a])
    if any(c[k] is not None for k in ('physicalUp','reportedErrorM','walkingHeading','physicalFloor')):
        raise ValueError('physical qualification forbidden')
    if output['native_qualified_position'] is not False or output['finite'] is not True or type(output['revision']) is not int or output['revision'] != 0 or output['frame'] != 'Basalt-local-world-from-IMU-body-T_world_imu' or output['units'] != 'm' or output['source_support_observer']['metadata_complete'] is not True:
        raise ValueError('original IMU pose integrity')
    p = [c[k] for k in ('xM','yM','upM')]
    if p != output['position'] or c['quaternionWxyz'] != output['quaternion_wxyz']:
        raise ValueError('leaf must equal original source pose')
    scope = tuple(c[k] for k in SCOPE)
    if owner is not None and owner != scope:
        raise ValueError('mixed clock/frame/world/profile/instance')
    for key in SCOPE:
        if key == 'reactorHandle':
            if type(c[key]) is not int or c[key] < 1:
                raise ValueError('exact positive reactor identity')
        elif type(c[key]) is not str or not 1 <= len(c[key]) <= 16384:
            raise ValueError('bounded scope identity')
    if c['sourceClock'] != 'TUMVI-author-common-nanoseconds' or c['clockEpoch'] != 'room1-author-export-1' or c['sourceClock'] != output['source_clock'] or c['clockEpoch'] != output['clock_epoch'] or c['frameEpoch'] != output['frame_epoch']:
        raise ValueError('source scope integrity')
    return scope, math.vector(p,3), math.quaternion(c['quaternionWxyz'])

def parse_rows(rows, rule, originals=None):
    timeline, estimates, states, owner = [], [], {}, None
    if len(rows) != rule['queries'] or originals is not None and len(originals) != len(rows):
        raise ValueError('complete fixed timeline required')
    for index,row in enumerate(rows):
        if originals is None:
            actual_index, source, provider, output = row['input']['source_camera_index'], row['input']['source_ns'], row['provider'], row['output']
        else:
            actual_index, source, provider = row['index'], row['sourceNs'], row['result']
            original = originals[index]
            if type(original['input']['source_camera_index']) is not int or original['input']['source_camera_index'] != index or original['input']['source_ns'] != source:
                raise ValueError('rolling exact same-index original context')
            output = original['output']
        if type(actual_index) is not int or actual_index != index:
            raise ValueError('exact index order')
        target = math.ns(source)
        if timeline and target <= timeline[-1]:
            raise ValueError('strict source clock order')
        timeline.append(target)
        if provider['nativeQualified'] is not False or provider['physicalAccuracy'] is not None:
            raise ValueError('unqualified provider required')
        expected = rule['first_candidate'] <= index <= rule['last_candidate']
        state = 'conditional' if expected else 'waiting' if index < rule['first_candidate'] else 'lost'
        if provider['state'] != state or (provider['candidate'] is not None) != expected:
            raise ValueError('sealed eligibility/state mismatch')
        states[state] = states.get(state,0)+1
        if expected:
            owner, position, quaternion = candidate(provider['candidate'],output,source,owner)
            estimates.append({'t_ns':target,'index':index,'position':position,'quaternion':quaternion})
    return estimates,timeline,states

def assess_case(parsed, truth):
    estimates,timeline,states = parsed
    result = math.assess(estimates,truth)
    result['all201_reference_extent'] = extent.full_reference_extent(timeline,truth)
    result['all201_denominator'] = {'queries':len(timeline),'conditional_candidates':len(estimates),'waiting_unknown':states.get('waiting',0),'lost_unknown':states.get('lost',0),'candidate_fraction':len(estimates)/len(timeline),'scored_fraction':result['scored_queries']/len(timeline)}
    result['candidate_indices'] = {'first':estimates[0]['index'] if estimates else None,'last':estimates[-1]['index'] if estimates else None}
    result['post_loss_positions_filled'] = False
    return result

def common_score(parsed, truth, first, last):
    estimates = [r for r in parsed[0] if first <= r['index'] <= last]
    if [r['index'] for r in estimates] != list(range(first,last+1)):
        raise ValueError('fixed common interval must be complete')
    return math.assess(estimates,truth)
