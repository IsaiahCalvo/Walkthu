#!/usr/bin/env python3
"""Read-only verified public RGB replay; independent truth scoring happens last."""
from __future__ import annotations
import argparse
import bisect
from collections import Counter, defaultdict
from decimal import Decimal, InvalidOperation
import hashlib
import json
from pathlib import Path
import platform
import time
import cv2
import numpy as np
from odometry import Calibration, MonocularOdometry

PROTOCOL_SHA256 = '2f63c9ef1b3123b52d712482f41464b979fa435e374e0d4dba12e46812e178df'
AMENDMENT_SHA256 = 'ca3584a6d1c05e9a096d199f2ed59684341db0e0532602bb8ff746c580fb502e'
SOURCES = {
    'desk': dict(directory='rgbd_dataset_freiburg1_desk', archive_bytes=344011403,
                 archive_sha256='e983d6830916e66dc4a46a71368046b149b283de87769690e7aa4e0b9483530c',
                 k=[517.3,516.5,318.6,255.3], distortion=[.2624,-.9531,-.0054,.0026,1.1633]),
    'planar': dict(directory='rgbd_dataset_freiburg3_nostructure_texture_far', archive_bytes=211008272,
                   archive_sha256='e4a921052d342fd52fac74509bb75f65149acbda3d31b25f36402041625fdba9',
                   k=[535.4,539.2,320.1,247.6], distortion=[0,0,0,0,0])}


def sha(path):
    digest = hashlib.sha256()
    with Path(path).open('rb') as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()


def calibration(sequence):
    fx, fy, cx, cy = SOURCES[sequence]['k']
    return Calibration('tum-publisher-rgb-' + sequence,
                       np.array([[fx,0,cx],[0,fy,cy],[0,0,1]], dtype=float),
                       np.array(SOURCES[sequence]['distortion'], dtype=float))


def verified_inputs(cache, sequence):
    source = SOURCES[sequence]
    archive = cache / (sequence + '.tgz')
    if archive.stat().st_size != source['archive_bytes'] or sha(archive) != source['archive_sha256']:
        raise ValueError('archive checksum or size mismatch')
    manifest_path = cache / (sequence + '-manifest.json')
    if manifest_path.stat().st_size > 2 * 1024 * 1024:
        raise ValueError('manifest too large')
    manifest = json.loads(manifest_path.read_text())
    if manifest['archive_sha256'] != source['archive_sha256']:
        raise ValueError('manifest archive mismatch')
    root = (cache / (sequence + '-extracted') / source['directory']).resolve()
    files = manifest['extraction']['files']
    def verify(relative):
        target = (root / relative).resolve()
        if root not in target.parents or target.is_symlink():
            raise ValueError('unsafe input path')
        expected = files[source['directory'] + '/' + relative]
        if target.stat().st_size != expected['bytes'] or sha(target) != expected['sha256']:
            raise ValueError('input checksum mismatch: ' + relative)
        return target, expected
    index, index_info = verify('rgb.txt')
    truth, truth_info = verify('groundtruth.txt')  # bytes hashed, poses NOT parsed here
    if index.stat().st_size > 1024 * 1024:
        raise ValueError('index too large')
    rows, row_hash = [], hashlib.sha256()
    for line in index.read_text().splitlines():
        if not line.strip() or line.startswith('#'):
            continue
        fields = line.split()
        if len(fields) != 2 or not fields[1].startswith('rgb/'):
            raise ValueError('malformed RGB index')
        try:
            value = Decimal(fields[0])
        except InvalidOperation as error:
            raise ValueError('malformed RGB source clock') from error
        if not value.is_finite():
            raise ValueError('nonfinite RGB source clock')
        path, info = verify(fields[1])
        row_hash.update((fields[0] + ' ' + fields[1] + ' ' + info['sha256'] + '\n').encode())
        rows.append((fields[0], path, fields[1]))
        if len(rows) > 5000:
            raise ValueError('RGB frame bound exceeded')
    if not rows:
        raise ValueError('empty RGB index')
    return rows, truth, dict(archive_sha256=source['archive_sha256'],
                            archive_bytes=source['archive_bytes'],
                            manifest_sha256=sha(manifest_path), rgb_index=index_info,
                            groundtruth=truth_info, rgb_rows_sha256=row_hash.hexdigest(),
                            rgb_frames=len(rows),
                            checksum_basis='observed-author-download-not-publisher-signed')


