"""Original stdlib post-candidate math. Never supplies labels to the estimator."""
import bisect
import csv
import math
from pathlib import Path

RAY_GRID = tuple((x, y, 1.0) for x in (-.75, -.5, -.25, 0, .25, .5, .75)
                 for y in (-.75, -.5, -.25, 0, .25, .5, .75))


def clock_ns(value):
    if not isinstance(value, str) or not value.isascii() or not value.isdigit() or int(value) > 2**63 - 1:
        raise ValueError('Raw native/source clock must be an exact nonnegative int64 string')
    return int(value)


def finite_vector(value, size):
    return isinstance(value, list) and len(value) == size and all(type(x) in (int, float) and math.isfinite(x) for x in value)


def summary(values):
    if not values:
        return {'count': 0, 'min': None, 'median': None, 'mean': None, 'max': None, 'rmse': None}
    if not all(math.isfinite(x) and x >= 0 for x in values):
        raise ValueError('Nonfinite/negative metric')
    scale = max(values)
    rms = scale * math.sqrt(sum((x / scale)**2 for x in values) / len(values)) if scale else 0.0
    # Dividing before summing prevents a finite high-range mean from overflowing.
    ordered = sorted(values)
    lo, hi = ordered[(len(ordered) - 1) // 2], ordered[len(ordered) // 2]
    median = lo + (hi - lo) / 2
    return {'count': len(values), 'min': min(values), 'median': median,
            'mean': sum(x / len(values) for x in values), 'max': max(values), 'rmse': rms}


def project_equidistant(k, ray):
    if not finite_vector(k, 8) or min(k[0:2]) <= 0 or not finite_vector(list(ray), 3) or ray[2] <= 0:
        return None
    try:
        x, y = ray[0] / ray[2], ray[1] / ray[2]
        radius = math.hypot(x, y)
        theta = math.atan(radius)
        distorted = theta * (1 + sum(k[i + 4] * theta**(2 * i + 2) for i in range(4)))
        factor = distorted / radius if radius else 1.0
        result = [k[0] * x * factor + k[2], k[1] * y * factor + k[3]]
        return result if all(math.isfinite(v) for v in result) else None
    except (ArithmeticError, ValueError):
        return None


def calibration_metrics(estimate, reference):
    if not finite_vector(estimate, 8) or not finite_vector(reference, 8) or min(estimate[:2] + reference[:2]) <= 0:
        return None
    errors = []
    for ray in RAY_GRID:
        a, b = project_equidistant(estimate, ray), project_equidistant(reference, ray)
        if a is None or b is None:
            return None
        error = math.hypot(a[0] - b[0], a[1] - b[1])
        if not math.isfinite(error):
            return None
        errors.append(error)
    result = {'fx_relative_error': abs(estimate[0] - reference[0]) / reference[0],
            'fy_relative_error': abs(estimate[1] - reference[1]) / reference[1],
            'cx_absolute_error_px': abs(estimate[2] - reference[2]),
            'cy_absolute_error_px': abs(estimate[3] - reference[3]),
            'distortion_l2': math.dist(estimate[4:], reference[4:]),
            'fixed_ray_reprojection_px': summary(errors), 'projectable_rays': len(errors)}
    return result if all(math.isfinite(result[name]) for name in ('fx_relative_error', 'fy_relative_error',
                          'cx_absolute_error_px', 'cy_absolute_error_px', 'distortion_l2')) else None


def matmul(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(3)) for j in range(3)] for i in range(3)]


def transpose(a):
    return [list(row) for row in zip(*a)]


def rotate(a, v):
    return [sum(a[i][k] * v[k] for k in range(3)) for i in range(3)]


def plus(a, b):
    return [a[i] + b[i] for i in range(3)]


def minus(a, b):
    return [a[i] - b[i] for i in range(3)]


def proper_rotation(r):
    if len(r) != 3 or any(not finite_vector(row, 3) for row in r):
        return False
    identity = matmul(r, transpose(r))
    determinant = (r[0][0] * (r[1][1] * r[2][2] - r[1][2] * r[2][1])
                   - r[0][1] * (r[1][0] * r[2][2] - r[1][2] * r[2][0])
                   + r[0][2] * (r[1][0] * r[2][1] - r[1][1] * r[2][0]))
    return abs(determinant - 1) <= 1e-6 and all(abs(identity[i][j] - (i == j)) <= 1e-6 for i in range(3) for j in range(3))


