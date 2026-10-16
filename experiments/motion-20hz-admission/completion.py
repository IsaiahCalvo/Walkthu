"""One fixed completion; immutable original predictors/scorers, no partial state reuse."""
from collections import Counter, defaultdict
import copy
import importlib.util
import json
from pathlib import Path
import time

import public_replay as original

HERE = Path(__file__).resolve().parent
OLD_ROOT = Path('/workspace/scratch/motion-20hz-admission-external')
NEW_ROOT = Path('/workspace/scratch/motion-20hz-admission-completion-external')
CACHE = Path('/workspace/scratch/harth-activity-data')
COMBINED_CAP = 512 * 1024 * 1024
OLD_RUN = OLD_ROOT / 'run-1792149376710527354'
COMPLETE = ('S024', 'S025')
MISSING = ('S026', 'S027')
FILENAMES = ('original50.jsonl', 'timebin50.jsonl', 'retained20.jsonl', 'evaluation-slots.jsonl')


def require_pin(path, expected):
    path = Path(path)
    if path.is_symlink() or not path.is_file() or original.sha(path) != expected:
        raise ValueError('Frozen completion input changed: ' + path.name)


def fixed_files(folder):
    folder = Path(folder)
    if folder.is_symlink() or not folder.is_dir() or set(p.name for p in folder.iterdir()) != set(FILENAMES):
        raise ValueError('Exact four regular prediction files required')
    for name in FILENAMES:
        path = folder / name
        if path.is_symlink() or not path.is_file() or path.stat().st_size > original.FILE_CAP:
            raise ValueError('Invalid prediction file')
    return folder


def completed_files(folder, metadata):
    folder = fixed_files(folder)
    total = 0
    for name in original.METHODS:
        path = folder / (name + '.jsonl')
        entry = metadata['methods'][name]
        if path.stat().st_size != entry['file_bytes']:
            raise ValueError('Completed prediction length changed')
        require_pin(path, entry['sha256'])
        total += path.stat().st_size
    path = folder / 'evaluation-slots.jsonl'
    require_pin(path, metadata['evaluation_slot_sha256'])
    return total + path.stat().st_size


def partial_identity(folder):
    """Opaque byte evidence only. Never parse or feed partial rows to a candidate/scorer."""
    folder = fixed_files(folder)
    return {name: {'bytes': (folder/name).stat().st_size, 'sha256': original.sha(folder/name)}
            for name in FILENAMES}


def all_capacity():
    old = original.capacity(OLD_ROOT)
    new = original.capacity(NEW_ROOT)
    if old + new > COMBINED_CAP:
        raise ValueError('Historical plus completion output cap')
    return {'historical_bytes': old, 'completion_bytes': new,
            'combined_bytes': old + new, 'combined_cap_bytes': COMBINED_CAP}


def verify_original_inputs():
    plan = json.loads((HERE/'completion-freeze.json').read_text())
    for name, digest in plan['original_results_sha256'].items():
        if Path(name).name != name:
            raise ValueError('Invalid original result name')
        require_pin(HERE/'results'/name, digest)
    source = original.verify_method()
    if source != plan['source_freeze_sha256']:
        raise ValueError('Original source freeze changed')
    controls = json.loads((HERE/'results/execution-controls.json').read_text())
    failed = json.loads((HERE/'results/execution-replay.json').read_text())
    prior = json.loads((HERE/'results/public-replay.json').read_text())
    ledger = json.loads((HERE/'results/budget-replay.json').read_text())
    if controls.get('passed') is not True or controls.get('no_child_running') is not True or controls.get('within_budget') is not True:
        raise ValueError('Original controls did not pass completely')
    if (failed.get('status') != 'failed' or failed.get('passed') is not False or failed.get('no_child_running') is not True
            or failed.get('cumulative_wall_s') != 238.5195671239926 or failed.get('source_freeze_sha256') != source):
        raise ValueError('Exact failed original attempt required')
    if (prior.get('status') != 'pending' or prior.get('passed') is not False
            or prior.get('predictions_complete_before_label_access') is not False
            or set(prior.get('subjects', {})) != set(COMPLETE) or prior.get('run_directory') != str(OLD_RUN)):
        raise ValueError('Exact unscored completed checkpoint required')
    if (len(ledger['attempts']) != 1 or ledger['attempts'][0]['status'] != 'failed'
            or ledger['attempts'][0]['wall_s'] != failed['cumulative_wall_s']
            or ledger['attempts'][0]['no_child_running'] is not True):
        raise ValueError('Original failed ledger changed')
    return plan, prior, ledger


