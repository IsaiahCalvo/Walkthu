"""Matched-input axis availability experiment, never heading accuracy."""
import argparse
from collections import Counter
import hashlib
import json
import math
from pathlib import Path

from run_public import ROOT, MD5, distribution, load_ipin, replay
from frequency_axis import FrequencyAxisCandidate


class Queries:
    def __init__(self):
        self.axes = []
        self.frequencies = []

    def __call__(self, estimate):
        axis = None if estimate is None else estimate['axis_hypotheses_rad']
        self.axes.append(None if axis is None else axis[0])
        if axis is not None:
            frequency = estimate.get('peak_frequency_hz')
            if frequency is not None:
                self.frequencies.append(frequency)


def agreement(a, b):
    if len(a) != len(b):
        raise AssertionError('Candidate query schedules differ')
    states, deltas = Counter(), []
    for left, right in zip(a, b):
        key = ('both' if left is not None and right is not None else
               'pca_only' if left is not None else
               'frequency_only' if right is not None else 'neither')
        states[key] += 1
        if key == 'both':
            deltas.append(abs(math.degrees((left-right+math.pi/2)%math.pi-math.pi/2)))
    return {'availability_counts': dict(states),
            'axis_disagreement_degrees_modulo_180': distribution(deltas),
            'interpretation': 'Agreement is not independent correctness evidence'}


def compare(events, expected_baseline=None):
    pca_queries, frequency_queries = Queries(), Queries()
    pca = replay(events, on_query=pca_queries)
    if expected_baseline is not None and pca != expected_baseline:
        raise AssertionError('PCA baseline changed; investigate before comparison')
    frequency = replay(events, axis_factory=FrequencyAxisCandidate, on_query=frequency_queries)
    return {'pca': pca, 'frequency': frequency,
            'matched_query_comparison': agreement(pca_queries.axes, frequency_queries.axes),
            'available_peak_frequency_hz': distribution(frequency_queries.frequencies),
            'saved_pca_baseline_exact_match': expected_baseline is not None}


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--ipin', type=Path, required=True)
    parser.add_argument('--output', type=Path, default=Path('/tmp/walkthu-frequency-comparison.json'))
    args = parser.parse_args()
    checksum = hashlib.md5()
    with args.ipin.open('rb') as stream:
        for block in iter(lambda: stream.read(1024*1024), b''):
            checksum.update(block)
    digest = checksum.hexdigest()
    if digest != MD5:
        raise ValueError('Organizer archive checksum mismatch')
    folder = Path(__file__).resolve().parent
    baseline_path = folder / 'results.json'
    baseline = json.loads(baseline_path.read_text())
    profile_hash = sha(folder / 'source-profile.json')
    if profile_hash != baseline['source_profile_sha256']:
        raise AssertionError('Source profile differs from saved baseline')
    result = {'evidence_class': 'exploratory_real_data_axis_availability_not_accuracy',
              'archive_md5': digest, 'source_profile_sha256': profile_hash,
              'preserved_pca_result_sha256': sha(baseline_path),
              'comparison_protocol_sha256': sha(folder / 'frequency-comparison-protocol.md'),
              'candidate_protocol_sha256': sha(ROOT / 'experiments/carry-heading/frequency-axis-protocol.md'),
              'frequency_candidate_parameters': FrequencyAxisCandidate.configuration(),
              'physical_qualification_verified': False,
              'trials': {}}
    for trial in ('03', '04'):
        member = f'IPIN2025_T3_ScoringTrial{trial}'+('sorted.txt' if trial == '04' else '.txt')
        recording = load_ipin(args.ipin, member)
        if recording.references:
            raise AssertionError('No inline position references allowed')
        if recording.metadata['sha256'] != baseline['trials'][trial]['raw_log_sha256']:
            raise AssertionError('Sensor member differs from saved baseline')
        result['trials'][trial] = {
            'raw_log_sha256': recording.metadata['sha256'], 'observations': len(recording.events),
            **compare(recording.events, baseline['trials'][trial]['diagnostic'])}
        print(f'Fixed frequency comparison trial {trial} complete', flush=True)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2, allow_nan=False)+'\n')


if __name__ == '__main__':
    main()
