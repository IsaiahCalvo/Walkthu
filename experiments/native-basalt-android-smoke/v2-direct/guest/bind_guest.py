#!/usr/bin/env python3
"""MIT. Bind the actual signed dual APK to a NEW unreleased guest source plan.

Hashes small APK/proofs/current source only. Historical SDK index remains expected
until the actual separately admitted verify_plan stage; no guest is launched here.
"""
import argparse
import contextlib
import hashlib
import io
import json
from pathlib import Path
import sys
import uuid
from prepare_guest import main as prepare_guest

HERE = Path(__file__).resolve().parent
APK_SHA = '23b31e661ab066d416b5a9250ae5c38dc3e4f7cb475d0623217946dfd984c57d'
RECEIPT_SHA = '6ffc479b5f1948e822a4f151d1347076e50b73a0f4f4402feaa47fc300d27031'
INSPECTION_SHA = '31262f9c0a9f13a2df5af56cffb336e57dd24d405d4f505e9f30051f347bcf5f'
PUBLICATION_SHA = 'c2ca0eb263608d85758aa8423005fe31726a1e8a6b485722ba19bdcfd08a0c37'
OLD_SHA = 'de07fdfe23f1e2703f513079da408e39bb817493e21b51b0c01090c5c1bb58d7'


def checked(path, expected):
    body = Path(path).read_bytes()
    if hashlib.sha256(body).hexdigest() != expected:
        raise ValueError('actual-small-APK-proof-or-source-mismatch')
    return body


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('historical-draft', 'apk', 'build-receipt', 'inspection', 'publication-directory', 'output'):
        parser.add_argument('--' + name, required=True)
    args = parser.parse_args()
    apk = Path(args.apk).absolute()
    if apk.resolve() != apk or apk.stat().st_mode & 0o222 or len(checked(apk, APK_SHA)) != 3350675:
        raise ValueError('exact-new-immutable-dual-APK-required')
    receipt = json.loads(checked(args.build_receipt, RECEIPT_SHA))
    inspection = json.loads(checked(args.inspection, INSPECTION_SHA))
    publication_dir = Path(args.publication_directory)
    publication = json.loads(checked(publication_dir / 'publication.json', PUBLICATION_SHA))
    tool = json.loads(checked(publication_dir / 'tool-observation.json', publication['files']['tool-observation.json']['sha256']))
    if (receipt.get('status') != 'passed-build-only' or receipt.get('remaining_owned') != []
            or not all(receipt['group_absence'].values()) or receipt.get('source_pre_post_held') is not True
            or receipt.get('post_source_guard_returned') is not True
            or len(receipt.get('phases', [])) != 8 or any(p.get('exit_code') != 0 for p in receipt['phases'])
            or tool.get('actual_tool_exit_code') != 0 or tool.get('receipt_sha256') != RECEIPT_SHA
            or tool.get('inspection_sha256') != INSPECTION_SHA or inspection.get('all_notice_bytes_match') is not True
            or inspection.get('apk_sha256') != APK_SHA or inspection.get('package') != 'org.walkthu.basalt.dualsmoke'):
        raise ValueError('actual-build-terminal-source-notice-manifest-inspection-required')
    historical = json.loads(checked(args.historical_draft, OLD_SHA))['admission_plan']
    original_source = Path(historical['source_directory'])
    for name, expected in historical['source_files_sha256'].items():
        checked(original_source / name, expected)
    out = Path(args.output).absolute()
    if out.resolve() != out:
        raise ValueError('canonical-new-source-root-required')
    out.mkdir(parents=True, mode=0o700, exist_ok=False)
    abi1 = {'artifact_sha256': inspection['native_library_sha256'], 'case_sha256': inspection['case_sha256']}
    direct = {'artifact_sha256': inspection['v2_library_sha256'], 'case_sha256': inspection['case_sha256'],
              'source_receipt_sha256': inspection['v2_source_receipt_sha256'], 'facade_sha256': inspection['v2_facade_sha256']}
    (out / 'abi1-binding.json').write_text(json.dumps(abi1, sort_keys=True) + '\n')
    (out / 'dual-binding.json').write_text(json.dumps({'abi1': abi1, 'direct_v2': direct}, sort_keys=True) + '\n')
    run_id = 'dual-native-smoke-' + uuid.uuid4().hex
    runs = Path('/workspace/scratch/native-basalt-android-smoke-guest-' + uuid.uuid4().hex)
    original_argv = sys.argv
    sys.argv = ['prepare_guest', '--runtime-source', str(original_source), '--expected-run-sha256', historical['source_files_sha256']['run.py'],
                '--binding', str(out / 'abi1-binding.json'), '--binding-sha256', sha(out / 'abi1-binding.json'),
                '--dual-binding', str(out / 'dual-binding.json'), '--dual-binding-sha256', sha(out / 'dual-binding.json'),
                '--output', str(out / 'runtime-source'), '--run-output-root', str(runs)]
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            prepare_guest()
    finally:
        sys.argv = original_argv
    source = out / 'runtime-source'
    overlay = json.loads((source / 'dual-overlay.json').read_bytes())
    plan = {'source_directory': str(source), 'interpreter': historical['interpreter'], 'run_id': run_id,
        'source_files_sha256': overlay['source_files_sha256'], 'tools_sha256': historical['tools_sha256'],
        'sdk_files': historical['sdk_files'], 'apk': {'path': str(apk), 'sha256': APK_SHA, 'bytes': 3350675},
        'reuse_checkpoint': historical['reuse_checkpoint'], 'parent_free_minimum_bytes': 1067028480,
        'resource_forecast': {'private_copy_bytes': 0, 'workspace_sparse_copy_bytes': 660180992,
            'new_guest_writes_bytes': 268435456, 'qemu_estimate_bytes': 4563402752,
            'other_work_estimate_bytes': 134217728, 'sampled_shared_stop_bytes': 16106127360},
        'run_arguments': ['--run-id', run_id, '--boot-seconds', '1800', '--smoke-seconds', '900',
            '--package-install-seconds', '900', '--slow-guest-timeout-multiplier', '20',
            '--reuse-quarantine', str(Path(historical['reuse_checkpoint']['manifest_path']).parent),
            '--reuse-manifest-sha256', historical['reuse_checkpoint']['manifest_sha256'],
            '--apk', str(apk), '--apk-sha256', APK_SHA,
            '--activity', 'org.walkthu.basalt.dualsmoke/expo.modules.walkthunativebasalt.CloudSmoke']}
    (out / 'plan.json').write_text(json.dumps(plan, sort_keys=True, indent=2) + '\n')
    draft = {'schema': 'walkthu-dual-native-smoke-guest-draft/v1', 'release': False, 'execution_ready': False,
        'admission_plan': plan, 'admission_plan_sha256': sha(out / 'plan.json'), 'source_overlay_sha256': sha(source / 'dual-overlay.json'),
        'actual_build_receipt_sha256': RECEIPT_SHA, 'actual_build_inspection_sha256': INSPECTION_SHA,
        'actual_build_publication_sha256': PUBLICATION_SHA, 'actual_tool_exit_code': 0,
        'new_run_output_root': str(runs), 'cleanup_source_sha256': overlay['cleanup_source_sha256'],
        'SDK434_fresh_body_hashes_or_real_AVD_copy_performed': False,
        'phase_sum_s': 3955, 'outer_TERM_s': 3990, 'outer_KILL_grace_s': 20,
        'instrumentation_phase_shared_by_both_tests_s': 900, 'raw_retention_phase_shared_s': 120,
        'new_disk_cleanup_automatic': False, 'Level1_or_Level2_Android_proof_produced': False,
        'clock_provenance': {'run_command_host_ns': 'cloud Linux time.monotonic_ns',
            'DirectV2_journal_host_before_after_ns': 'Android guest SystemClock.elapsedRealtimeNanos, NOT cloud host',
            'native_emission_receipt_steady_ns': 'Android native process std::chrono::steady_clock',
            'source_frame_and_grid_ns': 'unchanged public fixture declaration; no inferred mapping'}}
    (out / 'draft.json').write_text(json.dumps(draft, sort_keys=True, indent=2) + '\n')
    print(json.dumps({'status': 'bound-dual-guest-source-only-unreleased', 'draft_sha256': sha(out / 'draft.json'),
        'source_files': len(plan['source_files_sha256']), 'run_id': run_id}))


if __name__ == '__main__':
    main()
