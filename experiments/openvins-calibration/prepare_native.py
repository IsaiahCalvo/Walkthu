"""Prepare real dependency descriptors and guessed-K configurations, without CMake/data.

The stock package is preserved. Its imported targets expect every OpenCV runtime
inside the extracted development prefix; the isolated descriptor points eight
actual libraries to their existing installed files instead. No target has a stub
implementation. Configuration transforms retain source defaults except the
explicit, pre-data protocol changes.
"""
import argparse
import hashlib
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
COMPONENTS = ('core', 'imgproc', 'imgcodecs', 'features2d', 'flann', 'calib3d', 'video', 'highgui')
SEEDS = (0.25, 0.5, 1.0)


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def replace_scalar(text, name, value):
    pattern = re.compile(r'^(' + re.escape(name) + r':)[^\n]*$', re.M)
    if len(pattern.findall(text)) != 1:
        raise ValueError('Expected one scalar: ' + name)
    return pattern.sub(lambda m: m[1] + ' ' + value, text)


def seed_camera(source, fraction):
    if type(fraction) not in (int, float) or fraction not in SEEDS:
        raise ValueError('Undeclared focal seed')
    # Keep only camera0 and its original disclosed extrinsics/model/resolution;
    # neither parser is ever given the source's true intrinsic values.
    blocks = re.split(r'(?m)^cam1:', source)
    if len(blocks) != 2 or not re.search(r'^cam0:', blocks[0], re.M):
        raise ValueError('Unexpected source camera layout')
    text = blocks[0].rstrip() + '\n'
    if '  resolution: [512, 512]' not in text or '  distortion_model: equidistant' not in text:
        raise ValueError('Unexpected disclosed lens family/resolution')
    f = fraction * 512
    for name, value in [('intrinsics', f'[{f:.1f}, {f:.1f}, 255.5, 255.5]'),
                        ('distortion_coeffs', '[0.0, 0.0, 0.0, 0.0]'), ('cam_overlaps', '[]')]:
        pattern = re.compile(r'^(  ' + name + r':)[^\n]*$', re.M)
        if len(pattern.findall(text)) != 1:
            raise ValueError('Unexpected camera key: ' + name)
        text = pattern.sub(lambda m: m[1] + ' ' + value, text)
    return text


def estimator_config(source, refine):
    if type(refine) is not bool:
        raise ValueError('Calibration switch must be boolean')
    replacements = {
        'use_stereo': 'false', 'max_cameras': '1',
        'calib_cam_extrinsics': 'false', 'calib_cam_timeoffset': 'false',
        'calib_cam_intrinsics': str(refine).lower(), 'num_opencv_threads': '1',
        'relative_config_imucam': '"guessed-imucam.yaml"',
    }
    text = source
    for name, value in replacements.items():
        text = replace_scalar(text, name, value)
    # These are ROS visualizer output paths, unused by the ROS-free driver. Do
    # not leave a ground-truth path in a candidate configuration nevertheless.
    text = re.sub(r'^(?:filepath_(?:gt|est|std)|mask1):[^\n]*\n', '', text, flags=re.M)
    for key in ('multi_threading_pubs', 'multi_threading_subs'):
        if re.search(r'^' + key + ':', text, re.M):
            raise ValueError('Unexpected source scheduling override')
        text += key + ': false\n'
    return text


def real_opencv_descriptor(audit, include):
    closure = audit['resolved_elf_closure']
    lines = ['# Original local descriptor for actual audited OpenCV4.10 shared libraries.',
             'set(OpenCV_VERSION "4.10.0")', 'set(OpenCV_VERSION_MAJOR 4)',
             'set(OpenCV_VERSION_MINOR 10)', 'set(OpenCV_VERSION_PATCH 0)',
             'set(OpenCV_FOUND TRUE)', f'set(OpenCV_INCLUDE_DIRS "{include}")',
             'set(OpenCV_SHARED ON)']
    targets = []
    for component in COMPONENTS:
        target = 'opencv_' + component
        row = closure['lib' + target + '.so.410']
        path = Path(row['path'])
        if not path.is_file() or sha(path) != row['sha256'] or row['SONAME'] != 'lib' + target + '.so.410':
            raise ValueError('Actual OpenCV runtime changed: ' + component)
        if any(c in str(path) + str(include) for c in ('"', ';', '\n', '\r', '$')):
            raise ValueError('Unsafe CMake path')
        targets.append(target)
        lines += [f'if(NOT TARGET {target})', f'  add_library({target} SHARED IMPORTED)',
                  f'  set_target_properties({target} PROPERTIES IMPORTED_LOCATION "{path}"',
                  f'    INTERFACE_INCLUDE_DIRECTORIES "{include}")', 'endif()',
                  f'set(OpenCV_{component}_FOUND TRUE)']
    lines += ['set(OpenCV_LIB_COMPONENTS ' + ' '.join(targets) + ')',
              'set(OpenCV_LIBS ${OpenCV_LIB_COMPONENTS})',
              'set(OpenCV_LIBRARIES ${OpenCV_LIB_COMPONENTS})',
              'foreach(component IN LISTS OpenCV_FIND_COMPONENTS)',
              '  if(NOT TARGET "opencv_${component}")',
              '    set(OpenCV_FOUND FALSE)',
              '    set(OpenCV_NOT_FOUND_MESSAGE "Unaudited OpenCV component requested: ${component}")',
              '  endif()', 'endforeach()']
    return '\n'.join(lines) + '\n'


