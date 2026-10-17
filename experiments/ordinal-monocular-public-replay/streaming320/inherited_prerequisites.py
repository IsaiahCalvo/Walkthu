# SPDX-License-Identifier: MIT
"""Read existing sealed diagnostics only; never executes a reference or estimator."""
import json, math, re
from pathlib import Path
from evidence import digest, pinned


def need(ok, reason):
    if not ok: raise ValueError('PnP-prerequisite:' + reason)


def read(plan, key):
    path = plan['prerequisites'][key]
    pinned(path, plan['pins'][path])
    need(Path(path).stat().st_size <= 1024**2, 'bounded-metadata')
    return json.loads(Path(path).read_text())


def finite(value, limit):
    return type(value) in (int, float) and math.isfinite(value) and 0 < value < limit


def terminal(plan, label, schema, cap):
    worker = read(plan, label + '_worker'); owner = read(plan, label + '_owner'); tool = read(plan, label + '_tool')
    need(tool['schema'] == schema and type(tool['actual_tool_exit']) is int and tool['actual_tool_exit'] == 0,
         label + '-actual-tool-exit')
    if 'plan_sha256' in tool:
        need(tool['plan_sha256'] == plan['prerequisite_plans'][label], label + '-actual-tool-plan')
    wall = tool.get('monotonic_whole_s', tool.get('actual_bash_wall_s'))
    need(finite(wall, cap), label + '-actual-whole')
    t = tool.get('outer_result')
    if t is None: t = json.loads(tool['stdout'])
    need(t['status'] == 'passed' and t['actual_inner_exit'] == 0 and t['publisher_exit'] == 0
         and t['final_owned'] == [] and t['whole_cap_s'] == cap, label + '-terminal')
    publication = t['publication']; owner_path = plan['prerequisites'][label + '_owner']
    need(publication['receipt'] == owner_path and publication['sha256'] == plan['pins'][owner_path]['sha256']
         and publication['job_passed'] is True and publication['inner_receipt_verified'] is True,
         label + '-actual-owner-publication')
    worker_path = plan['prerequisites'][label + '_worker']
    need(owner['schema'] == 'walkthu-magnetic-support-owned-watchdog-v4'
         and owner['expected_plan_sha256'] == plan['prerequisite_plans'][label]
         and owner['inner_receipt'] == worker_path
         and owner['inner_receipt_sha256'] == plan['pins'][worker_path]['sha256']
         and owner['inner_receipt_verified'] is True and owner['job_exit'] == 0 and owner['job_passed'] is True,
         label + '-actual-inner-receipt')
    for stage in ('work', 'publication'):
        phase = t['phase_observations'][stage]
        need(phase['actual_child_exit'] == 0 and phase['within_declared_phase'] is True
             and phase['completion_observed_s_from_start'] <= phase['deadline_s_from_start'], label + '-phase')
    need(owner['phase_observations_before_publication']['work'] == t['phase_observations']['work'], label + '-actual-work-join')
    for name in ('job_cleanup', 'publication_cleanup'):
        need(t[name]['initial'] == [] and t[name]['remaining'] == [], label + '-owned-cleanup')
    need(owner['job_cleanup']['remaining'] == [] and worker['status'] == 'passed'
         and worker['child_exit'] == 0 and worker['source_unchanged'] is True, label + '-source-worker')
    return worker, tool


