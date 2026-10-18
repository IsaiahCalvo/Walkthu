# SPDX-License-Identifier: MIT
"""Feature-only adapter for the frozen magnetic index, before any BBG access.

Importing this module does not load a matcher. No function accepts reference paths.
The execution owner must supply the exactly checked unchanged engine, immutable source bodies,
complete-source receipt and a resource guard. It is not a standalone runtime GO.
"""
from collections import Counter
from contextlib import contextmanager
from dataclasses import dataclass, replace
from fractions import Fraction
import csv
import hashlib
import json
import math
import os
from pathlib import Path
import stat
import sys
import types

from empirical_inventory_gate import (FEATURE_IDS, FEATURE_LENGTHS,
    FEATURE_COMPRESSED_LENGTHS, SEAL_PROTOCOL_V2, digest, is_sha, reference_scope_v2,
    validate_reference_gate)
from empirical_reference import Window, Query, close_inventory, MAX_WINDOWS

FIELDS = ('rm3100_time_ns', 'cal_rm3100_x', 'cal_rm3100_y', 'cal_rm3100_z',
          'rm3100_x', 'rm3100_y', 'rm3100_z')
MAX_LINE = 65536
MAX_ROWS = 1_000_000
MATCHER_PINS = {
    'detector': ('magnetic-revisit/detector.py', 'f135f20efd6fc885fd3a73db51a3a47023171836d3a746912ebb740c942ad5fe'),
    'candidate': ('magnetic-speed-reversal/candidate.py', '760176697e2fcafe9d1ad80755f092de50e7efc28e81fadfeb0447fe90562c5d'),
    '_uav_feature_engine': ('nclt-magnetic-reference/engine.py', '1acfc116d2567f53d8bba437c32b6a163b3b50098893c627fcaa0b7c450a70b0'),
}


@contextmanager
def load_frozen_engine(experiments_root):
    """Execute the same checked small source bytes, including transitive imports.

    NumPy/runtime/stdlib closure needs the execution owner's separate qualification.
    A historical source's sys.path insertion is restored on exit. Concurrent loads
    in one interpreter are unsupported, as in the existing baseline loader.
    """
    root = Path(experiments_root)
    cached = {}
    for name, (relative, expected) in MATCHER_PINS.items():
        with (root / relative).open('rb') as stream:
            body = stream.read(65537)
        if len(body) > 65536 or digest(body) != expected:
            raise ValueError('unchanged matcher/transitive source identity required')
        cached[name] = body
    previous = {name: sys.modules.get(name) for name in MATCHER_PINS}
    old_path = sys.path[:]
    try:
        for name, (relative, _) in MATCHER_PINS.items():
            module = types.ModuleType(name)
            module.__file__ = str(root / relative)
            sys.modules[name] = module
            exec(compile(cached[name], module.__file__, 'exec'), module.__dict__)
        yield sys.modules['_uav_feature_engine']
    finally:
        sys.path[:] = old_path
        for name, old in previous.items():
            if old is None:
                sys.modules.pop(name, None)
            else:
                sys.modules[name] = old


@dataclass(frozen=True)
class SuppliedProfile:
    clock_id: str = 'author_rm3100_driver_epoch_ns_no_residual_bound'
    sensor_frame: str = 'author_logged_calibrated_RM3100_axes_no_world_rotation'
    unit: str = 'uT_current_primary_driver_declaration'
    calibration_state: str = 'provided_author_logged_profile_first32_scalar_compatible_only'
    calibration_parameter_training_independence: object = None
    historical_hardware_attestation: object = None
    qualified_relocation: bool = False


SOURCE = SuppliedProfile()


def clock_ns(text):
    """Do not round nanoseconds into an integer microsecond matcher timeline."""
    text = text.strip()
    if not text.isascii() or not text.isdigit() or len(text) > 24 or int(text) == 0:
        raise ValueError('RM3100 exact positive integer epoch-ns required; raw row withheld')
    return int(text)


