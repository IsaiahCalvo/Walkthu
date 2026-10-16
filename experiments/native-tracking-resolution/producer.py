"""MIT. Native sampler formula, authored 10Hz source-index envelope; no GT API."""
import csv
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import struct
import sys

for _name in ('OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','VECLIB_MAXIMUM_THREADS','NUMEXPR_NUM_THREADS','OPENCV_FOR_THREADS_NUM'):
    os.environ[_name] = '1'

HERE = Path(__file__).resolve().parent
DATA = Path('/workspace/scratch/basalt-public-replay-external/room1-extracted/dataset-room1_512_16')
COUNTS = {'nominal': 201, 'prefix': 101, 'empty': 1, 'frozen': 2}
CAPS = {'current120': (160, 120), 'prospective240': (320, 240)}
PIXEL_TRANSFORM = 'isotropic-floor-nearest-full512square-declared-noninteger-continuous-grid'


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def selection(case):
    if case not in COUNTS:
        raise ValueError('fixed-envelope-case')
    return list(range(0, 2 * COUNTS[case], 2))


def native_grid(width, height, crop, profile='current120'):
    """Exact positive-Int/Double arithmetic from pinned copyGray, no averaging."""
    if type(width) is not int or type(height) is not int or not 1 <= width <= 8192 or not 1 <= height <= 8192 or len(crop) != 4 or any(type(x) is not int for x in crop):
        raise ValueError('source-geometry')
    left, top, right, bottom = crop
    if not 0 <= left < right <= width or not 0 <= top < bottom <= height:
        raise ValueError('source-crop')
    if profile not in CAPS:
        raise ValueError('fixed-resolution-profile')
    maxw, maxh = CAPS[profile]
    cw, ch = right-left, bottom-top
    scale = min(1., maxw/cw, maxh/ch)
    ow, oh = max(1, int(cw*scale)), max(1, int(ch*scale))
    xs = [left + (2*x+1)*cw//(2*ow) for x in range(ow)]
    ys = [top + (2*y+1)*ch//(2*oh) for y in range(oh)]
    return ow, oh, xs, ys


def transform(image, profile='current120'):
    import numpy as np
    if image is None or image.dtype != np.uint16 or image.shape != (512, 512):
        raise ValueError('provided-source-uint16-512square')
    ow, oh, xs, ys = native_grid(512, 512, [0, 0, 512, 512], profile)
    if (ow, oh) != (CAPS[profile][1], CAPS[profile][1]):
        raise ValueError('native-fullsquare-output')
    # Sampling and integer division commute; native input is already Y8,
    # while this public source needs the separately declared u16→u8 conversion.
    return (image[np.ix_(ys, xs)]//256).astype(np.uint8)


def produce(case, profile):
    if profile not in CAPS:
        raise ValueError('fixed-resolution-profile')
    side = CAPS[profile][1]
    indices = selection(case)
    profiles = load('envelope_original_profiles', HERE.parent/'jsfeat-device-profiles/producer.py')
    observed = load('envelope_original_observed', HERE.parent/'native-worker-vio/public-observer-check/producer.py')
    import cv2
    cv2.setNumThreads(1)
    all_rows = profiles.camera_rows(DATA/'mav0/cam0/data.csv', indices[-1]+1)
    rows = [all_rows[index] for index in indices]
    first = None
    with (DATA/'mav0/imu0/data.csv').open() as source:
        raw = csv.reader(line for line in source if line.strip() and not line.startswith('#'))
        for ordinal, (camera, records) in enumerate(observed.paired_batches(rows, raw)):
            path = DATA/'mav0/cam0/data'/camera['filename']
            image_sha = hashlib.sha256(path.read_bytes()).hexdigest()
            pixels = transform(cv2.imread(str(path), cv2.IMREAD_UNCHANGED), profile)
            if hashlib.sha256(path.read_bytes()).hexdigest() != image_sha:
                raise ValueError('source-image-changed')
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
                    raise ValueError('actual-author-paired-IMU')
                pairs.append({'source_ns': accel['sourceClock']['value'], 'accel': accel['vector'], 'gyro': gyro['vector'],
                              'source_csv_ordinal': accel['ordinal']//2, 'accel_unit': 'm/s2', 'gyro_unit': 'rad/s',
                              'source_vector_frame': 'TUMVI-author-corrected-IMU-coordinate-frame'})
            body = pixels.tobytes()
            header = {key: camera[key] for key in ('source_ns', 'source_camera_index')}
            header.update(selected_ordinal=ordinal, width=side, height=side, bytes=len(body), control=case, imu=pairs,
                          available_source_ns=pairs[-1]['source_ns'], source_image_sha256=image_sha,
                          transformed_pixels_sha256=hashlib.sha256(body).hexdigest(), pixel_transform=PIXEL_TRANSFORM, resolution_profile=profile)
            encoded = json.dumps(header, separators=(',', ':'), allow_nan=False).encode()
            if len(encoded) > 16384:
                raise ValueError('bounded-header')
            sys.stdout.buffer.write(struct.pack('<I', len(encoded))+encoded+body)
            sys.stdout.buffer.flush()
            if sys.stdin.buffer.read(1) != b'A':
                raise ValueError('missing-completed-frontend-kernel-persist-ACK')


if __name__ == '__main__':
    if len(sys.argv) != 3:
        raise ValueError('fixed-case-argument')
    produce(sys.argv[1], sys.argv[2])