def fingerprint(results):
    digest = hashlib.sha256()
    for result in results:
        row = {key: (value.tolist() if isinstance(value, np.ndarray) else value)
               for key, value in result.items()}
        digest.update(json.dumps(row, sort_keys=True, allow_nan=False).encode() + b'\n')
    return digest.hexdigest()


def generate(rows, sequence, control='normal', mutate_after=None):
    cv2.setNumThreads(1)
    cv2.setRNGSeed(504)
    cal = calibration(sequence)
    estimator = MonocularOdometry(cal)
    timings, results = [], []
    first_image = None
    first_clock = rows[0][0]
    for index, (raw_clock, path, frame_id) in enumerate(rows):
        gray = cv2.imread(str(path), cv2.IMREAD_GRAYSCALE)
        if gray is not None:
            if np.any(cal.distortion):
                gray = cv2.undistort(gray, cal.matrix, cal.distortion, None, cal.matrix)
            if first_image is None:
                first_image = gray.copy()
            if control == 'frozen':
                gray = first_image.copy()
            elif control == 'blank' or (mutate_after is not None and index >= mutate_after):
                gray = np.zeros_like(gray)
        if control == 'duplicate':
            raw_clock = first_clock
        start = time.perf_counter()
        cpu_start = time.process_time()
        results.append(estimator.accept(raw_clock, gray, frame_id=frame_id,
                                        epoch='tum-' + sequence,
                                        frame='tum-' + sequence + '-rgb-undistorted',
                                        clock_domain='tum.rgb.unix-seconds',
                                        clock_semantics='publisher-image-timestamp'))
        timings.append(dict(wall_ms=(time.perf_counter() - start) * 1000,
                            process_cpu_ms=(time.process_time() - cpu_start) * 1000))
    return results, timings


def summarize(results, timings):
    states, reasons, segment_queries = Counter(), Counter(), defaultdict(list)
    segments, longest_count, longest_seconds, streak = [], 0, 0., []
    for index, result in enumerate(results):
        states[result['state']] += 1
        reasons[result['reason']] += 1
        segment_queries[result['segment']].append((index, result))
        if result['state'] == 'tracking':
            streak.append(result)
            longest_count = max(longest_count, len(streak))
            longest_seconds = max(longest_seconds, float(Decimal(streak[-1]['raw_clock']) - Decimal(streak[0]['raw_clock'])))
        else:
            streak = []
    for segment, queries in sorted(segment_queries.items()):
        emitted = [row for _, row in queries if row['state'] == 'tracking']
        segments.append(dict(segment=segment, queries=len(queries), tracking_queries=len(emitted),
                             tracking_duration_s=float(Decimal(emitted[-1]['raw_clock']) - Decimal(emitted[0]['raw_clock'])) if emitted else 0.,
                             initialization_latency_s=float(Decimal(emitted[0]['raw_clock']) - Decimal(queries[0][1]['raw_clock'])) if emitted else None))
    def timing_summary(key):
        values=[row[key] for row in timings]
        return dict(total=float(sum(values)), median=float(np.median(values)),
                    p95=float(np.percentile(values,95)), maximum=float(max(values)))
    return dict(queries=len(results), states=dict(states), reasons=dict(reasons),
                tracking_fraction=states['tracking'] / len(results), segments=segments,
                longest_contiguous_tracking_queries=longest_count,
                longest_contiguous_tracking_duration_s=longest_seconds,
                maximum_features=max(row['features'] for row in results),
                maximum_landmarks=max(row['landmarks'] for row in results),
                estimator_timing=dict(scope='accept() only; excludes RGB decode and undistortion',
                                      wall_latency_ms=timing_summary('wall_ms'),
                                      process_cpu_ms=timing_summary('process_cpu_ms')),
                result_fingerprint_sha256=fingerprint(results),
                scale='unknown-arbitrary-unit', metric_position=None, walking_heading=None)


