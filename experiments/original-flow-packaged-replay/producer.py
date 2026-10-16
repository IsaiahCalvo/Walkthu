"""MIT. Fixed chronological room1 gray8 + raw first-later IMU, one ACK/frame."""
import os
for _key in ("OMP_NUM_THREADS","OPENBLAS_NUM_THREADS","MKL_NUM_THREADS","NUMEXPR_NUM_THREADS","OPENCV_FOR_THREADS_NUM"):os.environ[_key]="1"
import csv
import hashlib
import importlib.util
import json
from pathlib import Path
import struct
import sys

HERE = Path(__file__).resolve().parent
DATA = Path('/workspace/scratch/basalt-public-replay-external/room1-extracted/dataset-room1_512_16')
COUNTS = {'nominal': 201, 'prefix': 101, 'empty': 1, 'frozen': 2}


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def transform(image):
    import numpy as np
    if image is None or image.dtype != np.uint16 or image.shape != (512, 512):
        raise ValueError('provided-source-uint16-512square')
    indices = (2*np.arange(240, dtype=np.int64)+1)*512//480
    return (image[np.ix_(indices, indices)]//256).astype(np.uint8)


def produce(case):
    if case not in COUNTS:
        raise ValueError('fixed-long-prefix-case')
    profiles = load('quota_original_profiles', HERE.parent/'jsfeat-device-profiles/producer.py')
    observed = load('quota_original_observed', HERE.parent/'native-worker-vio/public-observer-check/producer.py')
    import cv2
    cv2.setNumThreads(1)
    rows = profiles.camera_rows(DATA/'mav0/cam0/data.csv', COUNTS[case])
    # Reuse exact original int64/parser/first-strictly-later pairing. No clock
    # interpolation, GT access, camera lookahead or decoding of later images.
    first = None
    with (DATA/'mav0/imu0/data.csv').open() as source:
        raw = csv.reader(line for line in source if line.strip() and not line.startswith('#'))
        for camera, records in observed.paired_batches(rows, raw):
            path = DATA/'mav0/cam0/data'/camera['filename']
            image_sha = hashlib.sha256(path.read_bytes()).hexdigest()
            pixels = transform(cv2.imread(str(path), cv2.IMREAD_UNCHANGED))
            if hashlib.sha256(path.read_bytes()).hexdigest() != image_sha:
                raise ValueError('image-identity-changed')
            if case == 'empty':
                pixels.fill(0)
            if case == 'frozen':
                if first is None:
                    first = pixels.copy()
                pixels = first
            pairs = []
            for index in range(0, len(records), 2):
                accel, gyro = records[index:index+2]
                if accel['signal'] != 'acceleration' or gyro['signal'] != 'gyroscope' or accel['sourceClock'] != gyro['sourceClock']:
                    raise ValueError('raw-author-paired-IMU-contract')
                pairs.append({'source_ns': accel['sourceClock']['value'], 'accel': accel['vector'], 'gyro': gyro['vector'],
                              'source_csv_ordinal': accel['ordinal']//2, 'accel_unit': 'm/s2', 'gyro_unit': 'rad/s',
                              'source_vector_frame': 'TUMVI-author-corrected-IMU-coordinate-frame'})
            body = pixels.tobytes()
            header = {k: camera[k] for k in ('source_ns', 'source_camera_index')}
            header.update(width=240, height=240, bytes=len(body), control=case, imu=pairs,
                          available_source_ns=pairs[-1]['source_ns'], source_image_sha256=image_sha,
                          transformed_pixels_sha256=hashlib.sha256(body).hexdigest())
            encoded = json.dumps(header, separators=(',', ':'), allow_nan=False).encode()
            if len(encoded) > 16384:
                raise ValueError('header-cap')
            sys.stdout.buffer.write(struct.pack('<I', len(encoded))+encoded+body)
            sys.stdout.buffer.flush()
            if sys.stdin.buffer.read(1) != b'A':
                raise ValueError('missing-completed-frontend-kernel-persistence-ACK')


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise ValueError('fixed-case-argument')
    produce(sys.argv[1])