def rows_from_complete_maggie(stream, expected_bytes, expected_sha, engine, counts, guard):
    """Hash the SAME complete byte stream; numerically read only RM3100 fields.

    Co-resident estimated/radio/GPS/optical values remain unused text. A source
    schema or clock failure fails the run, never selects replacement valid rows.
    Duplicate/backward clocks and magnetic failures reach the unchanged builder.
    """
    hasher = hashlib.sha256()
    consumed = 0

    def line():
        nonlocal consumed
        value = stream.readline(MAX_LINE + 1)
        if len(value) > MAX_LINE:
            raise ValueError('bounded complete source line exceeded')
        consumed += len(value)
        if consumed > expected_bytes:
            raise ValueError('complete source grew beyond sealed length')
        hasher.update(value)
        guard()
        return value

    header = next(csv.reader([line().decode('ascii')], strict=True))
    names = [value.strip() for value in header]
    if (len(names) != 124 or len(set(names)) != 124 or any(not name for name in names)
            or any(names.count(name) != 1 for name in FIELDS)):
        raise ValueError('actual124-field Maggie schema and unique declared magnetic columns required')
    positions = [names.index(name) for name in FIELDS]
    for row_index in range(MAX_ROWS + 1):
        body = line()
        if not body:
            break
        if row_index == MAX_ROWS:
            raise ValueError('complete source row budget exceeded')
        fields = next(csv.reader([body.decode('ascii')], strict=True))
        if len(fields) != len(header):
            raise ValueError('complete source row width differs; raw row withheld')
        raw_time = fields[positions[0]]
        ns = clock_ns(raw_time)
        try:
            vector = tuple(float(fields[i]) for i in positions[1:4])
            raw = tuple(float(fields[i]) for i in positions[4:])
            valid = all(math.isfinite(x) for x in vector + raw) and any(x != 0 for x in raw)
            magnitude = math.hypot(*vector) if valid else None
            if magnitude is not None and not math.isfinite(magnitude):
                magnitude = None
        except ValueError:
            magnitude = None
        counts['source_rows'] += 1
        counts['invalid_magnetic_rows'] += int(magnitude is None)
        # Fraction is exact even if the logged source ns is not divisible by1000.
        # The unchanged engine only compares/subtracts clock values, never NumPy.
        yield engine.ClockSample(row_index, raw_time, Fraction(ns, 1000), magnitude)
    if consumed != expected_bytes or hasher.hexdigest() != expected_sha:
        raise ValueError('complete parsed source byte identity differs')
    counts['complete_source_eof_and_sha_held'] += 1


def feature_windows(engine, samples, counts, episode):
    """Adapt metadata only; cadence, segmentation and numeric values are unchanged."""
    for original in engine.emit_windows(samples, counts):
        window = replace(original, source=SOURCE)
        identity = Window(episode + ':w' + str(window.id), episode, SOURCE.clock_id,
                          tuple(clock_ns(sample.raw_time_text) for sample in window.samples))
        yield window, identity


def durable_bytes(path, body):
    with path.open('xb') as stream:
        stream.write(body)
        stream.flush()
        os.fsync(stream.fileno())


def claim_empty_output_directory(path):
    """The execution owner may already have created its fresh output directory."""
    path.mkdir(exist_ok=True)
    if path.is_symlink() or not path.is_dir() or any(path.iterdir()):
        raise ValueError('fresh empty producer output directory required; existing files preserved')