def pose(row):
    p = row.get('p_IinG')
    flat = row.get('R_ItoG_row_major')
    if not finite_vector(p, 3) or not finite_vector(flat, 9):
        return None
    rotation = [flat[i:i + 3] for i in (0, 3, 6)]
    return (rotation, p) if proper_rotation(rotation) else None


def quaternion_matrix(q):
    if not finite_vector(q, 4) or abs(math.hypot(*q) - 1) > 1e-4:
        raise ValueError('Invalid reference quaternion')
    w, x, y, z = q
    return [[1 - 2 * (y*y + z*z), 2 * (x*y - w*z), 2 * (x*z + w*y)],
            [2 * (x*y + w*z), 1 - 2 * (x*x + z*z), 2 * (y*z - w*x)],
            [2 * (x*z - w*y), 2 * (y*z + w*x), 1 - 2 * (x*x + y*y)]]


def load_truth(path):
    result = []
    with Path(path).open() as stream:
        for row in csv.reader(line for line in stream if line.strip() and not line.startswith('#')):
            if len(row) < 8 or not row[0].isdigit():
                raise ValueError('Malformed reference row')
            ns = int(row[0])
            p = [float(x) for x in row[1:4]]
            r = quaternion_matrix([float(x) for x in row[4:8]])
            if not finite_vector(p, 3) or not proper_rotation(r) or result and ns <= result[-1][0]:
                raise ValueError('Invalid/ordered reference pose')
            result.append((ns, r, p))
    return result


def rotation_error_degrees(a, b):
    relative = matmul(transpose(a), b)
    return math.degrees(math.acos(min(1.0, max(-1.0, (sum(relative[i][i] for i in range(3)) - 1) / 2))))