def main():
    receipt = HERE/'results/public-replay-completion.json'
    if receipt.exists():
        raise ValueError('One-shot completion receipt already exists')
    started = time.monotonic()
    result = {'status': 'pending', 'passed': False,
              'original_attempt_remains_failed': True, 'subjects': {},
              'predictions_complete_before_label_access': False, 'native_qualified_positions': 0}
    def save():
        temporary = receipt.with_suffix('.json.tmp')
        temporary.write_text(json.dumps(result, indent=2, allow_nan=False)+'\n')
        temporary.replace(receipt)
    save()
    try:
        plan, prior, _ = verify_original_inputs()
        original.external(OLD_ROOT); original.external(NEW_ROOT)
        if OLD_RUN.is_symlink() or set(p.name for p in OLD_RUN.iterdir()) != {'S024','S025','S026'}:
            raise ValueError('Historical run layout changed')
        partial = partial_identity(OLD_RUN/'S026')
        if {key: value['bytes'] for key, value in partial.items()} != plan['partial_s026_bytes']:
            raise ValueError('Historical partial lengths changed')
        result.update(original_pending_aggregate_sha256=plan['original_results_sha256']['public-replay.json'],
                      original_failure_sha256=plan['original_results_sha256']['execution-replay.json'],
                      source_freeze_sha256=plan['source_freeze_sha256'],
                      partial_s026_opaque_bytes_before=partial,
                      duplicate_interrupted_subjects=['S026'], reused_prediction_subjects=list(COMPLETE),
                      new_prediction_subjects=['S027'], original_cost_s=238.5195671239926)
        for subject, (size, digest) in original.FILES.items():
            path = CACHE/(subject+'.csv')
            if path.stat().st_size != size:
                raise ValueError('Public input length changed')
            require_pin(path, digest)
        active_bytes = 0
        for subject in COMPLETE:
            active_bytes += completed_files(OLD_RUN/subject, prior['subjects'][subject])
            result['subjects'][subject] = copy.deepcopy(prior['subjects'][subject])
        result['reused_active_output_bytes'] = active_bytes
        result['capacity_before'] = all_capacity(); save()
        run = NEW_ROOT/('run-'+str(time.time_ns())); run.mkdir()
        result['run_directory'] = str(run); save()
        reference = HERE.parent/'activity-eligibility/activity.py'
        spec = importlib.util.spec_from_file_location('unchanged_fifty_hz_completion_reference', reference)
        module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
        artifact_budget = {'bytes': active_bytes}
        locations = {subject: OLD_RUN/subject for subject in COMPLETE}
        for subject in MISSING:
            folder = run/subject; folder.mkdir(); locations[subject] = folder
            result['subjects'][subject] = original.predict(CACHE/(subject+'.csv'), folder,
                                                          module.ActivityEligibility, artifact_budget)
            result['subjects'][subject]['prediction_execution'] = ('duplicate-after-interruption' if subject=='S026' else 'first-execution')
            result['capacity_during'] = all_capacity(); save()
        for subject in COMPLETE:
            completed_files(locations[subject], prior['subjects'][subject])
        result['predictions_complete_before_label_access'] = True; save()
        for subject in original.FILES:
            segments = original.label_segments(CACHE/(subject+'.csv'))
            scores, targets = {}, {}
            for method in original.METHODS:
                scores[method], targets[method] = original.score(locations[subject]/(method+'.jsonl'), segments,
                    None if method=='original50' else locations[subject]/'evaluation-slots.jsonl')
            result['subjects'][subject].update(split='diagnostic' if subject in COMPLETE else 'original-heldout-regression',
                scores=scores, paired_timebin50_retained20=original.paired_summary(targets['timebin50'], targets['retained20']))
            save()
        pooled = {split: {method: defaultdict(Counter) for method in original.METHODS}
                  for split in ['diagnostic', 'original-heldout-regression']}
        for value in result['subjects'].values():
            for method, entry in value['scores'].items():
                for label, counts in entry['by_class'].items():
                    pooled[value['split']][method][label].update({state: counts[state] for state in original.STATES})
        result['pooled_by_class'] = {split: {method: {label: {'support': sum(counts.values()),
            **{state: counts[state] for state in original.STATES}} for label, counts in classes.items()}
            for method, classes in methods.items()} for split, methods in pooled.items()}
        verify_original_inputs()
        for subject, (size, digest) in original.FILES.items():
            path = CACHE/(subject+'.csv')
            if path.stat().st_size != size:
                raise ValueError('Public input length changed during completion')
            require_pin(path, digest)
            completed_files(locations[subject], result['subjects'][subject])
        partial_after = partial_identity(OLD_RUN/'S026')
        if partial_after != partial:
            raise ValueError('Historical partial bytes changed')
        result.update(partial_s026_opaque_bytes_after=partial_after,
                      capacity_after=all_capacity(), source_unchanged=True,
                      evidence_limits=['Known body-mounted regression, not fresh independent validation',
                                       'Derived20Hz from distributed50Hz, not measured phone20Hz',
                                       'Activity is not walking/carry/heading/metric-position/floor proof'],
                      status='complete', passed=True)
    except Exception as error:
        result.update(status='failed', passed=False, failure_type=type(error).__name__, failure=str(error))
    finally:
        result['wall_s'] = time.monotonic()-started; save()
    print(json.dumps({key:result.get(key) for key in ['status','passed','wall_s','predictions_complete_before_label_access']}))
    return 0 if result['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
