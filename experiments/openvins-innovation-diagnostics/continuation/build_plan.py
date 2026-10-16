"""Five-action variant plan from pinned existing compile/Ninja metadata only."""
import json
from pathlib import Path
import shlex

CACHE = Path('/workspace/scratch/openvins-calibration-external/build-attempts/8b1ddb82-c6b5-4feb-9a62-7e74a5aaf1d4/build')
ORIGINAL_UPDATE = Path('/workspace/scratch/openvins-calibration-external/instrumented-source-preflight/ov_msckf/src/update')
UPDATER = 'CMakeFiles/ov_msckf_lib.dir/src/update/UpdaterMSCKF.cpp.o'
DRIVER = 'CMakeFiles/walkthu_calibration_driver.dir/walkthu_calibration_driver.cpp.o'
LIBRARY = 'libov_msckf_lib.so'
EXECUTABLE = 'walkthu_calibration_driver'


def edge(text, target):
    records = []
    lines = text.splitlines()
    for index, line in enumerate(lines):
        if line.startswith('build ' + target + ': '):
            head = shlex.split(line.split(': ', 1)[1])
            explicit = head[1:head.index('|')] if '|' in head else head[1:]
            variables = {}
            for body in lines[index + 1:]:
                if not body.startswith('  '): break
                key, value = body.strip().split(' = ', 1)
                if '$' in value: raise ValueError('Unexpected unresolved Ninja variable')
                variables[key] = value
            records.append((head[0], explicit, variables))
    if len(records) != 1: raise ValueError('Exact original Ninja edge missing/duplicate')
    return records[0]


def compilation(record, source, output, overlay):
    words = shlex.split(record['command'])
    if words[0] != '/usr/bin/g++' or words.count('-o') != 1 or words.count('-c') != 1 or any(flag in words for flag in ('-MD', '-MMD', '-MF', '-MT')):
        raise ValueError('Original simple compiler command changed')
    words[words.index('-o') + 1] = str(output)
    words[words.index('-c') + 1] = str(source)
    # Moved UpdaterMSCKF.cpp retains quoted basename includes for its unchanged
    # sibling headers, which the donor src-root include path cannot resolve.
    words[1:1] = ['-I' + str(overlay / 'ov_msckf/src'), '-I' + str(ORIGINAL_UPDATE),
                  '-MD', '-MF', str(output) + '.d', '-MT', str(output)]
    return words


def five_actions(cache, overlay, output):
    cache, overlay, output = Path(cache), Path(overlay), Path(output)
    rows = json.loads((cache / 'compile_commands.json').read_text())
    by_output = {row['output']: row for row in rows}
    if len(by_output) != len(rows) or UPDATER not in by_output or DRIVER not in by_output:
        raise ValueError('Original compiler database changed')
    ninja = (cache / 'build.ninja').read_text()
    shared_rule, objects, shared = edge(ninja, LIBRARY)
    exe_rule, driver_objects, executable = edge(ninja, EXECUTABLE)
    if (shared_rule != 'CXX_SHARED_LIBRARY_LINKER__ov_msckf_lib_Release' or
            exe_rule != 'CXX_EXECUTABLE_LINKER__walkthu_calibration_driver_Release' or
            len(objects) != 35 or len(set(objects)) != 35 or objects.count(UPDATER) != 1 or driver_objects != [DRIVER]):
        raise ValueError('Expected original35-library objects and single driver')
    updater = output / 'UpdaterMSCKF.o'
    observer = output / 'innovation_observer.o'
    driver = output / 'driver.o'
    library = output / LIBRARY
    binary = output / EXECUTABLE
    compiled = [
        ('compile-updater', compilation(by_output[UPDATER], overlay / 'ov_msckf/src/update/UpdaterMSCKF.cpp', updater, overlay), updater),
        ('compile-observer', compilation(by_output[UPDATER], overlay / 'ov_msckf/src/update/walkthu_innovation_observer.cpp', observer, overlay), observer),
        ('compile-driver', compilation(by_output[DRIVER], overlay / 'ov_msckf/walkthu_calibration_driver.cpp', driver, overlay), driver),
    ]
    reused = [cache / name for name in objects if name != UPDATER]
    linked_objects = [updater if name == UPDATER else cache / name for name in objects] + [observer]
    if shared.get('SONAME') != LIBRARY or shared.get('SONAME_FLAG') != '-Wl,-soname,':
        raise ValueError('Original shared SONAME changed')
    library_command = ['/usr/bin/g++', '-fPIC'] + shlex.split(shared['LANGUAGE_COMPILE_FLAGS']) + [
        '-Wl,--dependency-file=' + str(library) + '.d', '-shared', '-Wl,-soname,' + LIBRARY, '-o', str(library)
    ] + list(map(str, linked_objects)) + shlex.split(shared['LINK_LIBRARIES'])
    original_link = shlex.split(executable['LINK_LIBRARIES'])
    if original_link.count(LIBRARY) != 1: raise ValueError('Original executable library dependency differs')
    changed_link = [str(library) if word == LIBRARY else word.replace(str(cache), str(output)) for word in original_link]
    executable_command = ['/usr/bin/g++'] + shlex.split(executable['FLAGS']) + [
        '-rdynamic', '-Wl,--dependency-file=' + str(binary) + '.d', str(driver), '-o', str(binary)
    ] + changed_link
    actions = [{'name': name, 'argv': argv, 'output': str(path), 'dependency_file': str(path) + '.d'} for name, argv, path in compiled]
    actions += [{'name': 'link-library', 'argv': library_command, 'output': str(library), 'dependency_file': str(library) + '.d'},
                {'name': 'link-driver', 'argv': executable_command, 'output': str(binary), 'dependency_file': str(binary) + '.d'}]
    return {'actions': actions, 'reused_library_objects': list(map(str, reused)), 'binary': str(binary), 'library': str(library)}


def make_dependencies(text, expected_target):
    if len(text) > 8 * 1024**2: raise ValueError('Dependency text byte cap')
    logical = text.replace('\\\n', ' ')
    result = None
    for line in logical.splitlines():
        if not line.strip(): continue
        if ': ' in line:
            target, body = line.split(': ', 1)
        elif line.endswith(':'):
            target, body = line[:-1], ''
        else: raise ValueError('Unsupported dependency syntax')
        target_words = shlex.split(target)
        if target_words == [str(expected_target)]:
            if result is not None: raise ValueError('Duplicate output dependency rule')
            result = shlex.split(body)
        elif body.strip(): raise ValueError('Unexpected dependency target with inputs')
    if not result or len(result) != len(set(result)): raise ValueError('Missing/duplicate emitted dependencies')
    return result
