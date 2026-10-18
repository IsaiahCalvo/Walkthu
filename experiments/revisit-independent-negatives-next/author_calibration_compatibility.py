# SPDX-License-Identifier: MIT
"""First32 source-body positions; fixed author arithmetic, no fitting or poses.

SOURCE READY, not run against any actual row. Mathematical coefficients follow
the pinned MIT RM3100 small-angle model; serialization follows its current MIT
logger %.4lf. Both historical capture-build and calibration applicability remain
unestablished. Outputs contain counts only, never sensor/coefficient values.
"""
from collections import Counter
import csv
from decimal import Decimal, InvalidOperation
from fractions import Fraction
import re

PROTOCOL = 'author-rm3100-first32-body-compatibility-v1'
POSITIONS = 32
HALF_QUANTUM = Fraction(1, 20_000)  # Fixed before any actual body/calibration values.


def parameters(data):
    if not isinstance(data, bytes) or len(data) > 4096:
        raise ValueError('bounded parameter source required')
    try:
        tokens = data.decode('ascii').split()
        if len(tokens) != 10 or tokens[0] != '1' or any(len(t) > 64 for t in tokens):
            raise ValueError('one sensor and nine whitespace parameters required')
        decimal = tuple(Decimal(t) for t in tokens[1:])
        if not all(t.is_finite() for t in decimal):
            raise ValueError('finite parameters required')
        if any(len(t.as_tuple().digits) > 64 or abs(t.as_tuple().exponent) > 64 or abs(t.adjusted()) > 64 for t in decimal):
            raise ValueError('bounded decimal representation required; no giant rational allocation')
        result = tuple(Fraction(t) for t in decimal)
        if any(t == 0 for t in result[:3]):
            raise ValueError('nonzero fixed diagonal required')
        return result
    except (UnicodeError, InvalidOperation):
        raise ValueError('unknown parameter source schema') from None


def transform(raw, p):
    """Exact rational real arithmetic, same fixed operation dependency as author.

    No angles, coefficients or scale are inferred from logged data. This is not
    bitwise emulation of an unobserved C compiler/runtime/floating-point mode.
    """
    a, b, c, x0, y0, z0, rho, phi, lam = p
    x = -(x0 - raw[0]) / a
    y = -(y0 - raw[1] + b * rho * x) / b
    z = -(z0 - raw[2] + c * lam * x + c * phi * y) / c
    return x, y, z


def tolerance(p):
    """Output log half-quantum + sum(abs(Mij))*input log half-quantum.

    This is a necessary axis-wise serialization envelope; joint three-axis
    feasibility, coefficient rounding and historical floating-point error are
    not certified. No empirical epsilon or fitted residual threshold is used.
    """
    a, b, c, _, _, _, rho, phi, lam = p
    matrix = ((1 / a, 0, 0), (-rho / a, 1 / b, 0),
              ((phi * rho - lam) / a, -phi / b, 1 / c))
    return tuple(HALF_QUANTUM * (1 + sum(abs(x) for x in row)) for row in matrix)


def logged_four_places(text):
    value = text.strip()
    if not re.fullmatch(r'[+-]?[0-9]{1,32}\.[0-9]{4}', value):
        raise ValueError('declared four-decimal logger schema required')
    return Fraction(Decimal(value))


def audit(prefix, calibration):
    """Use a separately authorized retained prefix; NEVER scan past body31.

    The prefix may be transport-truncated. Only newline-terminated source rows
    count as available. Missing/truncated/invalid positions remain explicit in32.
    Actual sensor-prefix bytes and calibration coefficients stay external.
    """
    if not isinstance(prefix, bytes) or len(prefix) > 65536:
        raise ValueError('retained bounded prefix required')
    result = {'protocol': PROTOCOL, 'counts': {'selected_body_positions': POSITIONS},
              'calibration_applied_to_matcher': False, 'parameter_applicability': 'unknown',
              'parameter_training_independence': 'unknown', 'calibration_accuracy': 'unknown',
              'physical_accuracy_qualified': False, 'physical_FPR': None,
              'optical_pose_used': False, 'historical_floating_build_attested': False,
              'tolerance_basis': 'fixed %.4lf half-quantum propagated through author matrix; necessary axis envelopes only'}
    counts = Counter(result['counts'])
    try:
        p = parameters(calibration)
        bounds = tolerance(p)
    except ValueError:
        counts['unknown_calibration_positions'] = POSITIONS
        result['counts'] = dict(counts)
        return result
    lines = prefix.splitlines(keepends=True)
    if not lines or not lines[0].endswith((b'\n', b'\r')):
        counts['unknown_header_positions'] = POSITIONS
        result['counts'] = dict(counts)
        return result
    try:
        header = next(csv.reader([lines[0].decode('ascii')], strict=True))
        names = [x.strip() for x in header]
    except (UnicodeError, csv.Error):
        names = []
    required = ('rm3100_time_ns', 'rm3100_x', 'rm3100_y', 'rm3100_z',
                'cal_rm3100_x', 'cal_rm3100_y', 'cal_rm3100_z')
    if len(set(names)) != len(names) or any(x not in names for x in required):
        counts['unknown_header_positions'] = POSITIONS
        result['counts'] = dict(counts)
        return result
    indices = [names.index(x) for x in required]
    previous = None
    rows = lines[1:POSITIONS + 1]
    for line in rows:
        if not line.endswith((b'\n', b'\r')):
            counts['unavailable_truncated_prefix_positions'] += 1
            continue
        counts['available_body_positions'] += 1
        try:
            cells = next(csv.reader([line.decode('ascii')], strict=True))
            if len(cells) != len(names):
                raise ValueError('source width')
            stamp = cells[indices[0]].strip()
            if not re.fullmatch(r'[0-9]{1,24}', stamp) or int(stamp) == 0:
                counts['unknown_source_clock_positions'] += 1
                continue
            ns = int(stamp)
            duplicate = previous is not None and ns <= previous
            previous = ns if previous is None else max(previous, ns)
            if duplicate:
                counts['duplicate_or_backward_source_positions'] += 1
                continue
            raw = tuple(logged_four_places(cells[i]) for i in indices[1:4])
            logged = tuple(logged_four_places(cells[i]) for i in indices[4:])
            if all(x == 0 for x in raw):
                counts['unknown_zero_or_failed_raw_positions'] += 1
                continue
        except (UnicodeError, ValueError, csv.Error):
            counts['invalid_source_schema_positions'] += 1
            continue
        predicted = transform(raw, p)
        counts['compared_positions'] += 1
        if all(x == 0 for x in logged):
            counts['logged_calibration_all_zero_positions'] += 1
        compatible = [abs(x - y) <= bound for x, y, bound in zip(predicted, logged, bounds)]
        counts['axes_inside_serialization_envelope'] += sum(compatible)
        counts['all_axes_inside_positions' if all(compatible) else 'outside_envelope_positions'] += 1
    counts['unavailable_missing_prefix_positions'] = POSITIONS - len(rows)
    categories = ('unknown_source_clock_positions', 'duplicate_or_backward_source_positions',
                  'unknown_zero_or_failed_raw_positions', 'invalid_source_schema_positions',
                  'compared_positions', 'unavailable_truncated_prefix_positions',
                  'unavailable_missing_prefix_positions')
    if sum(counts[k] for k in categories) != POSITIONS:
        raise AssertionError('first32 position conservation')
    result['counts'] = dict(counts)
    return result
