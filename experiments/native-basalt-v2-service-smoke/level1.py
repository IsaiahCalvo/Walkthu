"""MIT. Prospective Level1 publisher interface; never emits runtime proof.

Only a root independently pinned actual Android proof can release this builder.
Absence, old ABI1, direct-Linux proof or a draft fails before output/compiler.
"""
import hashlib
import json
import math
from pathlib import Path

SCHEMA = 'walkthu-native-batch-v2-android-jni-proof/v1'
FIELDS = ('artifact_sha256', 'facade_sha256', 'source_receipt_sha256',
          'source_manifest_sha256', 'runtime_sha256', 'case_sha256')


def need(ok, reason):
    if not ok:
        raise ValueError(reason)


def read(pin, cap=2*1024**2):
    need(type(pin) is dict and set(pin) == {'path', 'realpath', 'bytes', 'sha256'}, 'exact-evidence-pin')
    p = Path(pin['path'])
    need(p.is_absolute() and str(p) == str(p.resolve(strict=True)) == pin['realpath'] and not p.is_symlink(), 'unaliased-evidence')
    need(type(pin['bytes']) is int and 0 < pin['bytes'] <= cap and p.stat().st_size == pin['bytes'], 'bounded-evidence')
    raw = p.read_bytes()
    need(len(raw) == pin['bytes'] and hashlib.sha256(raw).hexdigest() == pin['sha256'], 'same-byte-evidence')
    def pairs(items):
        out = {}
        for key, value in items:
            need(key not in out, 'duplicate-evidence-key'); out[key] = value
        return out
    def bad(_): raise ValueError('nonfinite-evidence')
    return json.loads(raw, object_pairs_hook=pairs, parse_constant=bad)


def validate(proof, tool, owner, expected):
    """Pure prospective schema check, not authentication of a caller's plan."""
    need(proof.get('schema') == SCHEMA and proof.get('status') == 'passed-android-direct-jni-only' and
         proof.get('android_executed') is True and proof.get('service_binder_exercised') is False,
         'actual-distinct-Android-Level1-required')
    need(proof.get('runtime_contract') == 'walkthu-native-jni-batch/v2' and proof.get('abi') == 'x86_64', 'exact-V2-Level1')
    for key in FIELDS:
        need(type(expected.get(key)) is str and len(expected[key]) == 64 and
             all(c in '0123456789abcdef' for c in expected[key]) and proof.get(key) == expected[key], 'Level1-identity:'+key)
    for key in ('calibration_sha256', 'config_sha256', 'declaration_sha256'):
        need(proof.get('model', {}).get(key) == expected.get('model', {}).get(key) and
             type(expected.get('model', {}).get(key)) is str and len(expected['model'][key]) == 64, 'Level1-model:'+key)
    n = proof.get('native', {})
    need(type(n.get('process_id')) is int and n['process_id'] > 0 and
         all(type(n.get(k)) is int and n[k] == v for k, v in [('jni_calls', 19), ('witnesses', 8), ('emissions', 8)]) and
         n.get('drained_close') is True and n.get('last_sequence') == '8', 'actual-all8-and-drained-native-close')
    for key in ('all_pre_submit_inputs_verified', 'all_witness_bodies_verified', 'all_consumed_watermarks_verified',
                'all_model_source_scopes_verified', 'registration_verified', 'installed_native_files_verified'):
        need(n.get(key) is True, 'Level1-native-fact:'+key)
    for key in ('context_sha256', 'registration_sha256', 'owner_token_sha256', 'private_journal_sha256'):
        need(type(n.get(key)) is str and len(n[key]) == 64 and all(c in '0123456789abcdef' for c in n[key]), 'Level1-owned-native-digest')
    need(proof.get('native_qualified') is False and proof.get('hardware_qualified') is False, 'no-physical-promotion')
    need(tool.get('schema') == 'walkthu-native-v2-direct-Android-tool/v1' and
         tool.get('scope') == 'actual-direct-instrumentation-command' and
         type(tool.get('actual_guest_outer_exit')) is int and tool['actual_guest_outer_exit'] == 0 and
         type(tool.get('actual_guest_inner_exit')) is int and tool['actual_guest_inner_exit'] == 0 and
         type(tool.get('actual_tool_exit')) is int and tool['actual_tool_exit'] == 0 and
         tool.get('final_owned') == [] and tool.get('remaining_groups') == [], 'actual-Level1-tool-and-cleanup')
    wall = tool.get('actual_whole_s')
    need(type(wall) in (float, int) and math.isfinite(wall) and 0 < wall <= 900, 'actual-Level1-whole-bound')
    need(owner.get('status') == 'passed' and owner.get('scope') == 'actual-whole-guest-owner' and
         type(owner.get('actual_exit')) is int and owner['actual_exit'] == 0 and
         type(owner.get('actual_outer_tool_exit')) is int and owner['actual_outer_tool_exit'] == 0 and
         owner.get('remaining_owned') == [] and owner.get('remaining_groups') == [] and
         owner.get('source_pre_post_held') is True, 'actual-Level1-owner')
    whole, declared = owner.get('actual_whole_s'), owner.get('declared_whole_s')
    need(type(declared) is int and 0 < declared <= 3990 and type(whole) in (int, float) and
         math.isfinite(whole) and 0 < whole <= declared, 'actual-whole-guest-time-separate-from-direct-command')


def admit(binding, expected):
    need(type(binding) is dict and set(binding) == {'schema', 'proof', 'tool', 'owner'} and
         binding['schema'] == 'walkthu-V2-Service-Level1-binding/v1', 'exact-root-Level1-binding')
    proof, tool, owner = (read(binding[k]) for k in ('proof', 'tool', 'owner'))
    validate(proof, tool, owner, expected)
    need(proof.get('tool_sha256') == binding['tool']['sha256'] and proof.get('owner_sha256') == binding['owner']['sha256'] and
         tool.get('owner_receipt_sha256') == binding['owner']['sha256'] and
         tool.get('owner_receipt_path') == binding['owner']['path'], 'actual-Level1-tool-owner-proof-join')
    need(owner.get('apk_sha256') == proof.get('apk_sha256') and type(proof.get('apk_sha256')) is str and
         len(proof['apk_sha256']) == 64, 'Level1-actual-installed-APK-join')
    need(owner.get('direct_v2_status') == 'passed-public8-android-direct-jni-only' and
         owner.get('direct_v2_private_journal_sha256') == proof['native']['private_journal_sha256'] and
         owner.get('direct_v2_native_closed') is True and
         type(owner.get('direct_v2_jni_calls')) is int and owner['direct_v2_jni_calls'] == 19 and
         type(owner.get('direct_v2_emissions')) is int and owner['direct_v2_emissions'] == 8 and
         type(owner.get('direct_v2_witnesses')) is int and owner['direct_v2_witnesses'] == 8,
         'actual-Level1-owner-direct-journal-native-close-join')
    return binding['proof']['sha256']
