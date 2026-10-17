# SPDX-License-Identifier: MIT
"""Existing completed-proof joins only; never runs a solver or opens provided image data."""
import json
from pathlib import Path
from inherited_prerequisites import qualify as qualify_bootstrap_chain
from reference import qualify_reference11

H = Path(__file__).resolve().parent

def qualify():
    chain = qualify_bootstrap_chain(json.loads((H / 'prerequisites/current34/plan.json').read_text()))
    reference_path = H / 'prerequisites/independent11/completed-proof.json'
    import hashlib
    body = reference_path.read_bytes()
    reference = qualify_reference11({'path': str(reference_path), 'realpath': str(reference_path.resolve()),
                                     'bytes': len(body), 'sha256': hashlib.sha256(body).hexdigest()})
    for label, count in [('streaming53', 53), ('current34', 34), ('streaming28', 28)]:
        value = json.loads((H / ('prerequisites/' + label + '/summary.json')).read_text())
        assert value['actual_tool_exit'] == 0 and value['actual_counts']['tests'] == count
        assert value['actual_counts']['pass'] == count and value['actual_counts']['fail'] == 0 and value['actual_counts']['skipped'] == 0
        assert value['source_pre_held'] and value['source_post_held']
        if label == 'streaming28':
            assert value['final_v4_owned'] == [] and value['known_groups_remaining'] == []
            assert value['outer_wrapper_identity_independently_verified_absent'] is None
        else:
            assert value['final_owned'] == [] and value['known_groups_remaining'] == []
    front = H.parent / 'resolution320'
    for folder, expected in [('controls', 18), ('runtime', 185)]:
        root = front / folder / 'results/actual-v1'
        receipt = json.loads((root / 'receipt.json').read_text())
        tool = json.loads((root / 'tool-observation.json').read_text())
        assert receipt['status'] == 'passed' and receipt['source_pre_post_held'] and receipt['source_final_held']
        assert receipt['remaining_owned'] == [] and all(receipt['group_absence'].values()) and all(p['exit_code'] == 0 for p in receipt['phases'])
        assert tool['actual_tool_exit'] == 0
        if folder == 'controls':
            assert tool['authored_tests_passed'] == expected
        else:
            assert tool['transactions'] == expected and tool['fresh_prefix61_exact']
    return {'actual42_SAMEA_ten_scene_chain': chain, 'independent11': reference,
            'actual53_34_28_18_and_frontend185': True,
            'actual28_outer_identity_unknown_preserved': True,
            'new_reference_solver_image_or_camera_executed': False}