def quaternion_rotation(values):
    x,y,z,w = values
    norm = np.linalg.norm(values)
    if not np.isfinite(norm) or norm <= 0:
        raise ValueError('invalid truth quaternion')
    x,y,z,w = np.array(values) / norm
    return np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],
                     [2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],
                     [2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])


def statistics(values):
    if not len(values):
        return None
    return dict(count=len(values), rmse=float(np.sqrt(np.mean(np.square(values)))),
                median=float(np.median(values)), p95=float(np.percentile(values,95)),
                maximum=float(np.max(values)), endpoint=float(values[-1]))


def score_after_generation(results, truth_path):
    """Oracle scorer only: no return channel to the estimator or future truth match."""
    truth_clocks, truth_poses = [], []
    for line in truth_path.read_text().splitlines():
        if not line.strip() or line.startswith('#'):
            continue
        fields = line.split()
        if len(fields) != 8:
            raise ValueError('malformed truth row')
        raw = Decimal(fields[0])
        if not raw.is_finite() or (truth_clocks and raw <= truth_clocks[-1]):
            raise ValueError('invalid truth clock order')
        numbers = np.array([float(x) for x in fields[1:]])
        if not np.all(np.isfinite(numbers)):
            raise ValueError('nonfinite truth pose')
        pose = np.eye(4)
        pose[:3,3] = numbers[:3]
        pose[:3,:3] = quaternion_rotation(numbers[3:])
        truth_clocks.append(raw)
        truth_poses.append(pose)
    tracked = [row for row in results if row['state'] == 'tracking']
    if not tracked:
        return dict(status='no-tracking-pose', matched=0, groundtruth_rows=len(truth_clocks))
    segment = tracked[0]['segment']
    first = [row for row in tracked if row['segment'] == segment]
    matched = []
    for row in first:
        clock = Decimal(row['raw_clock'])
        index = bisect.bisect_right(truth_clocks, clock) - 1
        if index >= 0 and clock - truth_clocks[index] <= Decimal('.02'):
            matched.append((row['pose'], truth_poses[index]))
    if not matched:
        return dict(status='no-nearest-past-reference', matched=0, first_segment=segment)
    estimated_origin, truth_origin = matched[0]
    alignment = truth_origin[:3,:3] @ estimated_origin[:3,:3].T
    orientation_errors, estimated_displacements, truth_displacements = [], [], []
    for estimated, truth in matched:
        delta_rotation = truth[:3,:3].T @ alignment @ estimated[:3,:3]
        orientation_errors.append(math_degrees_rotation(delta_rotation))
        estimated_displacements.append(alignment @ (estimated[:3,3] - estimated_origin[:3,3]))
        truth_displacements.append(truth[:3,3] - truth_origin[:3,3])
    estimated_displacements, truth_displacements = np.array(estimated_displacements), np.array(truth_displacements)
    denominator = float(np.sum(estimated_displacements ** 2))
    scalar = float(np.sum(estimated_displacements * truth_displacements) / denominator) if denominator > 1e-12 else None
    diagnostic = dict(label='offline oracle scale-aligned diagnostic; NOT metric positioning accuracy',
                      scalar_m_per_arbitrary_unit=scalar, estimator_scale_remains_unknown=True,
                      fitted_using_future_truth=True, errors_m=None)
    if scalar is not None and scalar > 0 and np.isfinite(scalar):
        diagnostic['errors_m'] = statistics(np.linalg.norm(scalar * estimated_displacements - truth_displacements, axis=1))
    else:
        diagnostic['status'] = 'no-positive-finite-scale-fit'
    return dict(status='scored-first-tracking-segment-only', first_segment=segment,
                first_segment_tracking_queries=len(first), matched=len(matched),
                matched_fraction_of_first_segment=len(matched)/len(first), groundtruth_rows=len(truth_clocks),
                orientation_alignment='first-matched-camera-only',
                orientation_error_degrees=statistics(orientation_errors),
                offline_scale_aligned_diagnostic=diagnostic)


