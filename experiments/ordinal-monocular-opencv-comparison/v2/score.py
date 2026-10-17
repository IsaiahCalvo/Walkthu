"""MIT. AFTER both method seals, compare analyticR and oriented unitT; no fitted alignment."""
import argparse
import json
from pathlib import Path
import numpy as np
from common import inputs, pinned, write
from geometry import pose_metrics, alternatives


def method(output, name, input_sha):
    seal = json.loads((output/(name+'-seal.json')).read_bytes())
    raw = pinned({**seal, 'path': str(output/(name+'-results.json'))})
    value = json.loads(raw)
    if value['input_sha256'] != input_sha or value['truthFileOpened'] is not False or len(value['cases']) != 10:
        raise ValueError('both-method-seals-before-truth')
    return value


def main():
    p = argparse.ArgumentParser(); p.add_argument('output', type=Path); a = p.parse_args()
    data, seal = inputs(a.output); input_sha = seal['inputs']['sha256']
    portable = method(a.output, 'portable', input_sha)
    reference = method(a.output, 'opencv', input_sha)
    # No analytic expected pose is loaded until BOTH numerical outputs are sealed.
    if portable['algorithm'] != seal['portableAlgorithmExpected']: raise ValueError('actual-v2-policy-identity')
    truth = json.loads(pinned({**seal['authoredTruth'], 'path': str(a.output/'authored-truth.json')}))
    if truth['convention'] != 'X_current=R*X_anchor+t' or len(truth['cases']) != 10:
        raise ValueError('source-defined-analytic-convention')
    rows, positive_regressions, abstention_violations, reference_positive_unavailable, clean_analytic_regressions = [], 0, 0, 0, 0
    for source, js, cv, target in zip(data['cases'], portable['cases'], reference['cases'], truth['cases']):
        if len({source['id'], js['id'], cv['id'], target['id']}) != 1:
            raise ValueError('full-ordered-method-truth-cohort')
        result = js['result']; accepted = result['accepted']
        if type(accepted) is not bool: raise ValueError('actual-portable-status')
        positive_regressions += target['requiredPortable'] is True and not accepted
        abstention_violations += target['requiredPortable'] is False and accepted
        reference_positive_unavailable += target['requiredPortable'] is True and cv['status'] != 'returned-relative-pose-not-VO-qualified'
        K = np.asarray(source['model']['K'], dtype=np.float64).reshape(3, 3)
        record = {'id': source['id'], 'family': target['family'], 'input_pairs': len(source['pairs']),
            'portable': {'accepted': accepted, 'reason': result['reason'], 'actual_checks': result['checks'],
                         'actual_returned_points': len(result.get('points', [])),
                         'reported_four_support_counts': result['checks'].get('poseSupportCounts'),
                         'missing_E_is_unknown_not_reconstructed': 'essential' not in result},
            'opencv': {'status': cv['status'], 'pose_return_is_not_a_qualified_bootstrap': True,
                       'recover_pose_positive_count': cv.get('recover_pose_positive_count'), 'four_alternatives': []}}
        if accepted:
            if len(result['checks']['poseSupportCounts']) != 4:
                raise ValueError('accepted-portable-four-alternatives-required')
            pose = result['currentFromAnchor']; record['portable']['analytic_errors'] = pose_metrics(pose['R'], pose['t'], target)
            R = np.asarray(pose['R']).reshape(3, 3); t = np.asarray(pose['t'])
            expected = np.eye(4); expected[:3, :3] = R.T; expected[:3, 3] = -R.T@t
            record['portable']['worldFromCurrent_inversion_residual_max'] = float(np.abs(np.asarray(result['worldFromCurrentCamera']).reshape(4, 4)-expected).max())
            independent = alternatives(result['essential'], source['pairs'], K)
            record['portable']['independent_OpenCV_decomposition_of_actual_portable_E'] = [
                {k: v for k, v in item.items() if k not in ('R','t')} | {'analytic_errors': pose_metrics(item['R'], item['t'], target)}
                for item in independent]
            record['portable']['independent_decomposition_mask_basis'] = 'all60-inputs; original-essential-mask-unavailable; not-actual-JS-hypothesis-counts'
        for item in cv.get('alternatives', []):
            record['opencv']['four_alternatives'].append({k: v for k, v in item.items() if k not in ('R','t')} |
                {'analytic_errors': pose_metrics(item['R'], item['t'], target)})
        if cv['status'] == 'returned-relative-pose-not-VO-qualified':
            if len(cv['alternatives']) != 4: raise ValueError('actual-four-reference-alternatives')
            record['opencv']['analytic_errors'] = pose_metrics(cv['R'], cv['t'], target)
        if source['id']=='nonplanar-clean':
            for name in ('portable','opencv'):
                error=record[name].get('analytic_errors',{})
                good=(error.get('maximum_rotation_element_error',float('inf'))<.003 and
                      error.get('oriented_unit_translation_cosine',-1) is not None and
                      error.get('oriented_unit_translation_cosine',-1)>.999)
                record[name]['same_original_clean_control_analytic_tolerance_pass']=good
                clean_analytic_regressions+=not good
        rows.append(record)
    report = {'schema': 'walkthu-ordinal-eight-point-vs-opencv-five-point-authored-comparison/v1',
        'comparison_plan_sha256': seal['comparisonPlanSha256'], 'portable_algorithm': portable['algorithm'],
        'status': 'completed-diagnostics' if not positive_regressions and not abstention_violations and not reference_positive_unavailable and not clean_analytic_regressions else 'completed-with-required-case-failure',
        'cases': rows, 'case_count': 10, 'input_pair_count': 600,
        'required_positive_regressions': positive_regressions, 'required_abstention_violations': abstention_violations,
        'required_reference_positive_unavailable': reference_positive_unavailable,
        'required_clean_analytic_regressions':clean_analytic_regressions,
        'clean_analytic_comparison_bounds':{'source':'unchanged original clean positive control','maximum_rotation_element_error_strictly_below':.003,'unit_translation_cosine_strictly_above':.999,'applied_only_to':'nonplanar-clean; independently both methods'},
        'methods_renamed_as_identical': False, 'input_sha256': input_sha,
        'truth_access_after_both_method_seals': True, 'all_outliers_submitted_to_both_methods': True,
        'rotation_fit': False, 'scale_fit': False, 'threshold_retuning': False,
        'metric_pose_qualified': False, 'phone_or_camera_qualified': False, 'map_ready': False,
        'limits': ['Analytic source fixtures, not camera/public data',
                   'Different fixed RANSAC estimators/masks; identical pixel pairs and K, not algorithm identity',
                   'OpenCV relative pose on a degenerate case does not override portable abstention',
                   'JS early rejection exposes noE/four poses; those alternatives remain unavailable',
                   'Four independent decompositions of returned JS E are not hidden original JS inlier-mask proof',
                   'Translation direction is unknown for analytic static/pure rotation; no metric/up/heading claim']}
    write(a.output/'comparison.json', report)
    print(json.dumps({'status': report['status'], 'cases': 10, 'pairs': 600,
                      'positive_regressions': positive_regressions, 'abstention_violations': abstention_violations}))
    return 0 if report['status'] == 'completed-diagnostics' else 1


if __name__ == '__main__': raise SystemExit(main())
