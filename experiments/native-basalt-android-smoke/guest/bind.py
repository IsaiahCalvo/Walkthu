#!/usr/bin/env python3
"""MIT. Child-free source/metadata binding; never read/copy a real AVD or boot.

Hash only the small actual APK/proofs/current source, reuse the historical SDK
expected-input index explicitly. Full434-tool/image verification is mandatory
in the separate future admission, not borrowed from this binding stage.
"""
import argparse
import contextlib
import hashlib
import io
import json
import pathlib
import sys
import uuid
from prepare_workspace_runtime import main as prepare_overlay

HERE = pathlib.Path(__file__).resolve().parent
APK_SHA = 'e084f69f18b366fa652b4fca9320361aef8002b673f7e3b6fa91a5f38028ab3e'
RECEIPT_SHA = 'aac8d44cda6b526747031ce36e618c604859d95d9931fe04c3b1a12db63d1c69'
INSPECTION_SHA = '4dabbba46e8cb80cdf9936b6489c47d673ddb49d171b3e21758aecb3ebc430e9'
OLD_SHA = 'de07fdfe23f1e2703f513079da408e39bb817493e21b51b0c01090c5c1bb58d7'


def checked(path, expected):
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError('expected-small-artifact-or-source-hash-mismatch')
    return data


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ['historical-draft', 'apk', 'build-receipt', 'inspection', 'tool-observation', 'tool-observation-sha256', 'output']:
        parser.add_argument('--' + name, required=True)
    args = parser.parse_args()
    historical = json.loads(checked(pathlib.Path(args.historical_draft), OLD_SHA))['admission_plan']
    apk = pathlib.Path(args.apk).absolute()
    if apk != apk.resolve() or len(checked(apk, APK_SHA)) != 2411903 or apk.stat().st_mode & 0o222:
        raise ValueError('exact-immutable-actual-smoke-APK')
    receipt = json.loads(checked(pathlib.Path(args.build_receipt), RECEIPT_SHA))
    inspection = json.loads(checked(pathlib.Path(args.inspection), INSPECTION_SHA))
    observed = json.loads(checked(pathlib.Path(args.tool_observation), args.tool_observation_sha256))
    if (receipt.get('status') != 'passed-build-only' or receipt.get('remaining_owned') != []
            or receipt.get('source_pre_post_held') is not True or not all(receipt['group_absence'].values())
            or observed.get('actual_tool_exit_code') != 0 or observed.get('receipt_sha256') != RECEIPT_SHA
            or observed.get('inspection_sha256') != INSPECTION_SHA
            or inspection.get('apk_sha256') != APK_SHA or inspection.get('all_notice_bytes_match') is not True):
        raise ValueError('actual-build-terminal-and-inspection-required')
    source = pathlib.Path(historical['source_directory'])
    for name, expected in historical['source_files_sha256'].items(): checked(source / name, expected)
    output = pathlib.Path(args.output).absolute()
    if output != output.resolve(): raise ValueError('canonical-new-source-output')
    output.mkdir(mode=0o700, parents=True, exist_ok=False)
    run_id = 'native-abi1-smoke-' + uuid.uuid4().hex
    runs = pathlib.Path('/workspace/scratch/native-basalt-android-smoke-guest-' + uuid.uuid4().hex)
    binding = output / 'smoke-binding.json'
    binding.write_text(json.dumps({'artifact_sha256': inspection['native_library_sha256'], 'case_sha256': inspection['case_sha256']}, sort_keys=True) + '\n')
    original_argv = sys.argv
    sys.argv = ['prepare_workspace_runtime.py', '--runtime-source', str(source), '--expected-run-sha256', historical['source_files_sha256']['run.py'],
                '--binding', str(binding), '--binding-sha256', sha(binding), '--output', str(output / 'runtime-source'), '--run-output-root', str(runs)]
    capture = io.StringIO()
    try:
        with contextlib.redirect_stdout(capture): prepare_overlay()
    finally:
        sys.argv = original_argv
    overlay = output / 'runtime-source'
    arguments = ['--run-id', run_id, '--boot-seconds', '1800', '--smoke-seconds', '900', '--package-install-seconds', '900',
                 '--slow-guest-timeout-multiplier', '20', '--reuse-quarantine', str(pathlib.Path(historical['reuse_checkpoint']['manifest_path']).parent),
                 '--reuse-manifest-sha256', historical['reuse_checkpoint']['manifest_sha256'], '--apk', str(apk), '--apk-sha256', APK_SHA,
                 '--activity', 'org.walkthu.basalt.cloudsmoke/expo.modules.walkthunativebasalt.CloudSmoke']
    plan = {'source_directory': str(overlay), 'interpreter': historical['interpreter'], 'run_id': run_id,
            'source_files_sha256': {p.name: sha(p) for p in overlay.iterdir() if p.suffix == '.py' or p.name == 'smoke-binding.json'},
            'tools_sha256': historical['tools_sha256'], 'sdk_files': historical['sdk_files'],
            'apk': {'path': str(apk), 'bytes': 2411903, 'sha256': APK_SHA}, 'reuse_checkpoint': historical['reuse_checkpoint'],
            'parent_free_minimum_bytes': 660180992 + 4 * 1024 ** 2 + 128 * 1024 ** 2,
            'resource_forecast': {'private_copy_bytes': 0, 'workspace_sparse_copy_bytes': 660180992,
                'new_guest_writes_bytes': 268435456, 'qemu_estimate_bytes': 4563402752,
                'other_work_estimate_bytes': 134217728, 'sampled_shared_stop_bytes': 16106127360,
                'workspace_copy_note': 'Independent filesystem copy/fsync, not private tmpfs; fresh post-copy memory forecast mandatory before QEMU'},
            'run_arguments': arguments}
    draft = {'schema': 'walkthu-native-smoke-workspace-guest-draft/v1', 'release': False, 'execution_ready': False,
             'method': 'NEW-workspace-independent-six-file-sparse-copy', 'admission_plan': plan,
             'original_sdk_root': '/tmp/walkthu-android-cloud-runtime/sdk', 'new_run_output_root': str(runs),
             'source_overlay_sha256': sha(overlay / 'overlay.json'), 'historical_expected_SDK_index_sha256': OLD_SHA,
             'SDK_fresh_hashes_or_disk_body_reads_performed': False, 'guest_or_real_disk_copy_executed': False,
             'cleanup_source_sha256': sha(HERE / 'cleanup_new_avd.py'),
             'guest_source_sha256': {p.name: sha(p) for p in HERE.glob('*.py')},
             'actual_build': {'receipt_sha256': RECEIPT_SHA, 'inspection_sha256': INSPECTION_SHA,
                              'observed_tool_sha256': args.tool_observation_sha256, 'actual_tool_exit_code': 0},
             'phase_sum_s': 3955, 'outer_TERM_s': 3990, 'outer_KILL_grace_s': 20,
             'new_AVD_cleanup_automatic': False,
             'runtime_scope': 'ABI1 actual Service/JNI on public8 only; RN owner-v2/JNI frontend-v2/phone hardware and map accuracy unqualified'}
    (output / 'draft.json').write_text(json.dumps(draft, sort_keys=True, indent=2) + '\n')
    print(json.dumps({'status': 'bound-source-draft-unreleased', 'draft_sha256': sha(output / 'draft.json'),
                      'run_id': run_id, 'SDK_entries_carried_as_expected_only': len(plan['sdk_files'])}))


if __name__ == '__main__':
    main()