def audit(rows, targets, truth, reference_k, source_epoch_ns):
    if len(targets) != 601 or any(a >= b for a, b in zip(targets, targets[1:])):
        raise ValueError('Frozen 601-query denominator invalid')
    if type(source_epoch_ns) is not int or not 0 <= source_epoch_ns <= 2**63 - 1:
        raise ValueError('Explicit source epoch identity unavailable')
    suffix = set(targets[401:])
    expected = set(targets)
    seen = set()
    truth_times = [row[0] for row in truth]
    def nearest_past(ns):
        index = bisect.bisect_right(truth_times, ns) - 1
        return truth[index] if index >= 0 and ns - truth_times[index] <= 20_000_000 else None
    first_pose_seen = False
    alignment = None
    lost = False
    last_target = None
    previous_scored = None
    finite_count = supported = supported_suffix = scored_suffix = 0
    clock_failed = source_failed = 0
    duplicate_rows = out_of_order_rows = 0
    parameter = []
    errors = []
    rotations = []
    steps = []
    origin_query = None
    for row in rows:
        target = clock_ns(row['camera_source_ns'])
        ordered = last_target is None or target > last_target
        duplicate = target in seen
        duplicate_rows += duplicate
        out_of_order_rows += not ordered
        last_target = target
        seen.add(target)
        current_pose = pose(row)
        finite = row.get('state_contract_finite') is True and current_pose is not None
        finite_count += finite
        consumed = row.get('consumed_max_ns')
        temporal = (consumed is not None and target <= clock_ns(consumed) <= target + 10_000_000
                    and clock_ns(row['consumed_max_gap_ns']) <= 20_000_000
                    and clock_ns(row['emitted_host_steady_ns']) <= clock_ns(row['receipt_host_steady_ns']))
        epoch = row.get('source_epoch_ns')
        relative = row.get('relative_seconds')
        clock_pair = (isinstance(epoch, str) and epoch.isascii() and epoch.isdigit()
                      and 0 <= int(epoch) <= target and target - int(epoch) <= 120_000_000_000
                      and type(relative) in (int, float) and math.isfinite(relative)
                      and abs(relative - (target - int(epoch)) * 1e-9) <= 1e-12
                      and int(epoch) == source_epoch_ns)
        source = (ordered and target in expected and type(row.get('query')) is int and row['query'] == targets.index(target)
                  and clock_pair and type(row.get('revision')) is int and row['revision'] == 0 and row.get('identity_unique') is True
                  and row.get('pixels_valid') is True and row.get('consumed_mapping_unknown') is False
                  and row.get('native_acquisition_qualified') is False and row.get('physical_carry_qualified') is False
                  and (row['query'] == 0 or target - targets[row['query'] - 1] <= 250_000_000))
        if not source:
            lost = True
        # Warming statuses have no pose to anchor or lose. The first finite
        # emitted pose owns the only possible origin, even when its contract or
        # nearest-past truth fails; never retry a later origin.
        if finite and not first_pose_seen:
            first_pose_seen = True
            origin_query = row['query']
            origin_truth = nearest_past(target) if temporal and source and not lost else None
            if origin_truth:
                rotation = matmul(origin_truth[1], transpose(current_pose[0]))
                alignment = rotation, minus(origin_truth[2], rotate(rotation, current_pose[1]))
        if first_pose_seen and (not finite or not temporal or not source):
            lost = True
        if first_pose_seen:
            clock_failed += not temporal
            source_failed += not source
        bbox = row.get('bbox_fraction')
        eligible = (finite and temporal and source and not lost and type(bbox) in (int, float)
                    and math.isfinite(bbox) and .05 <= bbox <= 1
                    and type(row.get('current_ids')) is int and row['current_ids'] >= 30
                    and type(row.get('shared_ids')) is int and row['shared_ids'] >= 30)
        supported += eligible
        if target not in suffix:
            previous_scored = None
            continue
        supported_suffix += eligible
        k_metrics = calibration_metrics(row.get('K'), reference_k) if finite else None
        if k_metrics and not duplicate:
            parameter.append(k_metrics)
        reference = nearest_past(target) if eligible and alignment else None
        if reference is None:
            previous_scored = None
            continue
        transformed = plus(rotate(alignment[0], current_pose[1]), alignment[1])
        orientation = matmul(alignment[0], current_pose[0])
        errors.append(math.dist(transformed, reference[2]))
        rotations.append(rotation_error_degrees(orientation, reference[1]))
        scored_suffix += 1
        if previous_scored and row['query'] == previous_scored[0] + 1:
            steps.append(math.dist(minus(transformed, previous_scored[1]), minus(reference[2], previous_scored[2])))
        previous_scored = row['query'], transformed, reference[2]
    names = ('fx_relative_error', 'fy_relative_error', 'cx_absolute_error_px', 'cy_absolute_error_px', 'distortion_l2')
    cal = {name: summary([row[name] for row in parameter]) for name in names}
    cal['per_query_fixed49_ray_median_px'] = summary([row['fixed_ray_reprojection_px']['median'] for row in parameter])
    complete_unique_coverage = (len(rows) == 601 and seen == expected and duplicate_rows == 0 and out_of_order_rows == 0)
    recovered = (complete_unique_coverage and not lost and len(parameter) == 200 and supported_suffix >= 160
                 and cal['fx_relative_error']['median'] <= .05 and cal['fy_relative_error']['median'] <= .05
                 and cal['cx_absolute_error_px']['median'] <= 5 and cal['cy_absolute_error_px']['median'] <= 5
                 and cal['per_query_fixed49_ray_median_px']['median'] <= 2)
    return {'selected_queries': 601, 'suffix_queries': 200, 'emitted_query_rows': len(rows),
            'missing_queries': len(expected - seen), 'unexpected_queries': len(seen - expected),
            'duplicate_query_rows': duplicate_rows, 'out_of_order_query_rows': out_of_order_rows,
            'complete_unique_query_coverage': complete_unique_coverage,
            'finite_projectable_unique_suffix_models': len(parameter),
            'finite_pose_rows': finite_count, 'mechanically_supported_rows': supported,
            'supported_suffix_queries': supported_suffix, 'scored_suffix_queries': scored_suffix,
            'first_finite_pose_query': origin_query, 'first_origin_anchor_available': alignment is not None,
            'latched_contract_loss': lost, 'clock_failures_after_first_pose': clock_failed,
            'source_failures_after_first_pose': source_failed, 'position_error_m': summary(errors),
            'rotation_error_degrees': summary(rotations), 'consecutive_step_error_m': summary(steps),
            'calibration_suffix': cal, 'diagnostic_seed_recovery': recovered,
            'native_qualified_positions': 0, 'native_camera_calibration': None,
            'physical_carry_qualification': None,
            'limits': ['First finite emitted pose only; no later origin, scale or trajectory fit',
                       'Nearest-past reference within20ms only; no interpolation/future association',
                       'Software feature counts/finite poses are not native calibration or walking heading',
                       'Suffix remains causal sensor adaptation; not a frozen-parameter generalization benchmark']}