VERSION = '''# Match the actual major version; upstream's initial find_package(OpenCV 3) must fail.
set(PACKAGE_VERSION "4.10.0")
set(PACKAGE_VERSION_COMPATIBLE FALSE)
set(PACKAGE_VERSION_EXACT FALSE)
if(PACKAGE_FIND_VERSION_MAJOR EQUAL 4 AND NOT PACKAGE_FIND_VERSION VERSION_GREATER PACKAGE_VERSION)
  set(PACKAGE_VERSION_COMPATIBLE TRUE)
  if(PACKAGE_FIND_VERSION VERSION_EQUAL PACKAGE_VERSION)
    set(PACKAGE_VERSION_EXACT TRUE)
  endif()
endif()
'''


def prepare(external):
    external = external.resolve()
    source = external / 'source'
    prefix = external / 'native-prefix'
    audit_path = HERE / 'results/dependency-audit.json'
    audit = json.loads(audit_path.read_text())
    if audit['unresolved_sonames'] or audit['system_runtime_package_ownership_missing']:
        raise ValueError('Dependency closure unavailable')
    include = prefix / 'usr/include/opencv4'
    descriptor = external / 'opencv-real-eight'
    descriptor.mkdir(exist_ok=False)
    (descriptor / 'OpenCVConfig.cmake').write_text(real_opencv_descriptor(audit, include))
    (descriptor / 'OpenCVConfigVersion.cmake').write_text(VERSION)
    stock_dir = prefix / 'usr/lib/x86_64-linux-gnu/cmake/opencv4'
    stock = {p.name: sha(p) for p in sorted(stock_dir.glob('*.cmake'))}
    target_text = (stock_dir / 'OpenCVModules-release.cmake').read_text()
    imported = re.findall(r'IMPORTED_LOCATION_RELEASE "\$\{_IMPORT_PREFIX\}(/[^\"]+)"', target_text)
    missing = [str(prefix / 'usr' / name.lstrip('/')) for name in imported
               if not (prefix / 'usr' / name.lstrip('/')).exists()]
    if not missing:
        raise ValueError('Stock descriptor mismatch no longer reproduced; inspect setup')
    base = source / 'config/tum_vi'
    generated = []
    for fraction in SEEDS:
        for refine in (False, True):
            path = external / 'seed-configs' / f'focal-{fraction:g}-' / ('refine' if refine else 'frozen')
            path.mkdir(parents=True, exist_ok=False)
            (path / 'estimator_config.yaml').write_text(estimator_config((base / 'estimator_config.yaml').read_text(), refine))
            (path / 'guessed-imucam.yaml').write_text(seed_camera((base / 'kalibr_imucam_chain.yaml').read_text(), fraction))
            # Identical source priors/mask bytes for every seed. No source
            # camera YAML copied alongside to be accidentally read later.
            for name in ('kalibr_imu_chain.yaml', 'mask_tumvi0.png'):
                (path / name).write_bytes((base / name).read_bytes())
            generated.append({'focal_fraction': fraction, 'refine': refine,
                              'directory': str(path), 'files': {p.name: sha(p) for p in sorted(path.iterdir())}})
    return {'scope': 'Pre-data source-only configuration and real-library descriptor; no CMake/native execution',
            'checker_sha256': sha(__file__), 'protocol_sha256': sha(HERE / 'protocol.md'),
            'dependency_audit_sha256': sha(audit_path), 'stock_opencv_config_files': stock,
            'stock_imported_paths_absent_in_dev_prefix': missing,
            'stock_configure_attempted': False,
            'real_descriptor': {p.name: sha(p) for p in sorted(descriptor.iterdir())},
            'opencv_runtime_files': {c: audit['resolved_elf_closure']['libopencv_' + c + '.so.410'] for c in COMPONENTS},
            'seed_configs': generated,
            'limits': ['Not link/ABI execution proof; no benchmark rows opened',
                       'All guessed focal values are supplied priors, not recovered calibration',
                       'Original source true-K YAML never placed in candidate seed directories',
                       'Native smoke must assert BOTH manager and initializer maps match supplied seed before sensors']}


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--external', type=Path, required=True)
    p.add_argument('--output', type=Path, required=True)
    args = p.parse_args()
    args.output.write_text(json.dumps(prepare(args.external), indent=2, allow_nan=False) + '\n')
    print(sha(args.output))
