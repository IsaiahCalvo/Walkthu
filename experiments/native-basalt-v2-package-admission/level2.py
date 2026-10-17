"""MIT. Prospective Android Service receipt consumer; never creates runtime proof."""
import math
from level1 import FIELDS, need, read

SCHEMA = 'walkthu-native-batch-v2-android-service-proof/v1'
PRODUCTION = {'NativeBasaltClientV2.kt', 'NativeBasaltServiceV2.kt', 'NativeCallsV2.kt',
              'NativeWireV2.kt', 'ExtractedElfV2.kt', 'NativeV2Contract.kt',
              'OperationDeadline.kt', 'OwnerGate.kt', 'ProcessEvidence.kt',
              'ProcessStat.kt', 'LifecycleExit.kt', 'NativeWire.kt', 'NativeBatchV2.java',
              'ModelDirectory.kt'}
NATIVE_FACTS = ('all_pre_submit_inputs_verified', 'all_witness_bodies_verified',
                'all_consumed_watermarks_verified', 'all_model_source_scopes_verified',
                'registration_verified', 'installed_native_files_verified',
                'all_request_sequence_epoch_digests_verified', 'binder_death_observed',
                'old_process_absent', 'late_retired_call_rejected')


def sha(value):
    need(type(value) is str and len(value) == 64 and all(c in '0123456789abcdef' for c in value), 'exact-SHA256')
    return value


def validate(proof, tool, owner, expected, level1_sha, production_sources):
    need(proof.get('schema') == SCHEMA and proof.get('status') == 'passed-android-production-v2-service-only' and
         proof.get('android_executed') is True and proof.get('service_binder_exercised') is True,
         'actual-distinct-Android-Level2-required')
    need(proof.get('runtime_contract') == 'walkthu-native-jni-batch/v2' and proof.get('abi') == 'x86_64' and
         proof.get('level1_proof_sha256') == sha(level1_sha), 'same-Level1-x86-only-Service')
    need(type(proof.get('android_api')) is int and proof['android_api'] == expected.get('android_api'),
         'actual-tested-Service-Android-API')
    for key in FIELDS:
        need(proof.get(key) == sha(expected.get(key)), 'Level2-identity:'+key)
    for key in ('calibration_sha256', 'config_sha256', 'declaration_sha256'):
        need(proof.get('model', {}).get(key) == sha(expected.get('model', {}).get(key)), 'Level2-model:'+key)
    need(type(production_sources) is dict and set(production_sources) == PRODUCTION and
         all(sha(value) for value in production_sources.values()) and
         proof.get('production_sources') == production_sources, 'exact-tested-production-Service-sources')
    n = proof.get('native', {})
    need(type(n.get('process_id')) is int and n['process_id'] > 0 and
         type(n.get('process_start_ticks')) is str and n['process_start_ticks'].isdigit() and
         int(n['process_start_ticks']) > 0 and str(int(n['process_start_ticks'])) == n['process_start_ticks'],
         'actual-private-Service-PID-and-start-identity')
    for key, count in [('calls', 18), ('witnesses', 8), ('emissions', 8), ('owner_withdrawals', 1)]:
        need(type(n.get(key)) is int and n[key] == count, 'actual-Service-counter:'+key)
    need(n.get('drained_close') is True and n.get('last_sequence') == '8', 'actual-Service-drained-retirement')
    for key in NATIVE_FACTS:
        need(n.get(key) is True, 'Level2-native-fact:'+key)
    for key in ('context_sha256', 'registration_sha256', 'owner_token_sha256', 'private_journal_sha256'):
        sha(n.get(key))
    need(proof.get('RN_module_exercised') is False and proof.get('native_qualified') is False and
         proof.get('hardware_qualified') is False, 'no-RN-or-physical-promotion')
    need(tool.get('schema') == 'walkthu-native-v2-Service-Android-tool/v1' and
         tool.get('scope') == 'actual-service-instrumentation-command', 'actual-Service-command-observation')
    for key in ('actual_guest_outer_exit', 'actual_guest_inner_exit', 'actual_tool_exit'):
        need(type(tool.get(key)) is int and tool[key] == 0, 'actual-Service-tool-exits')
    need(tool.get('final_owned') == [] and tool.get('remaining_groups') == [], 'actual-Service-tool-cleanup')
    wall = tool.get('actual_whole_s')
    need(type(wall) in (int, float) and math.isfinite(wall) and 0 < wall <= 900, 'Service-command-observed-bound')
    need(owner.get('status') == 'passed' and owner.get('scope') == 'actual-whole-guest-owner' and
         type(owner.get('actual_exit')) is int and owner['actual_exit'] == 0 and
         type(owner.get('actual_outer_tool_exit')) is int and owner['actual_outer_tool_exit'] == 0 and
         owner.get('remaining_owned') == [] and owner.get('remaining_groups') == [] and
         owner.get('source_pre_post_held') is True, 'actual-Level2-whole-owner')
    actual, declared = owner.get('actual_whole_s'), owner.get('declared_whole_s')
    need(type(declared) is int and 0 < declared <= 3990 and type(actual) in (int, float) and
         math.isfinite(actual) and 0 < actual <= declared, 'actual-Level2-whole-guest-bound')
    need(owner.get('service_v2_status') == 'passed-public8-android-production-v2-service-only' and
         owner.get('service_v2_private_journal_sha256') == n['private_journal_sha256'] and
         owner.get('service_v2_native_closed') is True and
         owner.get('service_v2_binder_death_observed') is True and
         owner.get('service_v2_old_process_absent') is True and
         type(owner.get('service_v2_process_id')) is int and owner['service_v2_process_id'] == n['process_id'] and
         owner.get('service_v2_process_start_ticks') == n['process_start_ticks'] and
         owner.get('level1_proof_sha256') == level1_sha, 'actual-owner-Service-marker-process-retirement-join')
    for key, count in [('calls', 18), ('emissions', 8), ('witnesses', 8)]:
        need(type(owner.get('service_v2_'+key)) is int and owner['service_v2_'+key] == count,
             'actual-owner-Service-counters')


def admit(binding, expected, level1_sha, production_sources):
    need(type(binding) is dict and set(binding) == {'schema', 'proof', 'tool', 'owner'} and
         binding['schema'] == 'walkthu-V2-package-Level2-binding/v1', 'exact-root-Level2-binding')
    proof, tool, owner = (read(binding[k]) for k in ('proof', 'tool', 'owner'))
    validate(proof, tool, owner, expected, level1_sha, production_sources)
    need(proof.get('tool_sha256') == binding['tool']['sha256'] and proof.get('owner_sha256') == binding['owner']['sha256'] and
         tool.get('owner_receipt_sha256') == binding['owner']['sha256'] and
         tool.get('owner_receipt_path') == binding['owner']['path'], 'actual-Level2-tool-owner-proof-join')
    need(owner.get('apk_sha256') == proof.get('apk_sha256') and sha(proof.get('apk_sha256')),
         'Level2-installed-APK-join')
    return binding['proof']['sha256']
