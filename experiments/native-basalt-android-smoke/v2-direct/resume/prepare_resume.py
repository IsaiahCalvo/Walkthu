#!/usr/bin/env python3
"""MIT. Pin actual passed javac/Kotlin artifacts and a finish-only source plan.

Reads bounded already-compiled classes/assets, never a native library, SDK body,
source frame file or raw trace. No compiler/tool/Android invocation. The future
finish builder must reverify the complete original source/tool/model closure.
"""
import argparse
import hashlib
import json
from pathlib import Path
import stat
import uuid
import zipfile

HERE = Path(__file__).resolve().parent
FAILURE_SHA = '3bb425d325e9431d4ccf769147888d9622520971dac8b7d5d8d61b0785e07abb'
PLAN_SHA = '616ff8aad09733db41b5fc0d3c217e862ab89fcd24648f714ae268eafe4f5ad2'


def checked_json(path, expected):
    raw = Path(path).read_bytes()
    if hashlib.sha256(raw).hexdigest() != expected:
        raise ValueError('exact-original-metadata-required')
    return json.loads(raw)


def pin(path):
    path = Path(path).absolute()
    if path.resolve() != path or not stat.S_ISREG(path.lstat().st_mode) or path.stat().st_size > 8 * 1024 ** 2:
        raise ValueError('bounded-canonical-regular-compiled-artifact-required')
    before = path.stat()
    with path.open('rb') as source:
        digest = hashlib.file_digest(source, 'sha256').hexdigest()
    after = path.stat()
    stamp = lambda value: (value.st_dev, value.st_ino, value.st_size, value.st_mtime_ns, value.st_ctime_ns)
    if stamp(before) != stamp(after):
        raise ValueError('compiled-artifact-changed')
    return {'path': str(path), 'realpath': str(path), 'bytes': after.st_size, 'sha256': digest}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('failed-root', 'original-plan', 'output'):
        parser.add_argument('--' + name, required=True)
    args = parser.parse_args()
    original = checked_json(args.original_plan, PLAN_SHA)
    failed = Path(args.failed_root).absolute()
    if str(failed) != original['output_root'] or failed.resolve() != failed:
        raise ValueError('exact-private-failed-output-required')
    receipt = checked_json(failed / 'receipt.json', FAILURE_SHA)
    if (receipt['status'] != 'failed' or receipt['error'] != 'child-cap:d8'
            or receipt['plan_sha256'] != PLAN_SHA or receipt['remaining_owned'] != []
            or not all(receipt['group_absence'].values()) or 'final_source_error' in receipt
            or [(p['label'], p.get('exit_code')) for p in receipt['phases'][:2]] != [('javac', 0), ('kotlin', 0)]):
        raise ValueError('actual-original-compile-and-cleanup-provenance-required')
    classes = {}
    class_pins = []
    for directory in ('java', 'kotlin'):
        for path in sorted((failed / directory).rglob('*')):
            if path.is_symlink():
                raise ValueError('no-compiled-output-links')
            if path.is_file():
                name = path.relative_to(failed / directory).as_posix()
                if name in classes or path.suffix not in ('.class', '.kotlin_module'):
                    raise ValueError('exact-class-only-archive-required')
                classes[name] = pin(path); class_pins.append(classes[name])
    if not 1 <= len(classes) <= 512 or sum(x['bytes'] for x in class_pins) > 8 * 1024 ** 2:
        raise ValueError('bounded-actual-compiled-class-closure')
    archive_pin = pin(failed / 'classes.jar')
    with zipfile.ZipFile(failed / 'classes.jar') as archive:
        if len(archive.namelist()) != len(classes) or set(archive.namelist()) != set(classes):
            raise ValueError('archive-versus-actual-class-closure')
        for name, expected in classes.items():
            if hashlib.sha256(archive.read(name)).hexdigest() != expected['sha256']:
                raise ValueError('archive-versus-actual-compiler-bytes')
    assets = []
    for path in sorted((failed / 'assets').rglob('*')):
        if path.is_symlink():
            raise ValueError('no-asset-links')
        if path.is_file():
            assets.append({**pin(path), 'asset_relative': path.relative_to(failed / 'assets').as_posix()})
    if not assets or sum(x['bytes'] for x in assets) > 8 * 1024 ** 2:
        raise ValueError('bounded-original-assets-required')
    logs = [pin(failed / (label + '.' + suffix)) for label in ('javac', 'kotlin', 'd8') for suffix in ('stdout', 'stderr')]
    own = [pin(p) for p in sorted(HERE.iterdir()) if p.suffix in ('.py', '.json')]
    derivation = json.loads((HERE / 'derivation.json').read_text())
    if pin(HERE / 'finish_dual.py')['sha256'] != derivation['derived_sha256']:
        raise ValueError('frozen-finish-builder-required')
    plan = dict(original)
    predecessor = pin(failed / 'receipt.json')
    plan.update(schema='walkthu-dual-smoke-D8-packaging-only-plan/v1', release=False,
        status='exact-compiled-classes-bound-awaiting-source-review-and-fresh-root-lease',
        output_root='/workspace/scratch/native-basalt-android-smoke-external/dual-finish-' + uuid.uuid4().hex,
        compiled_classes=archive_pin, predecessor_failure_receipt=predecessor,
        predecessor_plan_sha256=PLAN_SHA, resume_assets=assets,
        compiled_class_provenance={'archive_exactly_matches_compiler_output_classes': True,
            'classes': classes, 'job_logs': logs, 'actual_java_and_Kotlin_exit_codes': [0, 0],
            'pre_and_post_source_guards': 'old builder verifies all pins before tools and unconditionally in finally; no final_source_error; future finish rehashes full closure',
            'native_or_15Kotlin_control_execution': False},
        original_D8_failure={'status': 'preserved-70s-cap-with-no-terminal-response',
            'stderr_bytes': (failed / 'd8.stderr').stat().st_size, 'stdout_bytes': (failed / 'd8.stdout').stat().st_size,
            'historical_D8_PID_start_RSS_sample_history': 'not retained; unknown, never reconstructed',
            'old_partial_D8_outputs_reused': False})
    extra = class_pins + logs + own + [archive_pin, predecessor, pin(args.original_plan), pin(failed / 'BuildConfig.java')]
    extra += [{k: v for k, v in item.items() if k != 'asset_relative'} for item in assets]
    plan['inputs'] = list({x['path']: x for x in original['inputs'] + extra}.values())
    plan['proposed_bounds'] = {**original['proposed_bounds'], 'whole_s': 240, 'work_s': 200, 'cleanup_s': 10, 'post_s': 30}
    with Path(args.output).open('x') as output:
        output.write(json.dumps(plan, sort_keys=True, indent=2) + '\n')
    print(json.dumps({'status': plan['status'], 'plan': pin(args.output),
        'compiled_class_files': len(class_pins), 'compiled_classes_sha256': archive_pin['sha256'],
        'assets': len(assets), 'Java_Kotlin_repeated': False, 'compiler_or_Android_executed': False}))


if __name__ == '__main__':
    main()
