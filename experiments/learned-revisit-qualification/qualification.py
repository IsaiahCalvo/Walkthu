"""Frozen training index and post-generation independent-label abstention checks.

Uses the actual existing window-learning baseline, not a new learned embedding.
No coordinates or labels are accepted by candidate generation.
"""
from collections import Counter, deque
from dataclasses import dataclass
import hashlib
import importlib.util
import math
from pathlib import Path
import sys

BASELINE_SHA256 = 'f135f20efd6fc885fd3a73db51a3a47023171836d3a746912ebb740c942ad5fe'


def load_baseline():
    path = Path(__file__).resolve().parents[1] / 'magnetic-revisit/detector.py'
    source = path.read_bytes()
    if hashlib.sha256(source).hexdigest() != BASELINE_SHA256:
        raise ValueError('baseline changed; private history adapter requires explicit review')
    name = '_walkthu_qualification_magnetic_baseline'
    if name not in sys.modules:
        module = importlib.util.module_from_spec(importlib.util.spec_from_file_location(name, path))
        sys.modules[name] = module
        try:
            exec(compile(source, str(path), 'exec'), module.__dict__)
        except BaseException:
            del sys.modules[name]
            raise
    return sys.modules[name]


@dataclass(frozen=True)
class Query:
    window: object
    status: str
    candidate_old: object | None


class FrozenHoldout:
    """Fixed caller-declared cutoff; training t<cutoff, verification t>=cutoff.

    The baseline has no enrollment switch. This narrowly pinned adapter snapshots
    its private deque before the first verification observation, and restores that
    exact deque after EVERY verification call. Matching, windows, thresholds,
    ambiguity and warmup are the unmodified original implementation. The appended
    current window is never available to a later held-out query.
    """
    def __init__(self, cutoff_s, query_cap=2048):
        if type(cutoff_s) not in (int, float) or not math.isfinite(cutoff_s):
            raise ValueError('declare a finite cutoff before generation')
        if type(query_cap) is not int or not 1 <= query_cap <= 2048:
            raise ValueError('bounded query count required')
        self.baseline = load_baseline()
        self._detector = self.baseline.MagneticRevisitDetector()
        self._cutoff = cutoff_s
        self._cap = query_cap
        self._frozen = None
        self._queries = []
        self.counts = Counter()
        self._closed = False

    @property
    def cutoff_s(self):
        return self._cutoff

    @property
    def training_windows(self):
        return self._frozen if self._frozen is not None else tuple(self._detector._history)

    @property
    def queries(self):
        return tuple(self._queries)

    def ingest(self, sample):
        if self._closed:
            raise ValueError('generation closed; no post-label continuation')
        valid_time = isinstance(sample, self.baseline.MagneticSample) and type(sample.t_s) in (int, float) and math.isfinite(sample.t_s)
        if self._frozen is None and valid_time and sample.t_s >= self._cutoff:
            self._frozen = tuple(self._detector._history)
            if any(w.end_s >= self._cutoff for w in self._frozen):
                raise AssertionError('training crossed fixed cutoff')
        try:
            decision = self._detector.ingest(sample)
        finally:
            if self._frozen is not None:
                self._detector._history = deque(self._frozen, maxlen=self._detector.config.max_index_windows)
        self.counts['observations'] += 1
        self.counts['status:' + decision.status] += 1
        if self._frozen is None:
            self.counts['training_observations'] += 1
            return self.baseline.Detection('training', 'enrollment only; not a held-out decision', decision.current)
        self.counts['verification_observations'] += 1
        window = decision.current
        if window is None:
            return decision
        if window.start_s < self._cutoff:
            self.counts['excluded_split_boundary_windows'] += 1
            return self.baseline.Detection('split_boundary', 'window spans training/holdout cutoff', window)
        if len(self._queries) >= self._cap:
            self._closed = True
            raise ValueError('query cap reached; no silent eviction/coverage loss')
        old = decision.candidates[0].old if decision.candidates else None
        if old is not None and (old not in self._frozen or old.end_s > window.start_s - self._detector.config.min_separation_s):
            raise AssertionError('non-training or non-causal match')
        self._queries.append(Query(window, decision.status, old))
        return decision

    def close(self):
        self._closed = True
        if self._frozen is None:
            self._frozen = tuple(self._detector._history)
        return self

    def summary(self):
        return {'training_cutoff_s': self._cutoff, 'training_windows': len(self.training_windows),
                'heldout_query_windows': len(self._queries), 'counts': dict(self.counts),
                'verification_enrollment': False, 'labels_accepted_by_generator': False,
                'baseline_sha256': BASELINE_SHA256, 'auto_fix_authorized': False}


