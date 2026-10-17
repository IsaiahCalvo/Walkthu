"""Read-only diagnostics for an exactly pinned magnetic matcher; no correction API."""
from contextlib import contextmanager
from dataclasses import asdict
import hashlib
import json
import math
from pathlib import Path
import sys
import types

PINS = {
    'magnetic-revisit/detector.py': 'f135f20efd6fc885fd3a73db51a3a47023171836d3a746912ebb740c942ad5fe',
    'magnetic-speed-reversal/candidate.py': '760176697e2fcafe9d1ad80755f092de50e7efc28e81fadfeb0447fe90562c5d',
    'nclt-magnetic-reference/engine.py': '1acfc116d2567f53d8bba437c32b6a163b3b50098893c627fcaa0b7c450a70b0',
    'learned-revisit-reference-labels/reference_labels.py': 'cbff5580e6257ab4256bbf426702cfbb75d816c38539050dde42dde650a991ad',
    'learned-revisit-reference-labels/cached_worker.py': '41e79ed7db6ec824fb2ea21514bc78ae821620f0bc77042a2285583b0945dd65',
}

# Each insertion occurs AFTER the original value exists. No extra DTW, bound,
# enrollment or matcher decision is evaluated by an instrumentation hook.
INSERTIONS = (
    ('    def query(self,current,phase):\n',
     '        _support.begin(current.id,current.start_us,current.end_us,phase,tuple((w.id,w.start_us,w.end_us,w.source==current.source) for w,_,_ in self.rows))\n'),
    ("                    self.pruned+=1;choices.append((math.inf,direction=='reverse',direction));continue\n",
     "                    _support.direction(current.id,old.id,direction,'envelope-pruned',None,float(bound),0)\n"),
    ("                choices.append((distance,direction=='reverse',direction))\n",
     "                _support.direction(current.id,old.id,direction,'dtw',distance,float(bound),cells)\n"),
    ('            groups[-1].append(match)\n',
     '        _support.groups(current.id,tuple(tuple((w.id,w.start_us,w.end_us,d,direction) for w,d,direction in group) for group in groups))\n'),
)


def digest(body):
    return hashlib.sha256(body).hexdigest()


def canonical(value):
    return (json.dumps(value, sort_keys=True, separators=(',', ':'), allow_nan=False)+'\n').encode()


def instrument(body):
    text = body.decode('utf-8')
    if digest(body) != PINS['nclt-magnetic-reference/engine.py']:
        raise ValueError('unreviewed matcher source')
    # The pruned hook must precede its original continue, without replacing it.
    anchor, hook = INSERTIONS[1]
    transforms = [(a, a+h) for a, h in INSERTIONS]
    transforms[1] = (anchor, hook+anchor)
    for old, new in transforms:
        if text.count(old) != 1:
            raise ValueError('instrumentation anchor count differs')
        text = text.replace(old, new, 1)
    restored = text
    for old, new in reversed(transforms):
        if restored.count(new) != 1:
            raise ValueError('non-reversible instrumentation')
        restored = restored.replace(new, old, 1)
    if restored.encode() != body:
        raise ValueError('instrumentation altered original bytes')
    return text.encode()


@contextmanager
def load_modules(repo, support=None):
    """Execute the SAME checked source bytes; restore import/path state afterward.

    Modules returned here must be used inside this context. Concurrent loaders in
    one interpreter are unsupported: transitive imports use the old module names.
    No source CSV, reference CSV or cached run result is opened by this loader.
    """
    root = Path(repo)/'experiments'
    cached = {p: (root/p).read_bytes() for p in PINS}
    if any(digest(cached[p]) != pin for p, pin in PINS.items()):
        raise ValueError('matcher/transitive/orchestration source identity differs')
    names = ('detector', 'candidate', '_support_engine', '_support_labels', '_support_worker')
    previous = {n: sys.modules.get(n) for n in names}
    old_path = sys.path[:]
    loaded = []
    try:
        for name, path in zip(names, PINS):
            module = types.ModuleType(name)
            module.__file__ = str(root/path)
            sys.modules[name] = module
            body = cached[path]
            if path == 'nclt-magnetic-reference/engine.py' and support is not None:
                body = instrument(body)
                module._support = support
            exec(compile(body, module.__file__, 'exec'), module.__dict__)
            loaded.append(module)
        engine = loaded[2]
        if support is not None:
            original_query = engine.Index.query

            def query(index, current, phase):
                result = original_query(index, current, phase)
                support.finish(current.id, result)
                return result

            engine.Index.query = query
        yield engine, loaded[3], loaded[4]
    finally:
        sys.path[:] = old_path
        for name, before in previous.items():
            if before is None:
                sys.modules.pop(name, None)
            else:
                sys.modules[name] = before


def number(value):
    # Hex preserves actual finite binary64 values, including signed zero. Pruned
    # or DTW-nonfinite are explicit states, never invalid JSON Infinity/NaN.
    return float(value).hex() if value is not None and math.isfinite(value) else None