def produce(engine, feature_root, receipt_bytes, output, producer_source_sha256, guard):
    """Complete fixed test2 enrollment/test3 query universe; never query-enroll.

    Inputs/outputs are external. This freezes every emitted training window,
    every heldout decision including low-information/unknown, and a separate
    training-retention diagnostic. No coordinate/reference argument exists.
    """
    feature_root, output = Path(feature_root), Path(output)
    if not feature_root.resolve().is_relative_to(Path('/dev/shm')) or not output.resolve().is_relative_to(Path('/dev/shm')):
        raise ValueError('raw sources and private inventory must remain external under /dev/shm')
    if len(receipt_bytes) > 8 * 1024**2:
        raise ValueError('bounded complete feature-source receipt required')
    receipt = json.loads(receipt_bytes)
    if (receipt.get('status') != 'passed' or receipt.get('phase') != 'features'
            or tuple(m['id'] for m in receipt.get('members', [])) != FEATURE_IDS
            or any(receipt.get(name) is not True for name in ('source_pre_held', 'source_post_held', 'source_final_held'))
            or receipt.get('content_parsed') is not False or receipt.get('optical_rows_parsed') is not False
            or receipt.get('error') is not None
            or receipt.get('oom_deltas') != {'oom': 0, 'oom_kill': 0, 'oom_group_kill': 0}):
        raise ValueError('fixed complete feature-only receipt required')
    for member, size, compressed in zip(receipt['members'], FEATURE_LENGTHS, FEATURE_COMPRESSED_LENGTHS):
        if (member.get('expanded_bytes') != size or member.get('compressed_bytes') != compressed
                or member.get('name') != '20220414_researchData/flight_data/' + member['id'] + '.csv'
                or member.get('crc32_verified') is not True or member.get('deflate_eof_verified') is not True
                or not is_sha(member.get('expanded_observed_sha256')) or not is_sha(member.get('compressed_observed_sha256'))):
            raise ValueError('both fixed complete feature bodies must be verified before parsing')
    if hashlib.sha256(Path(__file__).read_bytes()).hexdigest() != producer_source_sha256:
        raise ValueError('exact reviewed producer source required')
    claim_empty_output_directory(output)
    index = engine.Index()
    training, queries = [], []
    counts = {'test2': Counter(), 'test3': Counter()}
    lookup = {}
    frozen = None
    for episode, member, expected_size in zip(('test2', 'test3'), receipt['members'], FEATURE_LENGTHS):
        path = feature_root / (member['id'] + '.csv')
        if episode == 'test3':
            frozen = tuple(index.rows)
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
        with os.fdopen(fd, 'rb') as stream:
            info = os.fstat(stream.fileno())
            if member.get('expanded_bytes') != expected_size or info.st_size != expected_size or not stat.S_ISREG(info.st_mode):
                raise ValueError('fixed complete regular feature member length required')
            samples = rows_from_complete_maggie(stream, expected_size, member['expanded_observed_sha256'], engine, counts[episode], guard)
            for window, identity in feature_windows(engine, samples, counts[episode], episode):
                guard()
                target = training if episode == 'test2' else queries
                if len(target) >= MAX_WINDOWS:
                    raise ValueError('complete window universe exceeds declared2048 cap')
                useful = engine.informative(window)
                counts[episode]['emitted_windows'] += 1
                if episode == 'test2':
                    training.append(identity)
                    lookup[id(window)] = identity
                    if useful:
                        index.enroll(window)
                        counts[episode]['enrolled_informative_windows'] += 1
                    else:
                        counts[episode]['low_information'] += 1
                    continue
                status, pair = index.query(window, 'verification') if useful else ('low_information', None)
                if tuple(index.rows) != frozen:
                    raise ValueError('heldout query mutated frozen training index')
                old_id = None
                if pair is not None:
                    # Pair.source has a historical NCLT default. It is not source
                    # evidence and is never copied into this inventory or seal.
                    if status != 'candidate' or pair.current_us != window.end_us or pair.phase != 'verification' or pair.direction not in ('forward', 'reverse'):
                        raise ValueError('actual candidate identity differs')
                    matches = [old for old, _, _ in frozen if pair.prior_us == (old.start_us if pair.direction == 'reverse' else old.end_us)]
                    if len(matches) != 1:
                        raise ValueError('candidate anchor must identify one frozen training window')
                    old_id = lookup[id(matches[0])].id
                queries.append(Query(identity, status, old_id))
                counts[episode]['status:' + status] += 1
    if counts['test2']['complete_source_eof_and_sha_held'] != 1 or counts['test3']['complete_source_eof_and_sha_held'] != 1:
        raise ValueError('both feature source streams must reach verified EOF')
    inventory = close_inventory(training, queries)
    seal = {'protocol': SEAL_PROTOCOL_V2, 'closed': True, 'inventory_sha256': digest(inventory),
            'feature_receipt_sha256': digest(receipt_bytes), 'source_streams_consumed_complete': True,
            'optical_reference_accessed': False, 'training_episode': 'test2', 'query_episode': 'test3',
            'verification_enrollment': False, 'producer_source_sha256': producer_source_sha256,
            'feature_source_sha256': {m['id']: m['expanded_observed_sha256'] for m in receipt['members']},
            'source_context': SOURCE.__dict__, 'complete_emitted_training_windows': len(training),
            'retained_informative_training_windows': len(index.rows), 'all_query_statuses_retained': True,
            'metric_scoring_allowed': False, 'physical_FPR': None, 'automaticFixAuthorized': False,
            'clock_arithmetic': 'exact Fraction(integer_source_ns,1000), no source timestamp rounding',
            'evaluation_mode': 'logical_frozen_prior_episode_index_test2_to_test3',
            'first_ever_walk_accuracy_validated': False,
            'online_within_walk_learning_validated': False,
            'mandatory_owner_survey_required': False,
            'raw_clock_epoch_chronology_attested': False,
            'cross_device_sync_error_bound_ns': None,
            'numeric_configuration': 'unchanged source-pinned Config and engine thresholds before reference access',
            'matcher_default_pair_source_ignored_as_non_evidence': True}
    seal['required_matcher_source_sha256'] = {relative: expected for relative, expected in MATCHER_PINS.values()}
    seal['reference_access_scope'] = reference_scope_v2()
    seal_bytes = json.dumps(seal, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()
    guard()
    validate_reference_gate(receipt_bytes, inventory, seal_bytes)
    if hashlib.sha256(Path(__file__).read_bytes()).hexdigest() != producer_source_sha256:
        raise ValueError('producer source changed before durable seal')
    durable_bytes(output / 'private-feature-inventory.json', inventory)
    durable_bytes(output / 'feature-only-seal.json', seal_bytes)
    fd = os.open(output, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)
    return {'status': 'feature-inventory-sealed', 'inventory_sha256': digest(inventory),
            'seal_sha256': digest(seal_bytes), 'counts': {key: dict(value) for key, value in counts.items()},
            'training_windows': len(training), 'query_windows': len(queries),
            'frozen_training_index': True, 'verification_enrollment': False,
            'reference_accessed': False, 'physical_FPR': None, 'automaticFixAuthorized': False}
