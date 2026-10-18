# SPDX-License-Identifier: MIT
"""Metadata-only gate: a closed seal alone cannot unlock reference acquisition.

The caller supplies exactly pinned immutable feature artifacts. No reference
path, position parser or unit/frame promotion exists in this module.
"""
import json
from collections import Counter

from empirical_inventory_gate import SEAL_PROTOCOL_V2, digest, is_sha, validate_reference_gate

ROLES = ('feature_receipt', 'inventory', 'seal', 'producer_execution',
         'producer_plan', 'producer_terminal')


def zero_oom(value):
    return (type(value) is dict and set(value) == {'oom', 'oom_kill', 'oom_group_kill'}
            and all(type(number) is int and number == 0 for number in value.values()))


def admit(bodies, expected_sha256, producer_path, owner_path, expected_producer_sha256,
          expected_owner_sha256):
    if set(bodies) != set(ROLES) or set(expected_sha256) != set(ROLES):
        raise ValueError('all and only six immutable feature-first artifacts required')
    if (any(type(body) is not bytes or len(body) > 8 * 1024**2 for body in bodies.values())
            or sum(len(body) for body in bodies.values()) > 16 * 1024**2):
        raise ValueError('bounded complete feature artifacts required')
    if any(not is_sha(expected_sha256[role]) or digest(bodies[role]) != expected_sha256[role] for role in ROLES):
        raise ValueError('exact feature-first artifact body identity differs')
    seal = json.loads(bodies['seal'])
    execution = json.loads(bodies['producer_execution'])
    plan = json.loads(bodies['producer_plan'])
    terminal = json.loads(bodies['producer_terminal'])
    inventory = json.loads(bodies['inventory'])
    if not all(type(value) is dict for value in (seal, execution, plan, terminal, inventory)):
        raise ValueError('explicit feature artifact objects required')
    if seal.get('protocol') != SEAL_PROTOCOL_V2:
        raise ValueError('scoped-v2 historical access declaration required')
    feature = validate_reference_gate(bodies['feature_receipt'], bodies['inventory'], bodies['seal'])
    if (not is_sha(expected_producer_sha256) or not is_sha(expected_owner_sha256)
            or seal.get('producer_source_sha256') != expected_producer_sha256
            or plan.get('producer_sha256') != expected_producer_sha256
            or execution.get('plan_sha256') != digest(bodies['producer_plan'])):
        raise ValueError('seal and passed execution must bind the exact reviewed producer plan')
    for path, expected in ((producer_path, expected_producer_sha256), (owner_path, expected_owner_sha256)):
        matches = [pin for pin in plan.get('pins', []) if pin.get('path') == path]
        if len(matches) != 1 or matches[0].get('sha256') != expected:
            raise ValueError('passed plan must identify exact producer and execution owner bodies')
    if (execution.get('status') != 'passed' or execution.get('error') is not None
            or any(execution.get(key) is not True for key in ('source_pre_held', 'source_post_held', 'source_final_held'))
            or execution.get('optical_numeric_values_consumed') is not False
            or type(execution.get('network_requests')) is not int or execution['network_requests'] != 0
            or not zero_oom(execution.get('oom_deltas'))
            or execution.get('physical_FPR') is not None
            or execution.get('automaticFixAuthorized') is not False):
        raise ValueError('successful outer execution with held sources and no prior numeric references required')
    duration, rss = execution.get('seconds'), execution.get('owned_peak_rss_bytes')
    if (type(duration) not in (int, float) or not 0 < duration < 90
            or type(rss) is not int or not 0 < rss <= 128 * 1024**2):
        raise ValueError('passed execution must respect its fixed time and RSS envelope')
    result = execution.get('result', {})
    if (result.get('status') != 'feature-inventory-sealed'
            or result.get('inventory_sha256') != digest(bodies['inventory'])
            or result.get('seal_sha256') != digest(bodies['seal'])
            or result.get('reference_accessed') is not False
            or result.get('frozen_training_index') is not True
            or result.get('verification_enrollment') is not False
            or type(result.get('training_windows')) is not int or result['training_windows'] != feature['training_windows']
            or type(result.get('query_windows')) is not int or result['query_windows'] != feature['query_windows']
            or any(type(result.get('counts', {}).get(episode, {}).get('complete_source_eof_and_sha_held')) is not int
                   or result['counts'][episode]['complete_source_eof_and_sha_held'] != 1
                   for episode in ('test2', 'test3'))):
        raise ValueError('passed execution must identify the exact complete all-status sealed inventory')
    query_counts = Counter(query['status'] for query in inventory['queries'])
    reported = result['counts']['test3']
    statuses = ('candidate', 'ambiguous', 'no_match', 'low_information', 'unknown')
    if (reported.get('emitted_windows') != feature['query_windows']
            or result['counts']['test2'].get('emitted_windows') != feature['training_windows']
            or any(type(reported.get('status:' + status, 0)) is not int
                   or reported.get('status:' + status, 0) != query_counts[status] for status in statuses)):
        raise ValueError('passed execution must retain exact all-status query counters')
    if (terminal.get('status') != 'passed' or type(terminal.get('tool_exit_code')) is not int or terminal['tool_exit_code'] != 0
            or terminal.get('receipt_sha256') != digest(bodies['producer_execution'])
            or terminal.get('matching_epochs_remaining') != []
            or terminal.get('group_members_remaining') != []
            or not execution.get('entry_epochs')
            or terminal.get('known_epochs') != execution['entry_epochs']
            or set(terminal.get('known_groups', [])) != {row['pgid'] for row in execution['entry_epochs']}):
        raise ValueError('exact successful postreturn execution terminal proof required')
    whole = terminal.get('whole_bash_real_seconds')
    if type(whole) not in (int, float) or not duration <= whole < 90:
        raise ValueError('whole execution time qualification required')
    return {'status': 'feature-first-artifacts-qualified-for-opaque-reference-acquisition',
            'artifact_sha256': dict(expected_sha256), 'training_windows': feature['training_windows'],
            'query_windows': feature['query_windows'], 'metric_scoring_allowed': False,
            'numeric_reference_parsing_authorized': False, 'physical_FPR': None,
            'scope': 'byte identity and passed declared execution only; no physical attestation or new runtime permission'}
