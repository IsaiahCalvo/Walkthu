# SPDX-License-Identifier: MIT
"""Original bounded angular-rate lag diagnostic; no upstream code copied.

A best correlation is a hypothesis about supplied coordinates, never a camera
acquisition clock or uncertainty bound. See protocol.md and primary-source audit.
"""
import bisect
import math


def score_offsets(visual, gyro, *, visual_clock, gyro_clock, receipt_clock, query_receipt_ms,
                  offsets_s, visual_dependency, max_bracket_s=.1, min_pairs=8):
    result = {'state': 'unknown', 'reason': 'insufficient-input', 'scores': [],
              'bestOffsetsS': [], 'captureToImuMapping': None, 'acquisitionErrorBoundS': None,
              'nativeQualified': False, 'physicalPose': None, 'walkingHeading': None,
              'clockMappingMeaning': 'none; offsets are fits of supplied numeric coordinates only',
              'queryReceiptMs': None, 'pairCount': 0}
    finite = lambda n: type(n) in (int, float) and math.isfinite(n)
    try:
        if visual_dependency != 'camera-only':
            raise ValueError('independent-camera-rotation-required')
        if not finite(query_receipt_ms) or query_receipt_ms < 0 or not finite(max_bracket_s) or max_bracket_s <= 0 or type(min_pairs) is not int or not 3 <= min_pairs <= 512:
            raise ValueError('invalid-query-options')
        result['queryReceiptMs'] = query_receipt_ms
        if type(visual) not in (list, tuple) or type(gyro) not in (list, tuple) or len(visual) > 512 or len(gyro) > 512 or type(offsets_s) not in (list, tuple) or not 1 <= len(offsets_s) <= 201 or any(not finite(o) for o in offsets_s) or len(set(offsets_s)) != len(offsets_s):
            raise ValueError('invalid-bounded-input')
        clocks = []
        for clock in (visual_clock, gyro_clock):
            if type(clock) is not dict or any(type(clock.get(k)) is not str or not 0 < len(clock[k]) <= 128 for k in ('id', 'epoch', 'frameEpoch', 'semantics')) or clock.get('unit') not in ('s', 'ms'):
                raise ValueError('invalid-clock-scope')
            clocks.append({k: clock[k] for k in ('id', 'epoch', 'frameEpoch', 'unit', 'semantics')})
        result['visualClock'], result['gyroClock'] = clocks
        if type(receipt_clock) is not dict or receipt_clock.get('unit') != 'ms' or receipt_clock.get('semantics') != 'receipt-only' or any(type(receipt_clock.get(k)) is not str or not 0 < len(receipt_clock[k]) <= 128 for k in ('id', 'epoch')):
            raise ValueError('invalid-common-receipt-clock')
        result['receiptClock'] = {k: receipt_clock[k] for k in ('id', 'epoch', 'unit', 'semantics')}

        def delivered(stream, clock):
            rows, previous_time, previous_receipt = [], None, None
            for row in stream:
                if type(row) is not dict or not finite(row.get('receivedMs')) or row['receivedMs'] < 0:
                    raise ValueError('invalid-receipt')
                if row.get('receiptEpoch') != receipt_clock['epoch']:
                    raise ValueError('incomparable-receipt-clock')
                if row['receivedMs'] > query_receipt_ms:
                    continue  # Never let later arrivals rewrite an earlier query.
                if row.get('frameEpoch') != clock['frameEpoch']:
                    raise ValueError('changed-source-frame')
                if row.get('epoch') != clock['epoch']:
                    raise ValueError('mixed-source-epoch')
                if not finite(row.get('time')) or not finite(row.get('speedRadS')) or row['speedRadS'] < 0:
                    raise ValueError('invalid-rate-observation')
                t = row['time'] * (1 if clock['unit'] == 's' else .001)
                if not math.isfinite(t):
                    raise ValueError('numeric-time-overflow')
                if previous_time is not None and (t <= previous_time or row['receivedMs'] < previous_receipt):
                    raise ArithmeticError('source-clock-discontinuity')
                rows.append((t, row['speedRadS']))
                previous_time, previous_receipt = t, row['receivedMs']
            return rows

        v, g = delivered(visual, clocks[0]), delivered(gyro, clocks[1])
        result['deliveredCounts'] = {'visual': len(v), 'gyro': len(g)}
        times = [r[0] for r in g]

        def sample(t):
            if not math.isfinite(t):
                raise ValueError('numeric-offset-overflow')
            at = bisect.bisect_left(times, t)
            if at < len(g) and times[at] == t:
                return g[at][1]
            if at == 0 or at == len(g) or times[at] - times[at - 1] > max_bracket_s:
                return None
            fraction = (t - times[at - 1]) / (times[at] - times[at - 1])
            return g[at - 1][1] * (1 - fraction) + g[at][1] * fraction

        pairs = []
        for t, speed in v:
            candidates = [sample(t + o) for o in offsets_s]
            if all(x is not None for x in candidates):
                pairs.append((speed, candidates))
        result['pairCount'] = len(pairs)
        if len(pairs) < min_pairs:
            return result
        actual = [p[0] for p in pairs]
        mean = math.fsum(actual) / len(actual)
        a = [x - mean for x in actual]
        var_a = math.fsum(x * x for x in a)
        if not math.isfinite(var_a):
            raise ValueError('numeric-rate-overflow')
        if var_a <= 1e-12:
            result['reason'] = 'unexcited-visual-rate'
            return result
        for index, offset in enumerate(offsets_s):
            predicted = [p[1][index] for p in pairs]
            mean_b = math.fsum(predicted) / len(predicted)
            b = [x - mean_b for x in predicted]
            var_b = math.fsum(x * x for x in b)
            if not math.isfinite(var_b):
                raise ValueError('numeric-rate-overflow')
            corr = None
            if var_b > 1e-12:
                corr = math.fsum(x * y for x, y in zip(a, b)) / math.sqrt(var_a) / math.sqrt(var_b)
                if not math.isfinite(corr) or abs(corr) > 1 + 1e-12:
                    raise ValueError('numeric-correlation-overflow')
                corr = min(1., max(-1., corr))  # Floating arithmetic boundary, not an accuracy gate.
            result['scores'].append({'offsetS': offset, 'correlation': corr})
        valid = [row for row in result['scores'] if row['correlation'] is not None]
        if not valid:
            result['reason'] = 'unexcited-gyro-rate'
            return result
        peak = max(row['correlation'] for row in valid)
        result['bestOffsetsS'] = [row['offsetS'] for row in valid if peak - row['correlation'] <= 1e-12]
        result['state'] = 'hypothesis-only'
        result['reason'] = 'ambiguous-score-peaks' if len(result['bestOffsetsS']) > 1 else 'fit-is-not-acquisition-calibration'
        result['searchBoundary'] = any(o in (min(offsets_s), max(offsets_s)) for o in result['bestOffsetsS'])
        return result
    except (ValueError, OverflowError) as exc:
        result.update(state='failed', reason=str(exc))
    except ArithmeticError as exc:
        result.update(state='unknown', reason=str(exc))
    return result
