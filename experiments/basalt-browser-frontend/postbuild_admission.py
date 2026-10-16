"""MIT separate post-compilation artifact authority, never historical build success.

The two failed build receipts and all older guards remain immutable. This
branch may admit only the observed linked bytes/current dependencies for the
unchanged seven authored jobs, after independent artifact/source review.
"""
import argparse
import importlib.util
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('unchanged_seven_job_controller', HERE / 'runtime_admission.py')
controller = importlib.util.module_from_spec(spec)
spec.loader.exec_module(controller)
stage = controller.continuation
original = stage.original
RESULTS = HERE / 'results'
SOURCE_FREEZE = HERE / 'postbuild-method-freeze.json'
ARTIFACTS = RESULTS / 'postbuild-artifacts.json'
AUDIT = RESULTS / 'postbuild-artifacts-independent-audit.json'
SEAL = RESULTS / 'postbuild-runtime-seal.json'
RESULT_NAME = 'postbuild-admitted-native-runtime.json'
AUTHORITY = 'post-compilation-pinned-artifacts-and-current-runtime-only'
SYSTEM_TBB = '/lib/x86_64-linux-gnu/libtbb.so.12'
SYSTEM_TBB_SHA = '134b73cd640bf9ae6b8b7e266332a421bd19f892ce428032b4c173eefeecde0c'
SOURCE_FILES = [HERE / n for n in ['postbuild_admission.py', 'postbuild-admission-method.md',
                                  'test_postbuild_admission.py', 'runtime-method-freeze.json',
                                  'continuation-freeze.json', 'native-freeze.json']]
SOURCE_FILES += [RESULTS / n for n in ['native-build.json', 'continuation-build.json',
                                     'continuation-execution-manifest.json',
                                     'continuation-actual-closure-review.json']]
sha = stage.sha


def write_new(path, value):
    payload = json.dumps(value, indent=2) + '\n'
    if len(payload.encode()) > 1024 * 1024:
        raise ValueError('Postbuild metadata exceeds1MiB')
    with path.open('x') as output:
        output.write(payload)


def require_failure_history(native, continuation):
    if native.get('passed') is not False or native.get('status') != 'failed' or native['steps'][-1]['exit_code'] != 124:
        raise ValueError('Original timed-out build must remain failed')
    if continuation.get('passed') is not False or continuation.get('status') != 'failed' or continuation.get('child', {}).get('exit_code') != 0:
        raise ValueError('Linked continuation must remain failed, never forged passed')
    if not 0 < continuation['inclusive_wall_s'] <= 180:
        raise ValueError('Observed continuation did not satisfy its separate budget')
    return {'original_measured_child_wall_s': sum(x['wall_s'] for x in native['steps']),
            'continuation_inclusive_wall_s': continuation['inclusive_wall_s'],
            'charged_historical_wall_s': sum(x['wall_s'] for x in native['steps']) + continuation['inclusive_wall_s'],
            'charged_scope': 'original measured child sum plus separate continuation inclusive wall; original unmeasured metadata not subtracted',
            'both_build_statuses_remain_failed': True}


def source_freeze():
    history = require_failure_history(json.loads((RESULTS / 'native-build.json').read_text()),
                                      json.loads((RESULTS / 'continuation-build.json').read_text()))
    write_new(SOURCE_FREEZE, {'authority': AUTHORITY, 'historically_fully_preattested_build': False,
                             'files_sha256': stage.hash_files(SOURCE_FILES), 'history': history,
                             'new_postcompile_runtime_supplement': {SYSTEM_TBB: SYSTEM_TBB_SHA},
                             'unchanged_jobs': controller.JOBS, 'runtime_charged_cap_s': 30,
                             'native_qualified_positions': 0})


