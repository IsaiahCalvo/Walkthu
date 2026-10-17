# SPDX-License-Identifier: MIT
"""Strict RM3100 raw-row adapter, NOT a calibrated matcher input adapter.

Names and units are guided by pinned public MIT logger/driver source. Matching
actual 2022 headers and historic executable semantics remain separate tasks.
Never read estimated X/Y/Z or mocap attitude into a magnetic feature.
"""
import csv
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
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


@dataclass(frozen=True)
class RawGroundstationRow:
    row: int
    receipt_epoch_ns: int
    wrapped_radio_time_text: str
    xyz_source: tuple
    tracking_valid: bool
    ntp_offset_ms_text: str
    status: str
    optical_capture_ns: object = None
    clock_error_bound_ns: object = None
    coordinate_unit: object = None


def raw_groundstation(stream):
    """Actual observed17-field BBG header, exact epoch us -> ns, no clock fitting.

    Coordinates retain source units/frame unknown here; caller must qualify the
    author's unit/frame declaration before constructing metric ReferenceRow.
    uint32 u_Time is preserved as text, never unwrapped or used instead of epoch.
    """
    expected = ('Quad 1', 'u_Time', 'x', 'y', 'z', 'qx', 'qy', 'qz', 'qw',
                'trackingValid', 'state', 'w1[1]', 'w1[2]', 'w1[3]',
                'time_Since_Epoch_us', 'ntpOffset_ms', '')
    reader = csv.reader(stream)
    if tuple(x.strip() for x in next(reader)) != expected:
        raise ValueError('actual BBG17 header required; no guessed aliases/body selection')
    previous = None
    for number, values in enumerate(reader):
        if number >= 100_000 or len(values) != len(expected):
            raise ValueError('bounded full BBG rows required')
        cells = [x.strip() for x in values]
        if cells[0] or cells[-1] or not re.fullmatch(r'[0-9]+', cells[14]):
            raise ValueError('explicit padding and integer epoch-us source required')
        if cells[9] not in ('0', '1'):
            raise ValueError('explicit binary source tracking flag required')
        xyz = tuple(float(cells[i]) for i in (2, 3, 4))
        if any(not math.isfinite(x) for x in xyz):
            raise ValueError('finite supplied source coordinates required')
        try:
            offset = Decimal(cells[15])
            if not offset.is_finite():
                raise ValueError('finite NTP offset text required; not a clock error bound')
        except InvalidOperation:
            raise ValueError('NTP offset text malformed') from None
        ns = int(cells[14]) * 1000
        valid = cells[9] == '1'
        status = 'observed_groundstation_receipt'
        if previous is not None and ns <= previous:
            status = 'unknown_duplicate_or_backward_receipt_time'
        elif ns == 0:
            status = 'unknown_zero_receipt_time'
        elif not valid:
            status = 'unknown_optical_tracking'
        previous = ns if previous is None else max(previous, ns)
        yield RawGroundstationRow(number, ns, cells[1], xyz, valid, cells[15], status)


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
