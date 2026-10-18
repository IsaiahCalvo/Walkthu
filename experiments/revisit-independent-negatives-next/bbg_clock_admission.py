# SPDX-License-Identifier: MIT
"""Clock/tracking-only eligibility after passed opaque source acquisition."""
import json

from empirical_inventory_gate import digest, is_sha
from empirical_reference_admission import zero_oom

ROLES = ('reference_acquisition', 'reference_terminal', 'reference_plan', 'reference_admission')


def qualify(bodies, expected, feature_admission):
    if (set(bodies) != set(ROLES) or set(expected) != set(ROLES)
            or any(type(body) is not bytes or len(body) > 65536 for body in bodies.values())
            or any(not is_sha(expected[role]) or digest(bodies[role]) != expected[role] for role in ROLES)):
        raise ValueError('four exact bounded opaque-acquisition artifacts required')
    receipt, terminal, plan, prefix = (json.loads(bodies[role]) for role in ROLES)
    if (receipt.get('status') != 'passed' or receipt.get('phase') != 'references'
            or receipt.get('plan_sha256') != digest(bodies['reference_plan'])
            or receipt.get('error') is not None
            or any(receipt.get(key) is not True for key in ('source_pre_held', 'source_post_held', 'source_final_held'))
            or not zero_oom(receipt.get('oom_deltas'))
            or type(receipt.get('peak_rss_bytes')) is not int or not 0 < receipt['peak_rss_bytes'] <= 128 * 1024**2
            or type(receipt.get('seconds')) not in (int, float) or not 0 < receipt['seconds'] < 50):
        raise ValueError('complete opaque source execution must have passed every outer guard')
    if (prefix.get('status') != feature_admission['status']
            or prefix.get('artifact_sha256') != feature_admission['artifact_sha256']
            or prefix.get('reference_plan_sha256') != digest(bodies['reference_plan'])
            or type(prefix.get('reference_member_bodies_opened')) is not int or prefix['reference_member_bodies_opened'] != 0
            or prefix.get('numeric_optical_values_consumed') is not False
            or plan.get('numeric_reference_parsing_allowed') is not False
            or plan.get('feature_first_artifact_sha256') != feature_admission['artifact_sha256']):
        raise ValueError('passed feature-first prefix and unchanged acquisition plan required')
    if (terminal.get('status') != 'passed' or type(terminal.get('tool_exit_code')) is not int or terminal['tool_exit_code'] != 0
            or terminal.get('receipt_sha256') != digest(bodies['reference_acquisition'])
            or terminal.get('matching_epochs_remaining') != [] or terminal.get('group_members_remaining') != []
            or not receipt.get('entry_epochs') or terminal.get('known_epochs') != receipt['entry_epochs']
            or set(terminal.get('known_groups', [])) != {row['pgid'] for row in receipt['entry_epochs']}
            or type(terminal.get('whole_bash_real_seconds')) not in (int, float)
            or not receipt['seconds'] <= terminal['whole_bash_real_seconds'] < 55):
        raise ValueError('successful complete opaque terminal proof required')
    expected_members = {member['id']: member for member in plan['members'] if member['id'] in ('test2_bbg', 'test3_bbg')}
    observed = receipt.get('members', [])
    if len(observed) != 2 or set(expected_members) != {'test2_bbg', 'test3_bbg'} or len({m['id'] for m in observed}) != 2:
        raise ValueError('exactly two complete declared optical members required')
    sources = {}
    for member in observed:
        declared = expected_members.get(member['id'])
        if (declared is None or member.get('name') != declared['name']
                or member.get('compressed_bytes') != declared['compressed']
                or member.get('expanded_bytes') != declared['uncompressed']
                or member.get('crc32_verified') is not True or member.get('deflate_eof_verified') is not True
                or not is_sha(member.get('expanded_observed_sha256'))):
            raise ValueError('complete declared size/CRC/EOF and SHA source proof required')
        sources[member['id'].split('_')[0]] = {'bytes': member['expanded_bytes'],
            'sha256': member['expanded_observed_sha256']}
    return {'sources': sources, 'clock_tracking_only_eligible': True,
            'optical_position_attitude_parse_allowed': False, 'physical_FPR': None}