def verify_source():
    frozen = json.loads(SOURCE_FREEZE.read_text())
    if frozen.get('authority') != AUTHORITY or frozen.get('historically_fully_preattested_build') is not False:
        raise ValueError('Postbuild authority must not rewrite historical attestation')
    if set(frozen['files_sha256']) != {str(p) for p in SOURCE_FILES}:
        raise ValueError('Complete additive method/history source pins required')
    stage.check_hashes(frozen['files_sha256'])
    if frozen['unchanged_jobs'] != [list(x) for x in controller.JOBS] or frozen['runtime_charged_cap_s'] != 30:
        raise ValueError('Exactly the unchanged seven jobs and30s allowance required')
    controller.verify_source()
    return frozen


def classify_dependency(path, digest, known, outputs):
    resolved = str(Path(path).resolve())
    if resolved in outputs:
        return 'declared-produced-object-observed-after-compilation'
    if known.get(resolved) == digest:
        return 'genuinely-predeclared-input'
    if resolved == str(Path(SYSTEM_TBB).resolve()) and digest == SYSTEM_TBB_SHA:
        return 'genuinely-not-predeclared-postcompilation-runtime-supplement'
    raise ValueError('Unexpected additional current dependency: ' + str(path))


def current_artifacts():
    verify_source()
    frozen = stage.verify()
    history = require_failure_history(json.loads((RESULTS / 'native-build.json').read_text()),
                                      json.loads((RESULTS / 'continuation-build.json').read_text()))
    if stage.plan():
        raise ValueError('All four linked targets and no remaining build work required')
    baseline = json.loads((HERE / 'native-freeze.json').read_text())['files_sha256']
    runtime = json.loads((original.PUBLIC / 'runtime-freeze.json').read_text())['files_sha256']
    # Narrow lookup correction: this cache was truly pinned before compilation.
    # Its inclusion does not retroactively predeclare the genuinely new TBB.
    known = {str(Path(p).resolve()): h for p, h in {**baseline, **runtime,
             **frozen['additional_inputs_sha256'], **frozen['preserved_cache_sha256']}.items()}
    outputs = {str((stage.BUILD / x).resolve()) for x in stage.EXPECTED_COMPILES}
    dependencies = stage.dependency_files()
    binaries = {}
    loaded = {}
    for target in stage.TARGETS:
        binary = stage.BUILD / target
        if not binary.is_file():
            raise ValueError('All four existing binaries required')
        binaries[target] = sha(binary)
        paths = stage.loaded_files(binary)
        loaded[target] = sorted(str(p) for p in paths)
        dependencies |= paths
    hashes = stage.hash_files(dependencies)
    observed = json.loads((RESULTS / 'continuation-actual-closure-review.json').read_text())
    require_observed_artifacts(binaries, hashes, loaded, observed)
    classification = {p: classify_dependency(p, h, known, outputs) for p, h in hashes.items()}
    if classification.get(SYSTEM_TBB) != 'genuinely-not-predeclared-postcompilation-runtime-supplement':
        raise ValueError('Observed system-TBB discovery must remain explicitly disclosed')
    return {'authority': AUTHORITY, 'historically_fully_preattested_build': False,
            'postbuild_method_source_freeze_sha256': sha(SOURCE_FREEZE),
            'history': history, 'binaries_sha256': binaries,
            'actual_current_dependencies_sha256': hashes, 'dependency_classification': classification,
            'loaded_dependency_paths_by_target': loaded,
            'native_target_mains_executed_before_capture': False,
            'all_seven_authored_jobs_unexecuted_before_capture': True,
            'native_qualified_positions': 0}


def require_observed_artifacts(binaries, hashes, loaded, observed):
    if binaries != {t: value['sha256'] for t, value in observed['targets'].items()}:
        raise ValueError('Previously observed four linked binary bytes changed')
    if hashes != {p: value['sha256'] for p, value in observed['actual_dependencies'].items()}:
        raise ValueError('Previously observed complete current dependency bytes/graph changed')
    if loaded != {t: sorted(value['loaded_files']) for t, value in observed['targets'].items()}:
        raise ValueError('Previously observed loaded dependency paths changed')