class SupportObserver:
    def __init__(self, path, max_bytes=128*1024*1024, max_directions=500_000):
        self.path = Path(path)
        self.stream = self.path.open('xb')
        self.max_bytes = max_bytes
        self.max_directions = max_directions
        self.bytes = self.directions = 0
        self.queries = {}
        self.active = None
        self.closed = False

    def record(self, value):
        body = canonical(value)
        if self.closed or self.bytes+len(body) > self.max_bytes:
            raise RuntimeError('support output cap/seal violated; no partial success')
        self.stream.write(body)
        self.bytes += len(body)

    def begin(self, identifier, start, end, phase, rows):
        if self.active is not None or identifier in self.queries or len(self.queries) >= 4096:
            raise RuntimeError('duplicate/concurrent/query cap')
        if len(rows) > 1024 or len({r[0] for r in rows}) != len(rows):
            raise RuntimeError('index identity/cap differs')
        eligible = tuple(r[0] for r in rows if r[3] and r[2] <= start-30_000_000)
        entry = {'id': str(identifier), 'start_us': start, 'end_us': end, 'phase': phase,
                 'index': rows, 'eligible': eligible, 'directions': set(), 'groups': None}
        self.queries[identifier] = entry
        self.active = identifier
        self.record(['query', identifier, start, end, phase, rows, eligible])

    def direction(self, query, old, direction, state, distance, bound, cells):
        entry = self.queries[query]
        key = (old, direction)
        if (self.active != query or old not in entry['eligible'] or key in entry['directions'] or
                direction not in ('forward', 'reverse') or state not in ('envelope-pruned', 'dtw')):
            raise RuntimeError('direction accounting differs')
        if self.directions >= self.max_directions:
            raise RuntimeError('direction cap; incomplete experiment')
        entry['directions'].add(key)
        self.directions += 1
        self.record(['direction', query, old, direction, state, number(distance), number(bound), cells,
                     'not-computed' if state == 'envelope-pruned' else 'finite' if number(distance) is not None else 'nonfinite'])

    def groups(self, query, groups):
        entry = self.queries[query]
        if self.active != query or entry['groups'] is not None:
            raise RuntimeError('group accounting differs')
        copied = []
        for group in groups:
            ids = [row[0] for row in group]
            # Actual grouping edges are sequential; all additional interval
            # overlaps are retained separately. Connectivity is NOT place truth.
            sequential = [[a[0], b[0]] for a, b in zip(group, group[1:])]
            overlaps = [[a[0], b[0]] for i, a in enumerate(group) for b in group[i+1:]
                        if max(a[1], b[1]) <= min(a[2], b[2])]
            copied.append({'ids': ids, 'sequential_edges': sequential, 'overlap_edges': overlaps,
                           'matches': [[r[0], r[1], r[2], number(r[3]), r[4]] for r in group]})
        entry['groups'] = copied
        self.record(['groups', query, copied])

    def finish(self, query, result):
        entry = self.queries[query]
        status, pair = result
        expected = {(old, d) for old in entry['eligible'] for d in ('forward', 'reverse')}
        if self.active != query or entry['directions'] != expected:
            raise RuntimeError('incomplete alternative/direction accounting')
        if entry['groups'] is None:
            if expected:
                raise RuntimeError('missing groups')
            entry['groups'] = []  # Old query returns early only with no eligible rows.
        entry['result'] = [status, None if pair is None else
                           [pair.current_us, pair.prior_us, pair.direction, number(pair.distance_ut), pair.phase]]
        self.record(['result', query, entry['result']])
        self.active = None

    def seal(self, batch, labels, output):
        """Persist every prediction and exhaustive support BEFORE a reference callback.

        Low-information queries bypass Index.query in the pinned orchestration;
        they remain explicit no-comparison entries rather than disappearing.
        """
        import os
        labels.require_seal(batch)
        if self.active is not None or self.closed:
            raise RuntimeError('unfinished/already sealed support')
        queries = {p.window.id: p for p in batch.queries}
        if any(str(key) not in queries for key in self.queries):
            raise RuntimeError('extra observed query')
        training = [(int(w.id), w.start_us, w.end_us, True) for w in batch.training]
        for p in batch.queries:
            entry = self.queries.get(int(p.window.id))
            if entry is None:
                if p.status not in ('low_information', 'invalid'):
                    raise RuntimeError('missing actual queried status')
                self.record(['unqueried', p.window.id, p.status, 'pinned-orchestrator-no-comparison'])
                continue
            if list(entry['index']) != training or entry['phase'] != 'verification':
                raise RuntimeError('actual index differs from sealed frozen training')
            if (entry['start_us'], entry['end_us'], entry['result'][0]) != (p.window.start_us, p.window.end_us, p.status):
                raise RuntimeError('query identity/status differs from predictions')
            pair = entry['result'][1]
            if p.status == 'candidate':
                chosen = next(w for w in batch.training if w.id == p.matched_training_id)
                winner = min(entry['groups'][0]['matches'], key=lambda r: (float.fromhex(r[3]), r[1]))
                if (str(winner[0]), pair[1], pair[2]) != (chosen.id, p.prior_anchor_us, p.direction):
                    raise RuntimeError('winner/anchor/direction differs')
        self.stream.flush(); os.fsync(self.stream.fileno()); self.stream.close(); self.closed = True
        payload = {'training': [asdict(w) for w in batch.training],
                   'queries': [asdict(p) for p in batch.queries], 'cutoff_us': batch.cutoff_us,
                   'excluded_split_boundary_windows': batch.excluded_split_boundary_windows}
        path = Path(output)
        with path.open('xb') as stream:
            stream.write(canonical(payload)); stream.flush(); os.fsync(stream.fileno())
        return PredictionSeal(self.path, path)

    def close_failed(self):
        if not self.stream.closed:
            self.stream.close()
        self.closed = True


