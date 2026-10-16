"""Copy verified original source, adding only auditable metadata/build wiring.

No CMake/compiler/data execution. Every replacement is exact/count-guarded;
the emitted unified patch allows independent review before native execution.
"""
import argparse
import difflib
import hashlib
import json
import shutil
from pathlib import Path
from acquire_source import validate_body

HERE = Path(__file__).resolve().parent


def replace_exact(text, old, new, count=1):
    if text.count(old) != count:
        raise ValueError('Upstream instrumentation anchor mismatch')
    return text.replace(old, new)


def changed(path, text):
    if path == 'ov_msckf/src/state/Propagator.h':
        text = replace_exact(text, '#include "utils/sensor_data.h"', '#include "utils/sensor_data.h"\n#include "utils/walkthu_imu_observer.h"')
        anchor = '    // time-distance lambda\n'
        text = replace_exact(text, anchor,
                             '    walkthu_audit::observe_raw_imu(imu_1.timestamp);\n'
                             '    walkthu_audit::observe_raw_imu(imu_2.timestamp);\n' + anchor)
    elif path == 'ov_msckf/src/state/Propagator.cpp':
        anchor = '      prop_data.push_back(imu_data.at(i));'
        text = replace_exact(text, anchor, '      walkthu_audit::observe_raw_imu(imu_data.at(i).timestamp);\n' + anchor, 2)
    elif path == 'ov_init/src/static/StaticInitializer.cpp':
        text = replace_exact(text, '#include "StaticInitializer.h"',
                             '#include "StaticInitializer.h"\n#include "utils/walkthu_imu_observer.h"')
        # Observe at the first actual numeric acceleration-use loop, after both
        # windows pass the original size guard, not when a packet is ingested.
        for window in ('window_1to0', 'window_2to1'):
            anchor = f'  for (const ImuData &data : {window}) {{\n    a_avg_'
            if text.count(anchor) != 1:
                raise ValueError('Static initializer numeric-use anchor mismatch')
            text = text.replace(anchor, f'  for (const ImuData &data : {window}) {{\n'
                                '    walkthu_audit::observe_raw_imu(data.timestamp);\n    a_avg_')
    elif path == 'ov_msckf/cmake/ROS1.cmake':
        # The unchanged upstream recursive ov_core glob includes observer.cpp.
        anchor = 'target_include_directories(ov_msckf_lib PUBLIC src/)'
        text = replace_exact(text, anchor, anchor + '\nadd_executable(walkthu_calibration_driver walkthu_calibration_driver.cpp)\n'
                             'target_link_libraries(walkthu_calibration_driver ov_msckf_lib ${thirdparty_libraries})\n')
    return text


def prepare(external, generation='initial'):
    original = external / 'source'
    if not generation or any(c not in 'abcdefghijklmnopqrstuvwxyz0123456789-' for c in generation):
        raise ValueError('Invalid source generation identity')
    target = external / ('instrumented-source-' + generation)
    if target.exists():
        raise ValueError('Instrumented tree already exists; retain immutable attempt')
    allowlist = json.loads((HERE / 'source-allowlist.json').read_text())
    rows = allowlist['files']
    # Validate all source bodies before the first copy, then exact replacement
    # counts before writing any instrumented source.
    bodies = {row['path']: (original / row['path']).read_bytes() for row in rows}
    for row in rows:
        validate_body(row, bodies[row['path']])
    masks = json.loads((HERE / 'mask-allowlist.json').read_text())
    for row in masks['files']:
        validate_body(row, (original / row['path']).read_bytes())
    edits = {}
    for path in ('ov_msckf/src/state/Propagator.h', 'ov_msckf/src/state/Propagator.cpp',
                 'ov_init/src/static/StaticInitializer.cpp', 'ov_msckf/cmake/ROS1.cmake'):
        edits[path] = changed(path, bodies[path].decode())
    patch = ''.join(''.join(difflib.unified_diff(bodies[path].decode().splitlines(True), text.splitlines(True),
                                               fromfile='original/' + path, tofile='instrumented/' + path))
                    for path, text in edits.items())
    target.mkdir()
    for path, body in bodies.items():
        destination = target / path
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(edits[path].encode() if path in edits else body)
    for name in ('mask_tumvi0.png', 'mask_tumvi1.png'):
        shutil.copyfile(original / 'config/tum_vi' / name, target / 'config/tum_vi' / name)
    for source, dest in [('observer.h', 'ov_core/src/utils/walkthu_imu_observer.h'),
                         ('observer.cpp', 'ov_core/src/utils/walkthu_imu_observer.cpp'),
                         ('driver.cpp', 'ov_msckf/walkthu_calibration_driver.cpp')]:
        shutil.copyfile(HERE / source, target / dest)
    (external / 'observer-source.patch').write_text(patch)
    return {'scope': 'Pre-data metadata-only source copy/patch; no configure/compiler/native/data execution',
            'instrumented_source_directory': str(target),
            'patch_sha256': hashlib.sha256(patch.encode()).hexdigest(),
            'modified_original_paths': list(edits),
            'added_original_files': ['observer.h', 'observer.cpp', 'driver.cpp'],
            'instrumented_source_hashes': {str(p.relative_to(target)): hashlib.sha256(p.read_bytes()).hexdigest()
                                           for p in sorted(target.rglob('*')) if p.is_file()},
            'consumption_scope': ['Static initializer acceleration/gyro mean windows after original size checks',
                                  'Propagator actual direct raw copies and interpolation source endpoints',
                                  'Disabled dynamic initializer, ZUPT and no fast-propagation caller'],
            'limits': ['Observed identity is actual numeric-use metadata, not physical/acquisition qualification',
                       'Buffer ingestion is separately retained and never counted as consumption',
                       'All original numerical expressions/control flow retained; observer allocates bounded-per-input identity sets']}


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--external', type=Path, required=True)
    p.add_argument('--generation', default='initial')
    p.add_argument('--output', type=Path, required=True)
    args = p.parse_args()
    args.output.write_text(json.dumps(prepare(args.external.resolve(), args.generation), indent=2, allow_nan=False) + '\n')
