"""Narrow camera0/IMU-only staging. No reference paths, labels or camera K read.

This module may be imported by authored tests without opening benchmark files.
Actual stage() invocation is gated by the separately reviewed replay freeze.
"""
import csv
import hashlib
import json
import math
import os
from pathlib import Path
import shutil
import time

QUERY_COUNT = 601
MAX_STAGE_SECONDS = 180
MAX_DERIVATIVE_BYTES = 1024**3
MAX_INDEX_BYTES = 128 * 1024**2
MAX_SCALAR_TEXT = 128
MAX_IMAGE_BYTES = 2 * 1024**2


def check_deadline(deadline):
    if deadline is not None and time.monotonic() > deadline:
        raise ValueError('Stage deadline exceeded')


def sha(path, deadline=None):
    h = hashlib.sha256()
    with Path(path).open('rb') as stream:
        while block := stream.read(65536):
            check_deadline(deadline)
            h.update(block)
    return h.hexdigest()


def exact_clock(text):
    if not text or not text.isascii() or not text.isdigit() or int(text) > 2**63 - 1:
        raise ValueError('Malformed raw int64 clock')
    return int(text)


def camera_prefix(index, deadline=None):
    check_deadline(deadline)
    if Path(index).stat().st_size > MAX_INDEX_BYTES:
        raise ValueError('Source camera index exceeds frozen size bound')
    rows = []
    with Path(index).open() as stream:
        for row in csv.reader(line for line in stream if line.strip() and not line.startswith('#')):
            check_deadline(deadline)
            if len(row) != 2:
                raise ValueError('Malformed camera index')
            ns = exact_clock(row[0])
            name = row[1]
            if (not name or len(name) > 128 or Path(name).name != name or name in ('.', '..') or
                    any(c in name for c in ('\t', '\n', '\r', '\\'))):
                raise ValueError('Unsafe camera filename')
            if rows and ns <= rows[-1][0]:
                raise ValueError('Nonincreasing source camera clock')
            rows.append((ns, name))
            if len(rows) == QUERY_COUNT:
                break
    if len(rows) != QUERY_COUNT:
        raise ValueError('Missing frozen camera prefix')
    return rows


def inertial_prefix(index, final_target, output, sidecar, deadline=None):
    check_deadline(deadline)
    if Path(index).stat().st_size > MAX_INDEX_BYTES:
        raise ValueError('Source inertial index exceeds frozen size bound')
    count = 0
    last = first = None
    with Path(index).open('rb') as stream, Path(output).open('xb') as target, Path(sidecar).open('x') as identities:
        for line_index, body in enumerate(stream):
            check_deadline(deadline)
            if not body.strip() or body.startswith(b'#'):
                continue
            row = next(csv.reader([body.decode('ascii').rstrip('\r\n')]))
            if len(row) != 7:
                raise ValueError('Malformed inertial row')
            ns = exact_clock(row[0])
            if last is not None and ns <= last or count >= 100000:
                raise ValueError('Nonincreasing/oversize inertial prefix')
            for field in row[1:]:
                try:
                    value = float(field)
                except ValueError:
                    raise ValueError('Malformed source inertial scalar') from None
                if len(field) > MAX_SCALAR_TEXT or not math.isfinite(value) or any(c in field for c in ('\t', '\n', '\r')):
                    raise ValueError('Invalid original inertial value')
            # Keep source scalar text; do not round, correct, resample or shift.
            target.write(('\t'.join(row) + '\n').encode('ascii'))
            identities.write(json.dumps({'ordinal': count, 'source_line_index': line_index,
                                         'source_ns': str(ns), 'original_csv_row_sha256': hashlib.sha256(body).hexdigest()}) + '\n')
            if first is None:
                first = ns
            last = ns
            count += 1
            if ns > final_target:
                break
    if count < 2 or last <= final_target:
        raise ValueError('Missing final interpolation bracket')
    return {'samples': count, 'first_source_ns': str(first), 'last_source_ns': str(last),
            'input_tsv_sha256': sha(output, deadline), 'source_identity_sidecar_sha256': sha(sidecar, deadline)}


def stage(dataset, target):
    started = time.monotonic()
    deadline = started + MAX_STAGE_SECONDS
    dataset = Path(dataset).resolve()
    target = Path(target).resolve()
    # No directory walk over dataset, reference search or calibration read.
    camera_index = dataset / 'mav0/cam0/data.csv'
    imu_index = dataset / 'mav0/imu0/data.csv'
    cameras = camera_prefix(camera_index, deadline)
    if target.exists():
        raise ValueError('Narrow candidate stage already exists')
    if shutil.disk_usage(target.parent).free < MAX_DERIVATIVE_BYTES:
        raise ValueError('Derivative reservation unavailable before stage writes')
    target.mkdir()
    image_directory = target / 'images'
    image_directory.mkdir()
    image_hashes = []
    with (target / 'camera.tsv').open('x') as output:
        for ns, name in cameras:
            check_deadline(deadline)
            source_image = dataset / 'mav0/cam0/data' / name
            if not source_image.is_file() or source_image.is_symlink() or source_image.stat().st_size > MAX_IMAGE_BYTES:
                raise ValueError('Missing exact source image')
            image = image_directory / name
            image.symlink_to(source_image)
            image_hashes.append({'source_ns': str(ns), 'filename': name, 'sha256': sha(source_image, deadline)})
            output.write(str(ns) + '\t' + str(image) + '\n')
    imu = inertial_prefix(imu_index, cameras[-1][0], target / 'imu.tsv', target / 'imu-source-identities.jsonl', deadline)
    if int(imu['first_source_ns']) > cameras[0][0]:
        raise ValueError('No original IMU prefix before first camera; no invented backfill')
    epoch = min(cameras[0][0], int(imu['first_source_ns']))
    if cameras[-1][0] - epoch > 120_000_000_000:
        raise ValueError('Prefix outside frozen native relative-time bound')
    (target / 'source-images.json').write_text(json.dumps(image_hashes, indent=2) + '\n')
    result = {'scope': 'Exact first601 source camera0 images and original inertial prefix through final later bracket only',
              'queries': QUERY_COUNT, 'source_epoch_ns': str(epoch), 'camera_source_targets_ns': [str(row[0]) for row in cameras],
              'camera_index_sha256': sha(camera_index, deadline), 'source_imu_index_sha256': sha(imu_index, deadline),
              'camera_tsv_sha256': sha(target / 'camera.tsv'), 'source_images_manifest_sha256': sha(target / 'source-images.json'),
              'inertial': imu, 'wall_s': time.monotonic() - started,
              'no_reference_or_calibration_opened': True, 'no_resampling_or_imu_correction': True,
              'image_transform': 'Driver reads original512x512 uint16 grayscale then integer-divides each pixel by256; no geometry transform',
              'source_clock': 'TUMVI-export-author-shared-nanoseconds-center-of-image-exposure',
              'source_frame': 'author-corrected-IMU-frame; exact disclosed camera-IMU model prior',
              'source_units': {'gyro': 'rad/s', 'accelerometer': 'm/s^2 gravity-included'},
              'native_acquisition_qualified': False}
    (target / 'stage.json').write_text(json.dumps(result, indent=2, allow_nan=False) + '\n')
    check_deadline(deadline)
    return result
