# SPDX-License-Identifier: MIT
"""Strict RM3100 raw-row adapter, NOT a calibrated matcher input adapter.

Names and units are guided by pinned public MIT logger/driver source. Matching
actual 2022 headers and historic executable semantics remain separate tasks.
Never read estimated X/Y/Z or mocap attitude into a magnetic feature.
"""
import csv
from dataclasses import dataclass
import math
import re


def textual_header(first_line):
    """Preserve text column names, including one explicit terminal CSV padding field.

    Classify rejects without returning numeric field contents. The public logger
    writes terminal commas; dropping that field would falsify the source schema.
    This does not guess column meaning or time units.
    """
    columns = next(csv.reader([first_line]))
    bad = []
    if not 1 <= len(columns) <= 512:
        raise ValueError('bounded header column count')
    for i, value in enumerate(columns):
        name = value.strip()
        if not name and i == len(columns) - 1:
            continue
        if not name:
            bad.append({'column_index': i, 'class': 'empty_internal_column'})
        elif len(name) > 128:
            bad.append({'column_index': i, 'class': 'oversized_column'})
        elif any(ord(c) < 32 or ord(c) > 126 for c in name):
            bad.append({'column_index': i, 'class': 'unsupported_encoding_or_control'})
        elif re.match(r'[+\-.0-9]', name):
            bad.append({'column_index': i, 'class': 'numeric_first_line_column'})
        elif not re.match(r'[A-Za-z_]', name):
            bad.append({'column_index': i, 'class': 'unsupported_leading_punctuation'})
    return columns if not bad else None, bad


@dataclass(frozen=True)
class RawMagneticRow:
    row: int
    source_ns: int
    vector_ut: tuple
    magnitude_ut: float
    status: str
    calibrated: bool = False
    clock_error_bound_ns: object = None


def raw_rm3100(stream):
    reader = csv.reader(stream)
    names = [x.strip() for x in next(reader)]
    required = ('rm3100_time_ns', 'rm3100_x', 'rm3100_y', 'rm3100_z')
    if len(set(names)) != len(names) or any(x not in names for x in required):
        raise ValueError('explicit raw RM3100 source fields required; no alias inference')
    indices = [names.index(x) for x in required]
    previous = None
    for number, values in enumerate(reader):
        if number >= 100_000 or len(values) != len(names):
            raise ValueError('bounded complete CSV rows required')
        timestamp = values[indices[0]].strip()
        if not re.fullmatch(r'[0-9]+', timestamp):
            raise ValueError('exact integer epoch-ns source time required; no float/wrap inference')
        source_ns = int(timestamp)
        vector = tuple(float(values[i]) for i in indices[1:])
        if any(not math.isfinite(x) for x in vector):
            raise ValueError('finite raw vector required')
        magnitude = math.hypot(*vector)
        if not math.isfinite(magnitude):
            raise ValueError('finite magnitude required')
        if previous is not None and source_ns <= previous:
            status = 'unknown_duplicate_or_backward_source_time'
        elif source_ns == 0 or magnitude == 0:
            # Public driver error paths zero the magnetic vector; raw CSV has no
            # independent success bit. Preserve unknown rather than valid zero.
            status = 'unknown_zero_or_failed_read'
        else:
            status = 'observed_raw_uncalibrated'
        # A regression cannot lower the watermark and make a previously seen
        # source instant look new. A real clock reset needs a new recording.
        previous = source_ns if previous is None else max(previous, source_ns)
        yield RawMagneticRow(number, source_ns, vector, magnitude, status)
