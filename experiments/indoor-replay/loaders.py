"""Read original logs without silently assuming shared axes or timestamp epochs."""
import hashlib
import json
import math
from pathlib import Path
import zipfile

from model import Event, Recording, Reference

G = 9.80665
DEFAULT_MEMBER = "IPIN2025_T3_TrainingTrial23_session01_SA52.txt"


def _sha(data):
    return hashlib.sha256(data).hexdigest()


def load_ipin(path, member=DEFAULT_MEMBER, reference_member=None):
    path = Path(path)
    reference_raw = None
    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as archive:
            matches = [n for n in archive.namelist() if n.endswith('/' + member)]
            if len(matches) != 1:
                raise ValueError('Choose one exact IPIN member basename')
            raw = archive.read(matches[0])
            if reference_member:
                labels = [n for n in archive.namelist() if n.endswith('/' + reference_member)]
                if len(labels) != 1:
                    raise ValueError('Choose one exact reference CSV basename')
                reference_raw = archive.read(labels[0])
    else:
        raw = path.read_bytes()
    events, refs = [], []
    origin = None
    counts = {}
    for line_no, line in enumerate(raw.decode('utf-8-sig').splitlines(), 1):
        if not line or line.startswith('%'):
            continue
        f = line.split(';')
        tag, t = f[0], float(f[1])
        if not math.isfinite(t):
            raise ValueError(f'Invalid timestamp at line {line_no}')
        counts[tag] = counts.get(tag, 0) + 1
        if tag == 'POSI':
            # Actual file includes a counter; the abbreviated annex omits it.
            lat, lon, floor = float(f[3]), float(f[4]), int(f[5])
            if origin is None:
                origin = lat, lon
            x = math.radians(lon-origin[1])*6371000*math.cos(math.radians(origin[0]))
            y = math.radians(lat-origin[0])*6371000
            refs.append(Reference(t, x, y, floor))
            continue
        v, native = {}, None
        if tag in ('ACCE', 'GYRO', 'MAGN', 'MAGU', 'AHRS', 'PRES', 'LIGH', 'STEP'):
            native = float(f[2])
        if tag in ('ACCE', 'GYRO', 'MAGN'):
            v = dict(zip(('x', 'y', 'z'), map(float, f[3:6])))
            v.update(unit={'ACCE': 'm/s^2', 'GYRO': 'rad/s', 'MAGN': 'uT'}[tag],
                     frame='android_device_axes_unregistered')
        elif tag == 'MAGU':
            v = dict(zip(('x', 'y', 'z'), [float(f[i]) for i in (3, 5, 7)]))
            v.update(unit='uT', frame='android_device_axes_unregistered',
                     bias=[float(f[i]) for i in (4, 6, 8)])
        elif tag == 'PRES':
            v = {'hpa': float(f[3]), 'reference': 'ambient_absolute_not_floor'}
        elif tag == 'STEP':
            v = {'count': float(f[3]), 'semantics': 'cumulative_counter'}
        elif tag == 'AHRS':
            v = {'device_yaw_rad': math.radians(float(f[5])),
                 'heading_provenance': 'android_AHRS_device_yaw_not_walk_heading',
                 'frame': 'unregistered_to_floorplan'}
        elif tag == 'WIFI':
            native = float(f[2])
            v = {'id': f[4], 'rssi_dbm': float(f[6]), 'frequency_raw': float(f[5]),
                 'frequency_unit': 'not_assumed_from_mislabeled_header'}
        elif tag == 'BLE4':
            v = {'id': f[3], 'rssi_dbm': float(f[4]), 'protocol': f[2]}
        elif tag == 'LIGH':
            v = {'lux': float(f[3])}
        elif tag == 'SOUN':
            v = {'spl_db': float(f[4])}
        else:
            v = {'unparsed_tag': tag}
        kind = {'ACCE':'acceleration','GYRO':'gyro','MAGN':'magnetic',
                'MAGU':'magnetic_uncalibrated','PRES':'pressure','STEP':'steps',
                'AHRS':'orientation','WIFI':'wifi','BLE4':'ble','LIGH':'light',
                'SOUN':'sound_level'}.get(tag, tag.lower())
        events.append(Event(t, kind, v, 'IPIN2025_Android', native, t,
                            f'ipin:{line_no}', f))
    if reference_raw is not None:
        if refs:
            raise ValueError('Do not silently mix inline and held-out reference labels')
        origin = None
        for line in reference_raw.decode('utf-8-sig').splitlines():
            if not line.strip():
                continue
            f = line.split(',')
            t, lon, lat, floor = float(f[0]), float(f[1]), float(f[2]), int(f[3])
            if origin is None:
                origin = lat, lon
            x = math.radians(lon-origin[1])*6371000*math.cos(math.radians(origin[0]))
            y = math.radians(lat-origin[0])*6371000
            refs.append(Reference(t,x,y,floor))
    events.sort(key=lambda e: e.t)
    refs.sort(key=lambda r: r.t)
    return Recording(events, refs, {
        'source': 'IPIN2025_Android', 'sha256': _sha(raw), 'raw_counts': counts,
        'sensor_clock': 'native sensor seconds: epoch differs from common app receipt seconds',
        'axis_registration': 'unknown; no walk heading inferred from device AHRS',
        'truth': 'sparse POSI landmarks, not continuous path',
    })