def capture():
    for name in ['native-runtime.claim', 'native-admitted-runtime.claim']:
        if (original.ROOT / name).exists():
            raise ValueError('Postbuild artifact capture must precede the first runtime attempt')
    write_new(ARTIFACTS, current_artifacts())


def require_independent_audit(artifacts, audit, manifest_sha, method_sha):
    expected = {'schema': 'walkthu-basalt-frontend-independent-postbuild-artifacts-v1',
                'passed': True, 'authority': AUTHORITY,
                'historically_fully_preattested_build': False,
                'artifact_manifest_sha256': manifest_sha,
                'postbuild_method_source_freeze_sha256': method_sha,
                'binaries_sha256': artifacts['binaries_sha256'],
                'actual_current_dependencies_sha256': artifacts['actual_current_dependencies_sha256'],
                'source_and_failed_history_pins_unchanged': True,
                'native_qualified_positions': 0}
    if any(audit.get(k) != v for k, v in expected.items()) or audit.get('passed') is not True or audit.get('historically_fully_preattested_build') is not False:
        raise ValueError('Exact independent postbuild-artifact audit required; source/old-stage audit is insufficient')
    if set(artifacts['binaries_sha256']) != set(stage.TARGETS):
        raise ValueError('Four binaries required; no selected subset')


def audit_current():
    artifacts = json.loads(ARTIFACTS.read_text())
    if artifacts != current_artifacts():
        raise ValueError('Current source, failed history, binary or loaded closure changed')
    require_independent_audit(artifacts, json.loads(AUDIT.read_text()), sha(ARTIFACTS), sha(SOURCE_FREEZE))
    return artifacts


def seal():
    for name in ['native-runtime.claim', 'native-admitted-runtime.claim']:
        if (original.ROOT / name).exists():
            raise ValueError('No first-runtime seal after an attempted runtime claim')
    artifacts = audit_current()
    paths = [SOURCE_FREEZE, ARTIFACTS, AUDIT] + SOURCE_FILES
    paths += [stage.BUILD / t for t in stage.TARGETS]
    paths += [Path(p) for p in artifacts['actual_current_dependencies_sha256']]
    write_new(SEAL, {'authority': AUTHORITY, 'historically_fully_preattested_build': False,
                     'files_sha256': stage.hash_files(paths),
                     'binaries_sha256': artifacts['binaries_sha256'],
                     'native_qualified_positions': 0})


def verify_admission():
    value = json.loads(SEAL.read_text())
    if value.get('authority') != AUTHORITY or value.get('historically_fully_preattested_build') is not False:
        raise ValueError('Separate postbuild artifact authority required')
    stage.check_hashes(value['files_sha256'])
    artifacts = audit_current()
    required = {str(p) for p in [SOURCE_FREEZE, ARTIFACTS, AUDIT] + SOURCE_FILES}
    required |= {str(stage.BUILD / t) for t in stage.TARGETS}
    required |= set(artifacts['actual_current_dependencies_sha256'])
    if set(value['files_sha256']) != required or value['binaries_sha256'] != artifacts['binaries_sha256']:
        raise ValueError('Complete postbuild artifact seal required')
    return value


def execute_unchanged_controller():
    # Explicit alternative authority, confined to this separately frozen entry.
    # Neither older guard nor failed receipt is edited or presented as passed.
    old = (controller.verify_admission, controller.BINARY_FREEZE, controller.RESULT_NAME)
    try:
        controller.verify_admission = verify_admission
        controller.BINARY_FREEZE = SEAL
        controller.RESULT_NAME = RESULT_NAME
        return controller.run()
    finally:
        controller.verify_admission, controller.BINARY_FREEZE, controller.RESULT_NAME = old


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=['source-freeze', 'source-verify', 'capture', 'seal', 'verify', 'run'])
    action = parser.parse_args().action
    if action == 'run':
        raise SystemExit(execute_unchanged_controller())
    {'source-freeze': source_freeze, 'source-verify': verify_source,
     'capture': capture, 'seal': seal, 'verify': verify_admission}[action]()
