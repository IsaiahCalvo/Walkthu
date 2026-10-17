"""Hash-bound source-support adapter. No vectors, DTW or reference-label API."""
import hashlib
import json
from guard import CAUSAL_SEPARATION_US, from_mapping, qualify


def decode(prediction_bytes, support_lines, expected_prediction_sha256, expected_support_sha256,
           expected_training_count, expected_query_count):
    if hashlib.sha256(prediction_bytes).hexdigest() != expected_prediction_sha256:
        raise ValueError('sealed prediction hash differs')
    batch = json.loads(prediction_bytes)
    if set(batch) != {'training', 'queries', 'cutoff_us', 'excluded_split_boundary_windows'}:
        raise ValueError('exact saved prediction schema required')
    training = tuple(from_mapping(w) for w in batch['training'])
    queries = {q['window']['id']: q for q in batch['queries']}
    if (len(training) != expected_training_count or len(queries) != expected_query_count or
            len(queries) != len(batch['queries'])):
        raise ValueError('complete frozen denominator differs')
    old = {w.id: w for w in training}
    if len(old) != len(training):
        raise ValueError('duplicate training identity')
    state = {}; unqueried = set(); digest = hashlib.sha256()
    for line in support_lines:
        if len(line) > 2*1024**2:
            raise ValueError('bounded support line required')
        digest.update(line)
        row = json.loads(line)
        if type(row) is not list or not row:
            raise ValueError('support event schema')
        kind = row[0]
        if kind == 'unqueried':
            if len(row) != 4 or row[1] not in queries or row[1] in state or row[1] in unqueried:
                raise ValueError('duplicate/foreign unqueried event')
            if (queries[row[1]]['status'] != row[2] or row[2] not in ('low_information', 'invalid') or
                    row[3] != 'pinned-orchestrator-no-comparison'):
                raise ValueError('unqueried status differs')
            unqueried.add(row[1]); continue
        if len(row) < 2 or type(row[1]) is not int or str(row[1]) not in queries:
            raise ValueError('unknown query/source identity')
        key = str(row[1]); prediction = queries[key]; current = from_mapping(prediction['window'])
        if kind == 'query':
            if len(row) != 7 or key in state or key in unqueried:
                raise ValueError('duplicate/malformed query')
            expected_index = [[int(w.id), w.start_us, w.end_us, True] for w in training]
            eligible = [int(w.id) for w in training if w.end_us <= current.start_us-CAUSAL_SEPARATION_US]
            if (row[2:5] != [current.start_us, current.end_us, 'verification'] or
                    row[5] != expected_index or row[6] != eligible):
                raise ValueError('source/index/eligibility differs')
            state[key] = {'eligible': set(eligible), 'directions': set(), 'groups': None, 'result': False}
            continue
        if key not in state or state[key]['result']:
            raise ValueError('event outside actual query lifetime')
        entry = state[key]
        if kind == 'direction':
            if (len(row) != 9 or row[2] not in entry['eligible'] or row[3] not in ('forward', 'reverse') or
                    row[4] not in ('dtw', 'envelope-pruned') or (row[2], row[3]) in entry['directions'] or
                    entry['groups'] is not None):
                raise ValueError('incomplete/duplicate/misordered directional accounting')
            entry['directions'].add((row[2], row[3]))
        elif kind == 'groups':
            if len(row) != 3 or entry['groups'] is not None or type(row[2]) is not list:
                raise ValueError('missing/duplicate group accounting')
            seen = set(); groups = []
            for group in row[2]:
                if set(group) != {'ids', 'matches', 'sequential_edges', 'overlap_edges'}:
                    raise ValueError('exact group schema required')
                ids = [str(i) for i in group['ids']]
                if not ids or any(i not in old or i in seen for i in ids):
                    raise ValueError('foreign/duplicate match identity')
                seen.update(ids)
                if [str(m[0]) for m in group['matches']] != ids:
                    raise ValueError('group/match identities differ')
                for m in group['matches']:
                    if len(m) != 5 or m[1:3] != [old[str(m[0])].start_us, old[str(m[0])].end_us]:
                        raise ValueError('actual match interval differs')
                sequential = [[int(a), int(b)] for a, b in zip(ids, ids[1:])]
                overlaps = [[int(a), int(b)] for i, a in enumerate(ids) for b in ids[i+1:]
                            if max(old[a].start_us, old[b].start_us) <= min(old[a].end_us, old[b].end_us)]
                if sequential != group['sequential_edges'] or overlaps != group['overlap_edges']:
                    raise ValueError('original overlap edge relation differs')
                groups.append(tuple(ids))
            entry['groups'] = tuple(groups)
        elif kind == 'result':
            expected_directions = {(i, d) for i in entry['eligible'] for d in ('forward', 'reverse')}
            if len(row) != 3 or entry['directions'] != expected_directions:
                raise ValueError('direction coverage incomplete')
            if entry['groups'] is None:
                if entry['eligible']:
                    raise ValueError('missing groups')
                entry['groups'] = ()
            if row[2][0] != prediction['status']:
                raise ValueError('original status differs')
            pair = row[2][1]
            if prediction['status'] == 'candidate':
                if pair is None or [pair[0], pair[1], pair[2], pair[4]] != [current.end_us,
                        prediction['prior_anchor_us'], prediction['direction'], 'verification']:
                    raise ValueError('original winner/direction/raw anchor differs')
            elif pair is not None:
                raise ValueError('abstention carries a hidden winner')
            entry['result'] = True
        else:
            raise ValueError('unknown support event')
    if digest.hexdigest() != expected_support_sha256:
        raise ValueError('sealed support hash differs')
    if set(state) | unqueried != set(queries) or any(not e['result'] for e in state.values()):
        raise ValueError('all query statuses/support must be complete')
    decisions = []
    for prediction in batch['queries']:
        key = prediction['window']['id']; entry = state.get(key)
        decision = qualify(prediction['status'], prediction['matched_training_id'],
                           () if entry is None else entry['groups'], from_mapping(prediction['window']),
                           training, batch['cutoff_us'], accounting_complete=True)
        decisions.append({'query_id': key, 'original_prediction': prediction, 'guard': decision})
    return decisions