def load_iphone(path):
    raw = Path(path).read_bytes()
    obj = json.loads(raw)
    if obj.get('format') != 'walkthu-motion-check/v1':
        raise ValueError('Unsupported owner trace format')
    units = obj.get('device', {}).get('units', {})
    events = []
    for index, row in enumerate(obj['events']):
        t = float(row['elapsedMs']) / 1000
        if not math.isfinite(t):
            raise ValueError('Invalid receipt timestamp')
        tag, d = row['type'], row.get('data', {})
        native = d.get('timestamp') if isinstance(d, dict) else None
        v = {}
        kind = tag
        if tag in ('acceleration', 'gyroscope', 'magnetometer', 'magnetometerUncalibrated'):
            unit_key = 'magnetometer' if tag.startswith('magnetometer') else tag
            expected = {'acceleration':'g','gyroscope':'rad/s','magnetometer':'microtesla'}[unit_key]
            if units.get(unit_key) != expected:
                raise ValueError(f'Unknown {tag} unit: {units.get(unit_key)}')
            factor = G if tag == 'acceleration' else 1
            v = {axis: float(d[axis])*factor for axis in ('x','y','z')}
            v.update(unit='m/s^2' if tag == 'acceleration' else 'rad/s' if tag == 'gyroscope' else 'uT',
                     frame='expo_device_axes_unregistered')
            kind = {'gyroscope':'gyro','magnetometer':'magnetic',
                    'magnetometerUncalibrated':'magnetic_uncalibrated'}.get(tag, tag)
        elif tag == 'barometer':
            if units.get('pressure') != 'hPa':
                raise ValueError('Unknown pressure unit')
            kind = 'pressure'
            v = {'hpa':float(d['pressure']), 'relative_altitude_m':d.get('relativeAltitude'),
                 'reference':'ambient_absolute_not_floor'}
        elif tag == 'steps':
            v = {'count':float(d['steps']), 'semantics':'cumulative_counter'}
        elif tag == 'motion':
            native = d.get('acceleration', {}).get('timestamp')
            if units.get('motionAcceleration') != 'm/s^2' or units.get('motionRotation') != 'rad' or units.get('motionRotationRate') != 'deg/s':
                raise ValueError('Unknown compound motion units')
            v = {'correlated_with_raw_sensors':True,
                 'acceleration_m_s2':{a:float(d['acceleration'][a]) for a in ('x','y','z')},
                 'acceleration_including_gravity_m_s2':{a:float(d['accelerationIncludingGravity'][a]) for a in ('x','y','z')},
                 'rotation_rad':{a:float(d['rotation'][a]) for a in ('alpha','beta','gamma')},
                 'rotation_rate_rad_s':{a:math.radians(float(d['rotationRate'][a])) for a in ('alpha','beta','gamma')},
                 'heading_provenance':'device_rotation_not_walk_heading',
                 'frame':'expo_device_axes_unregistered'}
        elif tag in ('checkpoint', 'app-state', 'stop'):
            # A checkpoint's free text is not a surveyed location or floor label.
            v = {'has_annotation':tag == 'checkpoint'}
        else:
            v = {'not_used_by_baseline':True}
        events.append(Event(t, kind, v, 'owner_iPhone_Expo', native, t,
                            f'iphone:{index}', row))
    events.sort(key=lambda e: e.t)
    return Recording(events, [], {
        'source':'owner_iPhone_Expo', 'units_in_recording':units,
        'native_clock':'preserved as supplied, never assumed equal to receipt clock',
        'axis_registration':'unknown; device orientation is not walk heading',
        'truth':'none: free-text checkpoints are not positional ground truth',
        'dropped_events_reported':obj.get('droppedEvents'),
        'original_clock':obj.get('initialClock'),
    })
