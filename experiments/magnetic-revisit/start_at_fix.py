"""Native-clock magnetic ablation with all pre-initial-fix observations withheld."""
import argparse
from collections import Counter
from dataclasses import asdict, dataclass
import hashlib
import json
import math
from pathlib import Path
import zipfile

from detector import Config
from evaluation import summarize
from pair_audit import ObservedWindow, audit_windows
from run_public import ARCHIVE_MD5, checksum, generate, load_ipin


def first_fix_time(references):
    """Disclose only the first label's time, never its position or later labels."""
    if not references:
        raise ValueError('An explicit initial fix is required; no start time inferred')
    t = references[0].t
    if type(t) not in (int, float) or not math.isfinite(t):
        raise ValueError('Initial fix time must be finite receipt-clock seconds')
    return t


@dataclass(frozen=True)
class NativeRun:
    pairs: tuple
    decisions: tuple
    diagnostics: dict
    timing: dict


def run_native(events, device_id, start_s=None):
    """Generate with fresh history/radio state; input is observations and time only.

    Earlier rows are counted for audit but never passed to generate. No first-fix
    coordinates/floor or future reference enters this boundary. Original receipt
    and native epochs remain untouched; rows are not reordered by native time.
    """
    if start_s is not None and (type(start_s) not in (int, float) or not math.isfinite(start_s)):
        raise ValueError('Start time must be finite receipt-clock seconds')
    events = tuple(events)
    if not events:
        raise ValueError('Cannot replay an empty observation stream')
    kept = tuple(event for event in events if start_s is None or event.t >= start_s)
    if not kept:
        raise ValueError('No observations at or after the initial fix')
    decisions = []
    pairs, diagnostics = generate(kept, device_id, feature_clock='native', decision_log=decisions)
    origin = events[0].t if start_s is None else start_s
    discarded = Counter(event.kind for event in events if start_s is not None and event.t < start_s)
    timing = {
        'start_policy': 'full_log' if start_s is None else 'first_disclosed_fix_time_only',
        'observations_retained': len(kept),
        'observations_discarded_before_fix': len(events)-len(kept),
        'discarded_before_fix_by_kind': dict(discarded),
        'removed_preparation_seconds': 0 if start_s is None else start_s-events[0].t,
        'first_observation_delay_from_start_s': kept[0].t-origin,
        'first_emitted_window_delay_from_start_s': decisions[0][1]-origin if decisions else None,
        'initial_window_state': 'fresh_detector_and_radio_no_previous_samples',
    }
    return NativeRun(tuple(pairs), tuple(decisions), diagnostics, timing)


def score_run(run, references):
    """References are used only after the entire generation pass has finished."""
    return {
        'timing_and_discarded_input': run.timing,
        'diagnostic': run.diagnostics,
        'magnetic_only': summarize(run.pairs, references),
        'magnetic_with_radio_available_pass': summarize([p for p in run.pairs if p.radio_gate == 'pass'], references),
        'radio_rejected': summarize([p for p in run.pairs if p.radio_gate == 'reject'], references),
        'radio_unavailable': summarize([p for p in run.pairs if p.radio_gate == 'unavailable'], references),
        'radio_context_evicted': summarize([p for p in run.pairs if p.radio_gate == 'context_evicted'], references),
        'exploratory_sparse_window_pair_audit': audit_windows(
            [ObservedWindow(*row) for row in run.decisions], references),
    }


def _reference_sha(path, basename):
    with zipfile.ZipFile(path) as archive:
        matches = [name for name in archive.namelist() if name.endswith('/'+basename)]
        if len(matches) != 1:
            raise ValueError('Choose one exact reference member basename')
        return hashlib.sha256(archive.read(matches[0])).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--ipin', type=Path, required=True)
    parser.add_argument('--output', type=Path, default=Path('/tmp/walkthu-entrance-native.json'))
    args = parser.parse_args()
    checksum(args.ipin)
    directory = Path(__file__).resolve().parent
    result = {
        'evidence_class': 'real_public_start_at_first_fix_ablation_with_sparse_held_out_checks',
        'base_revision': '6e1229a8d1aa5b5a3ef9d6cc1169dbc43e45f921',
        'archive_md5': ARCHIVE_MD5,
        'feature_clock': 'native_in_unchanged_receipt_arrival_order',
        'detector_config_unchanged': asdict(Config()),
        'implementation_sha256': {name: hashlib.sha256((directory/name).read_bytes()).hexdigest()
                                  for name in ('start_at_fix.py','run_public.py','detector.py','evaluation.py','pair_audit.py')},
        'radio_gate': {'window_s': 5, 'strongest_limit': 12, 'minimum_rssi_dbm': -85, 'minimum_jaccard': 0.5},
        'limits': [
            'First held-out reference time stands in for user initial I am here; location/floor not passed to detector',
            'All observations before that time are withheld, not used for state/calibration/radio enrollment',
            'Recorded sensor may already be internally calibrated by OS/hardware; this cannot recreate cold sensor startup',
            'The first reference need not be a literal building entrance or beginning of the actual walking route',
            'Native epochs stay unchanged, receipt endpoints join by observation identity, no native-clock resort or fit',
            'Sparse endpoint labels leave online candidate pairs unknown; unknown is not correct',
            'Reference-selected pair audit is exploratory correlated feature evidence, not online recall or positioning accuracy',
            'No prior threshold retuning, speed/reversal invariance, pose correction or new phone walk',
            'Two recordings share one competition environment, not independent building/device qualification',
        ],
        'trials': {},
    }
    for trial in ('03','04'):
        member = f'IPIN2025_T3_ScoringTrial{trial}'+('sorted.txt' if trial == '04' else '.txt')
        refs_member = f'GT_IPIN2025_T3_ScoringTrial{trial}.csv'
        recording = load_ipin(args.ipin, member, refs_member)
        start_s = first_fix_time(recording.references)
        baseline = run_native(recording.events, f'public-scoring{trial}')
        print(f'Trial {trial}: full-log native replay complete', flush=True)
        cutoff = run_native(recording.events, f'public-scoring{trial}', start_s)
        print(f'Trial {trial}: first-fix replay complete', flush=True)
        result['trials'][trial] = {
            'raw_log_sha256': recording.metadata['sha256'],
            'reference_member_sha256': _reference_sha(args.ipin, refs_member),
            'full_log_native_baseline': score_run(baseline, recording.references),
            'first_fix_native_no_prerecorded_preparation': score_run(cutoff, recording.references),
        }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2, allow_nan=False)+'\n')
    print(f'Derived counts and hashes: {args.output}', flush=True)


if __name__ == '__main__':
    main()