@dataclass(frozen=True)
class PlaceInterval:
    start_s: float
    end_s: float
    place_id: str


@dataclass(frozen=True)
class PlaceLabels:
    basis: str
    evidence_id: str
    provenance: object
    intervals: tuple[PlaceInterval, ...]


def score_closed_holdout(run, labels):
    """All fully labeled negative QUERY windows form the conditional denominator.

    A negative needs a full independent place label for the query and EVERY
    temporally/provenance-eligible training window. Sparse endpoints, interpolation,
    SLAM proxies, missing old labels and conflicting interval labels abstain.
    This is not a population FPR: query windows and candidates remain correlated.
    """
    if not run._closed:
        raise ValueError('close all prediction generation before accessing labels')
    if labels is not None and not isinstance(labels, PlaceLabels):
        raise ValueError('explicit label contract required')
    usable = labels is not None and labels.basis in ('independent-full-window-place-labels', 'authored-counterexample')
    if usable:
        if not isinstance(labels.evidence_id, str) or not labels.evidence_id or len(labels.intervals) > 4096:
            raise ValueError('bounded identified label evidence required')
        for row in labels.intervals:
            if not isinstance(row, PlaceInterval) or any(type(t) not in (int, float) or not math.isfinite(t) for t in (row.start_s, row.end_s)) or row.end_s < row.start_s:
                raise ValueError('invalid label interval')
            if not isinstance(row.place_id, str) or not row.place_id or len(row.place_id) > 256:
                raise ValueError('invalid place label')

    def place(window):
        if not usable or window.provenance != labels.provenance:
            return None
        touched = [r for r in labels.intervals if r.end_s >= window.start_s and r.start_s <= window.end_s]
        full = [r for r in touched if r.start_s <= window.start_s and r.end_s >= window.end_s]
        if not full or len({r.place_id for r in touched}) != 1:
            return None
        return full[0].place_id

    counts = Counter({key: 0 for key in (
        'all_heldout_queries', 'candidate_queries', 'unknown_label_or_no_training_opportunity',
        'unknown_training_window_labels', 'fully_labeled_negative_queries',
        'false_candidate_on_negative_query', 'negative_query_abstentions', 'known_revisit_queries',
        'correct_candidate_on_revisit', 'wrong_place_candidate_on_revisit')})
    for q in run.queries:
        counts['all_heldout_queries'] += 1
        counts['candidate_queries'] += int(q.candidate_old is not None)
        eligible = [w for w in run.training_windows if w.provenance == q.window.provenance and w.end_s <= q.window.start_s - run._detector.config.min_separation_s]
        current_place = place(q.window)
        if current_place is None or not eligible:
            counts['unknown_label_or_no_training_opportunity'] += 1
            continue
        old_places = [place(w) for w in eligible]
        if any(p is None for p in old_places):
            counts['unknown_training_window_labels'] += 1
            continue
        if current_place not in old_places:
            counts['fully_labeled_negative_queries'] += 1
            counts['false_candidate_on_negative_query'] += int(q.candidate_old is not None)
            counts['negative_query_abstentions'] += int(q.candidate_old is None)
        else:
            counts['known_revisit_queries'] += 1
            if q.candidate_old is not None:
                counts['correct_candidate_on_revisit' if place(q.candidate_old) == current_place else 'wrong_place_candidate_on_revisit'] += 1
    n = counts['fully_labeled_negative_queries']
    return {'evidence_basis': labels.basis if labels else 'missing-independent-full-window-labels',
            'counts': dict(counts),
            'conditional_false_candidate_fraction_negative_queries': counts['false_candidate_on_negative_query'] / n if n else None,
            'population_false_positive_rate': None, 'hardware_or_phone_qualification': False,
            'auto_fix_authorized': False,
            'limits': ['Actual fixed baseline window learning, not a learned embedding',
                       'Only complete independently labeled query/training windows permit negative classification',
                       'All query windows counted, including no_match/low_information/ambiguous abstentions',
                       'Overlapping windows and repeated observations are not independent trials',
                       'Authored counterexamples do not establish public-data accuracy']}
