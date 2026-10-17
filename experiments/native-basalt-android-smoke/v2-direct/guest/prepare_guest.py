#!/usr/bin/env python3
"""MIT. Source-only dual guest overlay; no APK hash, disk copy, tool or Android.

The future binder must separately verify the completed NEW APK/build proof and
exact current SDK/artifact/source identities. This prepares no executable grant.
"""
import argparse
import contextlib
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import shutil
import sys

HERE = Path(__file__).resolve().parent
PARENT_FACTORY = HERE.parents[1] / 'guest/prepare_workspace_runtime.py'
PARENT_FACTORY_SHA = '819a0bdfe89b19e73375da4f506428c822ce4fa01fbd4439b3d6fb9505b4295c'
PARENT_CLEANUP = HERE.parents[1] / 'guest/cleanup_new_avd.py'
PARENT_CLEANUP_SHA = '5a1762aa7d4048b7e0f704f8397f5a921e2eb8f6d4ee23cb5a4f05171c5cc08b'


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def replace(text, old, new):
    if text.count(old) != 1:
        raise ValueError('one-exact-source-anchor-required')
    return text.replace(old, new)


def cleanup_source():
    if sha(PARENT_CLEANUP) != PARENT_CLEANUP_SHA:
        raise ValueError('original-cleanup-source-changed')
    text = PARENT_CLEANUP.read_text()
    start = "    if raw.get('status') == 'saved-exact-private-journal':\n"
    end = "    elif raw.get('status') != 'instrumentation-not-attempted':\n"
    if text.count(start) != 1 or text.count(end) != 1:
        raise ValueError('exact-retention-block-required')
    before, remainder = text.split(start)
    _, after = remainder.split(end)
    replacement = '''    if raw.get('status') == 'saved-exact-dual-private-journals':
        journals = raw.get('journals', {})
        if set(journals) != {'abi1', 'direct_v2'}:
            raise ValueError('both-distinct-journal-retentions-required')
        for lane, expected_name in [('abi1', 'dual-abi1-private-journal.log'), ('direct_v2', 'dual-direct-v2-private-journal.log')]:
            observed = journals[lane]
            journal = retained.get(expected_name)
            if (observed.get('status') != 'saved-exact-private-journal' or observed.get('external_log') != expected_name
                    or journal is None or journal['sha256'] != observed.get('host_sha256')
                    or journal['bytes'] != observed.get('observed_bytes') or journal['bytes'] <= 0
                    or observed.get('guest_hash_verified') is not True
                    or observed.get('expected_instrumentation_digest_available') is True
                    and observed.get('instrumentation_digest_verified') is not True):
                raise ValueError('both-exact-independent-journal-external-retentions-required')
        logcat = raw.get('logcat', {})
        saved_logcat = retained.get('dual-private-logcat.log')
        if (logcat.get('status') != 'saved-exact-bounded-logcat' or logcat.get('exit') != 0
                or logcat.get('external_log') != 'dual-private-logcat.log'
                or saved_logcat is None or saved_logcat['sha256'] != logcat.get('sha256')
                or saved_logcat['bytes'] != logcat.get('bytes') or saved_logcat['bytes'] <= 0):
            raise ValueError('independent-bounded-logcat-retention-required')
'''
    return before + replacement + end + after


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('runtime-source', 'expected-run-sha256', 'binding', 'binding-sha256', 'dual-binding', 'dual-binding-sha256', 'output', 'run-output-root'):
        parser.add_argument('--' + name, required=True)
    args = parser.parse_args()
    if sha(PARENT_FACTORY) != PARENT_FACTORY_SHA:
        raise ValueError('reviewed-fullgrowth-factory-required')
    dual_binding = Path(args.dual_binding).read_bytes()
    if hashlib.sha256(dual_binding).hexdigest() != args.dual_binding_sha256:
        raise ValueError('exact-dual-binding-bytes-required')
    binding = json.loads(dual_binding)
    if set(binding) != {'abi1', 'direct_v2'}:
        raise ValueError('separate-actual-runtime-bindings-required')
    spec = importlib.util.spec_from_file_location('frozen_workspace_factory', PARENT_FACTORY)
    factory = importlib.util.module_from_spec(spec); spec.loader.exec_module(factory)
    original = sys.argv
    sys.argv = ['prepare'] + sum(([flag, getattr(args, flag[2:].replace('-', '_'))] for flag in
        ('--runtime-source', '--expected-run-sha256', '--binding', '--binding-sha256', '--output', '--run-output-root')), [])
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            factory.main()
    finally:
        sys.argv = original
    out = Path(args.output)
    run = (out / 'run.py').read_text()
    run = replace(run, "'guest_collector.py', 'native_smoke.py', 'smoke-binding.json',",
        "'guest_collector.py', 'native_smoke.py', 'smoke-binding.json', 'dual_retention.py', 'dual-binding.json',")
    run = replace(run, "receipt.get('app_selftest', {}).get('private_journal_sha256')",
        "receipt.get('app_selftest', {}).get('separate_runtime_scopes', {})")
    (out / 'run.py').write_text(run)
    (out / 'guest_collector.py').write_bytes((HERE.parent / 'dual_collector.py').read_bytes()
        + b'\nfrom dual_retention import retain\n')
    shutil.copyfile(HERE / 'dual_retention.py', out / 'dual_retention.py')
    (out / 'dual-binding.json').write_bytes(dual_binding)
    # Cleanup source stays adjacent but is never invoked automatically by runtime.
    (out / 'cleanup_dual.py').write_text(cleanup_source())
    sources = {p.name: sha(p) for p in out.iterdir()
               if p.suffix == '.py' and p.name != 'cleanup_dual.py'
               or p.name in ('smoke-binding.json', 'dual-binding.json')}
    metadata = {'schema': 'walkthu-dual-source-guest-overlay/v1', 'release': False,
                'execution_ready': False, 'original_fullgrowth_factory_sha256': PARENT_FACTORY_SHA,
                'original_cleanup_sha256': PARENT_CLEANUP_SHA, 'source_files_sha256': sources,
                'cleanup_source_sha256': sha(out / 'cleanup_dual.py'),
                'shared_instrumentation_phase_s': 900, 'shared_raw_retention_phase_s': 120,
                'outer_TERM_s': 3990, 'outer_KILL_grace_s': 20,
                'new_AVD_cleanup_automatic': False, 'compiler_or_APK_or_SDK_or_AVD_body_read': False,
                'physical_position_or_V2_Service_qualified': False}
    (out / 'dual-overlay.json').write_text(json.dumps(metadata, sort_keys=True, indent=2) + '\n')
    print(json.dumps({'status': 'prepared-dual-guest-source-only-unreleased',
                      'runtime_source_files': len(sources), 'overlay_sha256': sha(out / 'dual-overlay.json')}))


if __name__ == '__main__':
    main()