def math_degrees_rotation(rotation):
    return float(np.degrees(np.arccos(np.clip((np.trace(rotation)-1)/2, -1, 1))))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--cache', type=Path, required=True)
    parser.add_argument('--sequence', choices=SOURCES, required=True)
    parser.add_argument('--controls', action='store_true', help='full-sequence frozen/blank/duplicate and suffix mutation')
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    own_root = Path(__file__).resolve().parent
    if own_root.parent.parent in args.output.resolve().parents:
        raise ValueError('write replay aggregates outside the Git checkout, review before copying')
    if sha(own_root/'protocol.md') != PROTOCOL_SHA256 or sha(own_root/'protocol-amendment.md') != AMENDMENT_SHA256:
        raise ValueError('frozen protocol bytes changed')
    rows, truth, inputs = verified_inputs(args.cache.resolve(), args.sequence)
    source_hashes = {p.name:sha(p) for p in own_root.glob('*.py')}
    started = time.perf_counter()
    results, timings = generate(rows, args.sequence)
    report = dict(schema='walkthu-monocular-odometry/v1', sequence=args.sequence,
                  protocol_sha256=PROTOCOL_SHA256, amendment_sha256=AMENDMENT_SHA256,
                  source_sha256=source_hashes,
                  runtime=dict(python=platform.python_version(),opencv=cv2.__version__,numpy=np.__version__,cpu_threads=1,rng_seed=504),
                  inputs=inputs, causal_generation=summarize(results,timings),
                  depth_used=False, groundtruth_used_in_estimator=False,
                  physical_phone_qualification=False, controls_requested=args.controls, controls={})
    if args.controls:
        for control in ('frozen','blank','duplicate'):
            controlled, control_timing = generate(rows, args.sequence, control)
            report['controls'][control] = summarize(controlled, control_timing)
            report['controls'][control]['pass'] = not any(row['state']=='tracking' for row in controlled)
        cutoff = min(100,len(rows)//2)
        changed, _ = generate(rows, args.sequence, mutate_after=cutoff)
        report['controls']['future_suffix_mutation'] = dict(prefix_queries=cutoff,
            original_prefix_sha256=fingerprint(results[:cutoff]), mutated_prefix_sha256=fingerprint(changed[:cutoff]),
            pass_=fingerprint(results[:cutoff]) == fingerprint(changed[:cutoff]))
    # Parsing ground-truth poses starts only after all causal estimator runs.
    report['independent_scorer'] = score_after_generation(results, truth)
    report['wall_elapsed_s'] = time.perf_counter()-started
    report['gates'] = dict(negative_and_causality_controls_pass=(all(
        row.get('pass',row.get('pass_',False)) for row in report['controls'].values()) if args.controls else None),
        source_files_unchanged=source_hashes == {p.name:sha(p) for p in own_root.glob('*.py')})
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_text(json.dumps(report,indent=2,sort_keys=True,allow_nan=False)+'\n')
    print(json.dumps(dict(sequence=args.sequence, output=str(args.output),
                         queries=len(rows),states=report['causal_generation']['states'],
                         output_sha256=sha(args.output), gates=report['gates']),sort_keys=True))
    if report['gates']['negative_and_causality_controls_pass'] is False or not report['gates']['source_files_unchanged']:
        raise SystemExit(1)  # The failed aggregate has already been saved.


if __name__ == '__main__':
    main()
