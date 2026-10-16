"""Reconcile saved real experiments and already-cached label artifacts; no replay.

Only aggregate reports, the small covariance artifact and the small sparse-label
CSV are hashed. No magnetic/position rows are parsed and no archive is opened.
"""
import argparse
import hashlib
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]


def report(path):
    if path.stat().st_size > 1_000_000:
        raise ValueError('aggregate report exceeds read cap')
    data = path.read_bytes()
    return json.loads(data), hashlib.sha256(data).hexdigest()


def cached_small(path, expected_sha, expected_size=None):
    if not path.is_file():
        return {'available': False, 'current_identity_verified': False}
    size = path.stat().st_size
    if size > 1_000_000:
        raise ValueError('only small label artifacts may be hashed in this check')
    sha = hashlib.sha256(path.read_bytes()).hexdigest()
    if sha != expected_sha or expected_size is not None and size != expected_size:
        raise ValueError('cached label artifact differs from original measured identity')
    return {'available': True, 'bytes': size, 'sha256': sha, 'current_identity_verified': True,
            'rows_or_coordinates_parsed': False}


def check(ipin_cache, nclt_cache):
    ipin, ipin_sha = report(ROOT / 'experiments/magnetic-revisit/results-native.json')
    nclt, nclt_sha = report(ROOT / 'experiments/nclt-magnetic-reference/results.json')
    acquisition, acquisition_sha = report(ROOT / 'experiments/nclt-magnetic-reference/acquisition.json')
    entrance, entrance_sha = report(ROOT / 'experiments/magnetic-revisit/results-entrance-native.json')
    trials = {}
    for trial, record in ipin['trials'].items():
        scored = record['magnetic_only']
        if sum(scored['outcomes'].values()) != scored['proposed_pairs']:
            raise ValueError('saved candidate denominator mismatch')
        if scored['scored_pairs'] != 0 or scored['outcomes'].get('unscorable_missing_endpoint_reference') != scored['proposed_pairs']:
            raise ValueError('new endpoint coverage requires explicit independent-window inspection')
        trials[trial] = {'emitted_candidate_pairs': scored['proposed_pairs'],
                         'both_endpoints_independently_scored': scored['scored_pairs'],
                         'missing_endpoint_reference': scored['outcomes']['unscorable_missing_endpoint_reference'],
                         'full_window_independent_negative_universe_available': False}
    # The entrance experiment retains the measured organizer member hash.
    trial03 = entrance['trials']['03']
    reference_sha = trial03['reference_member_sha256']
    small_ipin = cached_small(ipin_cache / 'GT_IPIN2025_T3_ScoringTrial03.csv', reference_sha)
    cov = acquisition['sources']['cov_2012-01-08.csv']
    small_nclt = cached_small(nclt_cache / 'cov_2012-01-08.csv', cov['observed_sha256'], cov['bytes'])
    frozen = nclt['modes']['frozen_first_half']['verification_candidates']
    graph = frozen['exact_graph_node_past_1s']
    dense = frozen['dense_provided_past_0_1s']
    if nclt['reference']['counts']['exact_graph_timestamp_joins'] != 0 or graph['scored_proxy_pairs'] != 0:
        raise ValueError('changed graph coverage requires a distinct source review')
    if dense['proposed_pairs'] != 40 or dense['outcomes'] != {'conflicting_proxy': 40}:
        raise ValueError('original 40-pair stressor result changed')
    return {
        'status': 'abstain-independent-public-false-positive-estimate',
        'generation_or_threshold_tuning_performed': False,
        'public_signal_or_coordinate_rows_parsed': False,
        'small_cached_label_files_read_for_hash_only': True,
        'saved_reports_sha256': {'ipin_native': ipin_sha, 'ipin_entrance_native': entrance_sha,
                                 'nclt_results': nclt_sha, 'nclt_acquisition': acquisition_sha},
        'current_small_cached_label_artifacts': {'IPIN_trial03_sparse_labels': small_ipin, 'NCLT_covariance': small_nclt},
        'IPIN_native': trials,
        'NCLT_frozen': {'verification_candidates': dense['proposed_pairs'], 'dense_conflicting_proxies': 40,
                         'exact_graph_timestamp_joins': 0, 'covariance_timestamps_without_exact_pose_join':
                         nclt['reference']['counts']['graph_timestamps_without_exact_dense_join'],
                         'independent_reference': False, 'dense_reference': 'source-correlated odometry interpolation',
                         'provided_pose_error_bound_m': None},
        'missing_evidence': [
            'Independent full-window place/revisit labels for both enrolled and queried windows',
            'A feature-independent predeclared negative-query universe including no-match and abstention queries',
            'NCLT exact graph timestamp joins and independently bounded reference/origin error',
            'Independent trial/episode sampling; overlapping windows are not independent observations'],
        'qualified_revisit': False, 'population_false_positive_rate': None, 'auto_fix_authorized': False,
        'large_cached_artifact_rehash_performed': False,
        'dataset_notice': 'IPIN CC-BY-4.0 and NCLT ODbL-1.0/DbCL-1.0; see DATA-NOTICE.md',
    }


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--ipin-cache', type=Path, default=Path('/workspace/scratch/ipin2025-track3'))
    parser.add_argument('--nclt-cache', type=Path, default=Path('/tmp/walkthu-nclt-20120108'))
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    value = check(args.ipin_cache, args.nclt_cache)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open('x') as stream:
        stream.write(json.dumps(value, indent=2, allow_nan=False) + '\n')
    print(json.dumps({'status': value['status'], 'IPIN_candidates': sum(t['emitted_candidate_pairs'] for t in value['IPIN_native'].values()),
                      'NCLT_conflicting_proxies': 40, 'population_false_positive_rate': None}))