class PredictionSeal:
    def __init__(self, support, predictions):
        self.paths = (support, predictions)
        self.hashes = tuple(file_sha(p) for p in self.paths)

    def before_reference_access(self, callback):
        if tuple(file_sha(p) for p in self.paths) != self.hashes:
            raise RuntimeError('sealed predictions/support changed before reference access')
        return callback()

    def groups_before_reference_access(self, batch):
        """Use verified persisted metadata, never mutable observer scratch state."""
        expected = canonical({'training': [asdict(w) for w in batch.training],
                              'queries': [asdict(p) for p in batch.queries], 'cutoff_us': batch.cutoff_us,
                              'excluded_split_boundary_windows': batch.excluded_split_boundary_windows})
        body = self.paths[1].read_bytes()
        if digest(body) != self.hashes[1] or body != expected:
            raise RuntimeError('label batch differs from exact persisted predictions')
        groups = {}; h = hashlib.sha256()
        with self.paths[0].open('rb') as stream:
            for line in stream:
                h.update(line)
                record = json.loads(line)
                if record[0] == 'groups':
                    key = str(record[1])
                    if key in groups:
                        raise RuntimeError('duplicate persisted group event')
                    groups[key] = record[2]
        if h.hexdigest() != self.hashes[0]:
            raise RuntimeError('persisted support changed before reference access')
        return groups


def summarize_reference_support(seal, batch, labels, trajectory_factory):
    """Post-prediction cross-modal diagnostic, NEVER a candidate policy.

    The factory is the first reference access. Its result must belong to this
    exact sealed batch. All existing query labels remain unchanged and all
    threshold-matched alternatives are checked, rather than just the winner.
    """
    from collections import Counter
    labels.require_seal(batch)
    groups = seal.groups_before_reference_access(batch)
    trajectory = seal.before_reference_access(trajectory_factory)
    if type(trajectory) is not labels.Trajectory or trajectory._batch is not batch:
        raise ValueError('reference belongs to a different prediction batch')
    old = {w.id: trajectory.envelope(w) for w in batch.training}
    counts = Counter({key: 0 for key in ('all_queries', 'candidate_queries', 'matched_alternatives',
        'matched_groups', 'within_group_pairs', 'reference_separated_pairs', 'unknown_reference_pairs',
        'not_established_separated_pairs', 'candidate_queries_with_separated_alternatives',
        'candidate_queries_with_unknown_alternative_coverage')})
    for query in batch.queries:
        counts['all_queries'] += 1
        counts['candidate_queries'] += int(query.status == 'candidate')
        separated = unknown = False
        for group in groups.get(query.window.id, []):
            counts['matched_groups'] += 1
            ids = [str(key) for key in group['ids']]
            counts['matched_alternatives'] += len(ids)
            for i, a in enumerate(ids):
                for b in ids[i+1:]:
                    counts['within_group_pairs'] += 1
                    distance = labels.box_separation(old[a], old[b])
                    if distance is None:
                        counts['unknown_reference_pairs'] += 1; unknown = True
                    elif distance >= labels.NEGATIVE_DISTANCE_M:
                        counts['reference_separated_pairs'] += 1; separated = True
                    else:
                        counts['not_established_separated_pairs'] += 1
        if query.status == 'candidate':
            counts['candidate_queries_with_separated_alternatives'] += int(separated)
            counts['candidate_queries_with_unknown_alternative_coverage'] += int(unknown)
    return {'support_counts': dict(counts), 'unchanged_all_query_labels': labels.label_all_queries(batch, trajectory),
            'negative_rule_m': labels.NEGATIVE_DISTANCE_M, 'policy_changed': False,
            'spatial_revisit_positives_inferred': False, 'physical_truth_qualified': False,
            'population_false_positive_rate': None, 'automatic_fix_authorized': False}


def file_sha(path):
    h = hashlib.sha256()
    with Path(path).open('rb') as stream:
        for block in iter(lambda: stream.read(1024*1024), b''):
            h.update(block)
    return h.hexdigest()
