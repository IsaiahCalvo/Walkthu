# SPDX-License-Identifier: MIT
"""Reference acquisition is impossible until a source-bound feature seal checks.

Producer declarations and byte hashes are audit evidence, not physical attestation.
This gate never reads any optical source. Metric scoring remains separately gated.
"""
import hashlib
import json
from empirical_reference import Window, Query, close_inventory

FEATURE_IDS = ('test2_maggie', 'test3_maggie')
REFERENCE_IDS = ('test2_bbg', 'test3_bbg')
SEAL_PROTOCOL = 'uav-feature-only-before-reference-v1'
SEAL_PROTOCOL_V2 = 'uav-feature-only-before-reference-scoped-v2'
FEATURE_LENGTHS = (34327091, 41710960)
FEATURE_COMPRESSED_LENGTHS = (7767438, 9484898)


def is_sha(value):
    return isinstance(value, str) and len(value) == 64 and all(x in '0123456789abcdef' for x in value)


def reference_scope_v2():
    """Prior schema access is explicit; feature generation did not consume it."""
    return {'optical_numeric_values_consumed': False,
            'complete_BBG_acquired_in_this_evaluation_before_seal': False,
            'historical_BBG_schema_prefix_downloaded_and_expanded': True,
            'historical_BBG_prefix_numeric_values_consumed': False,
            'historical_BBG_prefix_input_to_producer': False,
            'historical_study_fully_reference_blind': 'not_established'}


def reference_scope_v2_valid(seal):
    actual, expected = seal.get('reference_access_scope'), reference_scope_v2()
    return (type(actual) is dict and actual.keys() == expected.keys()
            and all(type(actual[key]) is type(value) and actual[key] == value
                    for key, value in expected.items()))


def digest(data):
    return hashlib.sha256(data).hexdigest()


def validate_reference_gate(feature_receipt_bytes, inventory_bytes, seal_bytes):
    if any(not isinstance(x, bytes) or len(x) > 8 * 1024**2 for x in (feature_receipt_bytes, inventory_bytes, seal_bytes)):
        raise ValueError('bounded immutable receipt/inventory/seal required')
    receipt, inventory, seal = map(json.loads, (feature_receipt_bytes, inventory_bytes, seal_bytes))
    if (receipt.get('status') != 'passed' or receipt.get('phase') != 'features'
            or tuple(m['id'] for m in receipt.get('members', [])) != FEATURE_IDS
            or receipt.get('source_pre_held') is not True
            or receipt.get('source_post_held') is not True or receipt.get('source_final_held') is not True
            or receipt.get('content_parsed') is not False or receipt.get('optical_rows_parsed') is not False
            or receipt.get('error') is not None
            or receipt.get('oom_deltas') != {'oom': 0, 'oom_kill': 0, 'oom_group_kill': 0}):
        raise ValueError('complete fixed feature-source receipt required')
    for m, name, expanded, compressed in zip(receipt['members'], FEATURE_IDS, FEATURE_LENGTHS, FEATURE_COMPRESSED_LENGTHS):
        if (m.get('name') != '20220414_researchData/flight_data/' + name + '.csv'
                or m.get('expanded_bytes') != expanded or m.get('compressed_bytes') != compressed
                or m.get('crc32_verified') is not True or m.get('deflate_eof_verified') is not True
                or not is_sha(m.get('expanded_observed_sha256'))
                or not is_sha(m.get('compressed_observed_sha256'))):
            raise ValueError('complete fixed feature-member identity and body hashes required')
    if seal.get('protocol') == SEAL_PROTOCOL_V2 and not reference_scope_v2_valid(seal):
        raise ValueError('scoped numeric-reference exclusion and historical schema access required')
    if (seal.get('protocol') not in (SEAL_PROTOCOL, SEAL_PROTOCOL_V2) or seal.get('closed') is not True
            or seal.get('inventory_sha256') != digest(inventory_bytes)
            or seal.get('feature_receipt_sha256') != digest(feature_receipt_bytes)
            or seal.get('source_streams_consumed_complete') is not True
            or seal.get('optical_reference_accessed') is not False):
        raise ValueError('closed complete feature-only inventory before optical reference required')
    if (seal.get('training_episode') != 'test2' or seal.get('query_episode') != 'test3'
            or seal.get('verification_enrollment') is not False
            or not is_sha(seal.get('producer_source_sha256'))):
        raise ValueError('fixed episode split and identified feature producer required')
    expected_sources = {m['id']: m['expanded_observed_sha256'] for m in receipt['members']}
    if seal.get('feature_source_sha256') != expected_sources:
        raise ValueError('feature inventory must bind BOTH full Maggie source bodies')
    def window(obj):
        return Window(obj['id'], obj['episode'], obj['clock'], tuple(obj['sample_ns']))
    training = [window(w) for w in inventory['training']]
    queries = [Query(window(q['window']), q['status'], q['old_id']) for q in inventory['queries']]
    if close_inventory(training, queries) != inventory_bytes:
        raise ValueError('canonical complete all-status feature inventory required')
    if any(w.episode != 'test2' for w in training) or any(q.window.episode != 'test3' for q in queries):
        raise ValueError('fixed preselected enrollment/heldout episodes required')
    return {'feature_receipt_sha256': digest(feature_receipt_bytes),
            'inventory_sha256': digest(inventory_bytes), 'seal_sha256': digest(seal_bytes),
            'training_windows': len(training), 'query_windows': len(queries),
            'metric_scoring_allowed': False, 'optical_rows_parsed': False,
            'qualification': 'byte identity and source declarations only; no physical attestation'}


def metric_reference_qualified(protocol):
    """Acquisition/seal alone cannot make native coordinates metres/shared-frame."""
    return (protocol.get('unit_status') == 'qualified-primary-source'
            and protocol.get('shared_frame_status') == 'qualified-primary-source'
            and protocol.get('metric_unit') == 'm'
            and isinstance(protocol.get('shared_frame_id'), str) and bool(protocol['shared_frame_id'])
            and is_sha(protocol.get('unit_evidence_sha256')) and is_sha(protocol.get('frame_evidence_sha256')))
