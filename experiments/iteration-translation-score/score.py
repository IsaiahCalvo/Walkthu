"""MIT. Strict adapter for four sealed complete iteration-factor nominal cases."""
import importlib.util
import json
from pathlib import Path

MATH_PATH = Path(__file__).resolve().parents[1]/'public-device-translation-score'/'assess.py'
spec = importlib.util.spec_from_file_location('sealed_translation_math', MATH_PATH)
math = importlib.util.module_from_spec(spec)
spec.loader.exec_module(math)
SCOPE = ('sourceClock', 'clockEpoch', 'frameEpoch', 'worldEpoch', 'profileId',
         'profileRestartKey', 'reactorHandle', 'observerInstanceEpoch')


def parse_rows(rows, rule):
    """Validate complete source timeline, including waiting and terminal lost rows."""
    timeline, estimates, states, owner = [], [], {}, None
    for index, row in enumerate(rows):
        if index >= rule['queries'] or type(row['input']['source_camera_index']) is not int or row['input']['source_camera_index'] != index:
            raise ValueError('fixed complete source index order')
        source = row['input']['source_ns']
        target = math.ns(source)
        if timeline and target <= timeline[-1]:
            raise ValueError('strict raw source clocks')
        timeline.append(target)
        provider, output = row['provider'], row['output']
        if provider['nativeQualified'] is not False or provider['physicalAccuracy'] is not None:
            raise ValueError('conditional-only source')
        state = provider['state']
        states[state] = states.get(state, 0)+1
        candidate = provider['candidate']
        expected = rule['first_candidate'] <= index <= rule['last_candidate']
        expected_state = 'conditional' if expected else 'waiting' if index < rule['first_candidate'] else 'lost'
        if state != expected_state or (candidate is not None) != expected:
            raise ValueError('sealed candidate eligibility or terminal state drift')
        if not expected:
            continue
        if candidate['qualification'] != 'conditional' or candidate['nativeQualified'] is not False or candidate['artifactSha256'] != math.MODULE_SHA:
            raise ValueError('artifact or candidate qualification')
        if candidate['targetNs'] != source or output['target_ns'] != source:
            raise ValueError('candidate output source clock mismatch')
        if any(candidate[k] is not None for k in ('physicalUp', 'reportedErrorM', 'walkingHeading', 'physicalFloor')):
            raise ValueError('physical or heading qualification forbidden')
        if output['native_qualified_position'] is not False or output['finite'] is not True or output['revision'] != 0 or output['frame'] != 'Basalt-local-world-from-IMU-body-T_world_imu' or output['units'] != 'm' or output['source_support_observer']['metadata_complete'] is not True:
            raise ValueError('source pose integrity')
        position = [candidate[k] for k in ('xM', 'yM', 'upM')]
        if position != output['position'] or candidate['quaternionWxyz'] != output['quaternion_wxyz']:
            raise ValueError('candidate output pose mismatch')
        scope = tuple(candidate[k] for k in SCOPE)
        if owner is not None and scope != owner:
            raise ValueError('mixed source clock/frame/world/profile/instance')
        owner = scope
        if candidate['sourceClock'] != 'TUMVI-author-common-nanoseconds' or candidate['clockEpoch'] != 'room1-author-export-1' or candidate['frameEpoch'] != output['frame_epoch'] or candidate['sourceClock'] != output['source_clock'] or candidate['clockEpoch'] != output['clock_epoch']:
            raise ValueError('source provenance mismatch')
        estimates.append({'t_ns': target, 'index': index, 'position': math.vector(position, 3), 'quaternion': math.quaternion(candidate['quaternionWxyz'])})
    if len(timeline) != rule['queries']:
        raise ValueError('incomplete201 denominator')
    return estimates, timeline, states


def load_rows(path, rule):
    path = Path(path)
    if path.is_symlink() or not path.is_file() or path.stat().st_size > 4*1024*1024:
        raise ValueError('bounded regular sealed rows')
    rows = []
    with path.open() as source:
        for line in source:
            if len(line.encode()) > 1024*1024 or len(rows) >= rule['queries']:
                raise ValueError('bounded rows')
            rows.append(json.loads(line, parse_constant=lambda _: (_ for _ in ()).throw(ValueError('finite JSON'))))
    return parse_rows(rows, rule)


def full_reference_extent(timeline, truth):
    times = [r['t_ns'] for r in truth]
    reference = [math.reference_at(truth, times, t) for t in timeline]
    path, pairs = 0.0, 0
    for a, b in zip(reference, reference[1:]):
        if a is not None and b is not None:
            path += math.norm(tuple(y-x for x, y in zip(a[0]['position'], b[0]['position'])))
            pairs += 1
    return {'queries': len(timeline), 'matched': sum(r is not None for r in reference),
            'adjacent_matched_pairs': pairs, 'span_s': (timeline[-1]-timeline[0])/1e9,
            'camera_query_sampled_reference_path_m': path if pairs else None,
            'reference_endpoint_displacement_m': math.norm(tuple(b-a for a,b in zip(reference[0][0]['position'],reference[-1][0]['position']))) if reference[0] and reference[-1] else None,
            'path_sampling': 'only chronological camera query times, no bridge over missing GT; not full120Hz arc length'}


def assess_case(parsed, truth):
    estimates, timeline, states = parsed
    result = math.assess(estimates, truth)
    result['all201_reference_extent'] = full_reference_extent(timeline, truth)
    result['all201_denominator'] = {'queries': len(timeline), 'conditional_candidates': len(estimates),
                                   'waiting_unknown': states.get('waiting', 0), 'lost_unknown': states.get('lost', 0),
                                   'candidate_fraction': len(estimates)/len(timeline),
                                   'scored_fraction': result['scored_queries']/len(timeline)}
    result['candidate_indices'] = {'first': estimates[0]['index'] if estimates else None,
                                   'last': estimates[-1]['index'] if estimates else None}
    result['post_loss_positions_filled'] = False
    return result
