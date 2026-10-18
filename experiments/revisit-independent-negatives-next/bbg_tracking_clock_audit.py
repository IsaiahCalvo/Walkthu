# SPDX-License-Identifier: MIT
"""Reference-usability audit only: optical coordinates remain unused text.

Receipt coverage is not optical exposure correspondence or candidate correctness.
The historical transform/unit/error chain stays unknown, even with valid flags.
"""
from bisect import bisect_left
from collections import Counter
from dataclasses import dataclass
import csv
import hashlib
import json

from empirical_reference import MAX_JOIN_NS, PROTOCOL, Window, Query, close_inventory

HEADER = ('Quad 1', 'u_Time', 'x', 'y', 'z', 'qx', 'qy', 'qz', 'qw',
          'trackingValid', 'state', 'w1[1]', 'w1[2]', 'w1[3]',
          'time_Since_Epoch_us', 'ntpOffset_ms', '')


@dataclass(frozen=True)
class ClockTrackingRow:
    ordinal: int
    receipt_ns: object
    tracking_valid: object


def read_complete(stream, expected_bytes, expected_sha256, guard):
    """Preserve every source row; no x/y/z/quaternion/NTP/radio numeric parse."""
    rows, counts = [], Counter()
    hasher = hashlib.sha256()
    size = 0
    monotonic = True
    previous = None

    def line():
        nonlocal size
        value = stream.readline(65537)
        if len(value) > 65536:
            raise ValueError('bounded complete BBG physical line exceeded')
        size += len(value)
        if size > expected_bytes:
            raise ValueError('complete BBG source exceeded declared bytes')
        hasher.update(value)
        guard()
        return value

    header = tuple(value.strip() for value in next(csv.reader([line().decode('ascii')], strict=True)))
    if header != HEADER:
        raise ValueError('actual fixed 17-field BBG header required')
    for ordinal in range(100001):
        body = line()
        if not body:
            break
        if ordinal == 100000:
            raise ValueError('complete BBG row count exceeds declared cap')
        fields = [value.strip() for value in next(csv.reader([body.decode('ascii')], strict=True))]
        if len(fields) != 17 or fields[0] or fields[-1]:
            raise ValueError('actual BBG row width and explicit padding required')
        text = fields[14]
        stamp = int(text) * 1000 if text.isascii() and text.isdigit() and len(text) <= 24 else None
        tracking = {'0': False, '1': True}.get(fields[9])
        counts['all_source_rows'] += 1
        counts['tracking:' + ('unknown' if tracking is None else 'reported_valid' if tracking else 'reported_invalid')] += 1
        if stamp is None or stamp == 0:
            monotonic = False
            counts['unknown_or_zero_receipt_clock_rows'] += 1
        elif previous is not None and stamp <= previous:
            monotonic = False
            counts['duplicate_or_backward_receipt_clock_rows'] += 1
        if stamp is not None:
            previous = stamp if previous is None else max(previous, stamp)
        rows.append(ClockTrackingRow(ordinal, stamp, tracking))
    if size != expected_bytes or hasher.hexdigest() != expected_sha256:
        raise ValueError('same complete BBG stream EOF/hash differs')
    counts['complete_source_eof_and_sha_held'] = 1
    return rows, dict(counts), monotonic


def window_usability(window, rows, monotonic):
    if not rows or not monotonic:
        return 'unknown_reference_clock'
    times = [row.receipt_ns for row in rows]
    selected = set()
    for stamp in window['sample_ns']:
        at = bisect_left(times, stamp)
        indices = [at] if at < len(times) and times[at] == stamp else [at - 1, at]
        if any(index < 0 or index >= len(rows) or abs(times[index] - stamp) > MAX_JOIN_NS for index in indices):
            return 'unknown_receipt_sample_coverage'
        selected.update(indices)
    span = rows[min(selected):max(selected) + 1]
    if any(row.tracking_valid is not True for row in span):
        return 'unknown_reported_tracking_validity'
    if any(b.receipt_ns - a.receipt_ns > MAX_JOIN_NS for a, b in zip(span, span[1:])):
        return 'unknown_receipt_gap'
    return 'source_reported_tracking_and_receipt_coverage'


def audit(inventory_bytes, expected_inventory_sha256, references):
    """Call only after the exact outer-pass admission, in a separately allowed run.

    References maps fixed test2/test3 to complete parsed rows + monotonic flags.
    Output consists of aggregate counts only. Candidate truth remains unknown.
    """
    if len(inventory_bytes) > 8 * 1024**2 or hashlib.sha256(inventory_bytes).hexdigest() != expected_inventory_sha256:
        raise ValueError('bounded exact sealed feature inventory required')
    if set(references) != {'test2', 'test3'}:
        raise ValueError('both fixed complete reference episodes required')
    inventory = json.loads(inventory_bytes)
    if inventory.get('protocol') != PROTOCOL or set(inventory) != {'protocol', 'training', 'queries'}:
        raise ValueError('closed feature-only inventory protocol required')
    def typed(window):
        if set(window) != {'id', 'episode', 'clock', 'sample_ns'}:
            raise ValueError('only sealed feature identity fields admitted')
        return Window(window['id'], window['episode'], window['clock'], tuple(window['sample_ns']))
    training = [typed(window) for window in inventory['training']]
    queries = [Query(typed(query['window']), query['status'], query['old_id']) for query in inventory['queries']
               if set(query) == {'window', 'status', 'old_id'}]
    if (len(queries) != len(inventory['queries']) or close_inventory(training, queries) != inventory_bytes
            or any(window.episode != 'test2' for window in training)
            or any(query.window.episode != 'test3' for query in queries)):
        raise ValueError('exact canonical fixed feature episodes and all statuses required')
    counts = Counter()
    previous = {}
    for window in inventory['training']:
        rows, monotonic = references[window['episode']]
        status = window_usability(window, rows, monotonic)
        previous[window['id']] = status
        counts['training:' + status] += 1
    for query in inventory['queries']:
        window = query['window']
        rows, monotonic = references[window['episode']]
        status = window_usability(window, rows, monotonic)
        counts['all_queries'] += 1
        counts['feature_status:' + query['status']] += 1
        counts['query:' + status] += 1
        if query['status'] == 'candidate':
            counts['candidate_pairs_with_reported_coverage_both'] += int(
                status == 'source_reported_tracking_and_receipt_coverage'
                and previous[query['old_id']] == 'source_reported_tracking_and_receipt_coverage')
    return {'status': 'source_receipt_and_tracking_usability_only', 'counts': dict(counts),
            'inventory_sha256': expected_inventory_sha256, 'source_join_max_ns': MAX_JOIN_NS,
            'source_clock_mapping': 'author-reported epoch correspondence; residual error unbounded',
            'optical_position_or_attitude_values_parsed': False, 'NTP_or_radio_clock_correction_applied': False,
            'reference_interpolation_or_feature_replacement': False, 'candidate_correctness_adjudicated': False,
            'metric_unit_and_shared_frame_qualified': False, 'physical_FPR': None,
            'automaticFixAuthorized': False}