def qualify(plan):
    historic = read(plan, 'failed27_worker'); ht = read(plan, 'failed27_tool')
    need(historic['status'] == 'failed' and historic['source_unchanged'] is True
         and historic['observed_TAP_counts'] == {'tests':27,'pass':26,'fail':1,'cancelled':0,'skipped':0,'todo':0}
         and historic['actual_test_exit'] == 1 and ht['actual_tool_exit'] == 1
         and ht['outer_result']['status'] == 'failed' and ht['outer_result']['actual_inner_exit'] == 1
         and ht['outer_result']['final_owned'] == [] and ht['known_groups_remaining'] == [], 'old-failed27-not-rewritten')
    c, ct = terminal(plan, 'controls', 'walkthu-ordinal-controls-actual-tool-observation/v1', 60)
    need(c['schema'] == 'walkthu-ordinal-monocular-controls-worker/v1' and c['authored_tests'] == 42
         and c['actual_test_exit'] == 0 and c['source_pre_held'] is True and c['source_post_held'] is True
         and c['numerical_initializer_controls_completed'] is True and c['remaining_direct_child'] is None,
         'actual42-worker')
    need(c['observed_TAP_counts'] == {'tests':42,'pass':42,'fail':0,'cancelled':0,'skipped':0,'todo':0}, 'actual42-counts')
    tap_path = plan['prerequisites']['controls_TAP']; pinned(tap_path, plan['pins'][tap_path])
    tap = Path(tap_path).read_text()
    need(digest(tap_path) == c['TAP_sha256'] and len(re.findall(r'^ok \d+ - ', tap, re.M)) == 42, 'actual42-TAP')
    for name in plan['bootstrap_positive_names']:
        need(len(re.findall(r'^ok \d+ - ' + re.escape(name) + '$', tap, re.M)) == 1, 'actual-positive-control')
    need(bool(ct['known_live_identity_post_absence']) and all(v is True for v in ct['known_live_identity_post_absence'].values())
         and all(v == 0 for v in ct['OOM'].values()), 'actual42-caller-absence-OOM')
    s, st = terminal(plan, 'sameA', 'walkthu-same-A-SVD-external-tool-observation/v1', 45)
    need(s['schema'] == 'walkthu-same-A-SVD-reference-worker/v1' and s['active_checks_under_original_gate'] is True
         and s['matrix_sha256'] == plan['same_A_sha256'] and st['outer_group_absent'] is True
         and [r['name'] for r in s['stages']] == ['original-JSfeat','NumPy-reference']
         and all(r['actual_exit'] == 0 and r['status'] == 'passed' for r in s['stages']), 'SAMEA-reference')
    metrics = read(plan, 'sameA_metrics')
    need(metrics['matrix_sha256'] == plan['same_A_sha256'] and metrics['original_arithmetic_gate'] == .0001
         and metrics['threshold_changed'] is False and metrics['old_fullU_gate_failure_not_erased'] is True,
         'SAMEA-unchanged-gate')
    for key, field in [('JS_activeU_first9','max_abs_residual'), ('JS_fullV9','max_abs_residual'),
                       ('JS_full38x9_reconstruction','relative_frobenius')]:
        value = metrics[key][field]
        need(type(value) in (int,float) and math.isfinite(value) and 0 <= value < .0001, 'SAMEA-active-factors')
    b, bt = terminal(plan, 'comparison', 'walkthu-scene-v2-ten-case-external-tool-observation/v1', 120)
    need(b['schema'] == 'walkthu-ordinal-comparison-worker/v1' and b['actual_comparison_completed'] is True
         and b['camera_or_public_data_read'] is False and b['prerequisite']['actual42_controls_verified'] is True
         and b['prerequisite']['independent_SAMEA_verified'] is True, 'actual-comparison-worker')
    need([r['name'] for r in b['stages']] == ['seal-inputs','portable','opencv','score']
         and all(r['actual_exit'] == 0 and r['status'] == 'passed' and finite(r['wall_s'], r['cap_s']) for r in b['stages']),
         'actual-comparison-stages')
    need(bool(bt['actual_group_post_absence']) and all(v is True for v in bt['actual_group_post_absence'].values())
         and bool(bt['known_identity_post_absence'])
         and all(v['original_identity_absent'] is True for v in bt['known_identity_post_absence'].values())
         and all(v == 0 for v in bt['final3OOM'].values()), 'comparison-caller-absence-OOM')
    need(b['input_and_method_seals'] == plan['comparison_seals'], 'actual-comparison-seal-set')
    for path, sha in b['input_and_method_seals'].items():
        pinned(path, plan['pins'][path]); need(sha == plan['pins'][path]['sha256'], 'actual-comparison-seal-body')
    result = read(plan, 'comparison_result')
    need(result['schema'] == 'walkthu-ordinal-eight-point-vs-opencv-five-point-authored-comparison/v1'
         and result['status'] == 'completed-diagnostics' and result['case_count'] == 10 and result['input_pair_count'] == 600
         and result['portable_algorithm'] == 'ordinal-monocular-eight-point-policy/v2-thin-svd'
         and result['comparison_plan_sha256'] == plan['prerequisite_plans']['comparison'], 'actual-comparison-scope')
    for key in ('required_positive_regressions','required_abstention_violations',
                'required_reference_positive_unavailable','required_clean_analytic_regressions'):
        need(type(result[key]) is int and result[key] == 0, 'actual-comparison-required-predicate')
    return {'previous_failed27_preserved':True,'actual42_verified':True,'independent_SAMEA_verified':True,'actual10scene600pairs_verified':True,
            'reference_or_camera_executed_here':False,'metric_up_or_phone_authority':False}
