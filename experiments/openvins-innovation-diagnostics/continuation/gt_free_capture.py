"""Exactly six unchanged priors; real native capture and GT-free diagnostics."""
if __name__ == '__main__' and '_VERIFIED_BOOTSTRAP' not in globals():
    raise SystemExit('Use the externally pinned stdlib bootstrap before project imports')
import argparse
import bisect
import json
from pathlib import Path
import shutil
import time

from common import (HERE, DIAGNOSTIC, LEGACY, CASES, pinned, read_json, release,
                    fresh_attempt, terminal, terminal_admission, environment,
                    digest, identity, check_deadline, durable_json)
from public_archive import archive_identity, reconcile_members
from replay import ARCHIVE, ARCHIVE_SHA256, DATASET, run_candidate, case_manifest, tree_bytes, FILE_LIMIT

CAP = 1080
STAGING = 180
NATIVE = 600
PROCESSING = 120
FINAL = 90
MAX_DERIVATIVE = 1024**3
MAX_DIAGNOSTIC = 64 * 1024**2
MAX_SUMMARY = 16 * 1024**2


def build_admission(binding, deadline):
    record = binding['build_receipt']
    built = pinned(record, deadline)
    observed = pinned(binding['build_terminal'], deadline)
    terminal_admission(built, observed, 'built-hook-variant-awaiting-independent-audit', 300)
    if observed['receipt_sha256'] != record['sha256'] or observed['receipt'] != record['path']:
        raise ValueError('Actual build terminal does not bind the exact receipt')
    audit = pinned(binding['build_review'], deadline)
    if (audit.get('schema') != 'walkthu-openvins-innovation-actual-build-review-v1' or
            audit.get('passed') is not True or audit.get('build_receipt_sha256') != record['sha256'] or
            audit.get('build_terminal_sha256') != binding['build_terminal']['sha256'] or
            audit.get('actual_consumed_closure_passed') is not True or
            audit.get('actual_loaded_hook_library_passed') is not True or
            audit.get('actual_six_smokes_eight_rejects_passed') is not True or
            audit.get('actual_whole_inclusive_cap_passed') is not True or
            audit.get('no_children_remaining') is not True or built.get('actions_executed') != 5 or
            built.get('original_cache_targets_written') != 0 or built.get('freeze_sha256') != binding['freeze_sha256']):
        raise ValueError('Independent actual hook build/closure/parser audit absent')
    verify_build(built, deadline)
    return built


def verify_build(built, deadline):
    for field in ('binary', 'library'):
        if digest(built[field], deadline) != built[field + '_sha256']:
            raise ValueError('Actual hooked artifact identity changed')
    ledger = pinned(built['input_ledger_after'], deadline)
    for name, expected in ledger.items():
        if identity(name, deadline) != expected:
            raise ValueError('Actual build input identity changed before/after capture')
    for name, expected in built['overlay_pins'].items():
        if digest(name, deadline) != expected: raise ValueError('Compiled overlay changed')


def stage_inputs(profile, root, deadline):
    source = Path(profile['staged_input']['directory'])
    staged = read_json(source / 'stage.json', deadline, profile['staged_input']['stage_sha256'])
    if (staged.get('queries') != 601 or staged.get('no_reference_or_calibration_opened') is not True or
            staged.get('no_resampling_or_imu_correction') is not True or len(staged['camera_source_targets_ns']) != 601):
        raise ValueError('Original first601 source stage differs')
    for name, expected in (
            ('camera.tsv', staged['camera_tsv_sha256']),
            ('source-images.json', staged['source_images_manifest_sha256']),
            ('imu.tsv', staged['inertial']['input_tsv_sha256']),
            ('imu-source-identities.jsonl', staged['inertial']['source_identity_sidecar_sha256'])):
        if digest(source / name, deadline) != expected: raise ValueError('Original staged input changed')
    # Reconcile the actual consumed current bytes with exactly603 TAR bodies;
    # the pinned old helper skips every unselected body, including GT/trueK.
    observed = archive_identity(ARCHIVE)
    if digest(ARCHIVE, deadline) != ARCHIVE_SHA256 or archive_identity(ARCHIVE) != observed:
        raise ValueError('Original checksummed archive differs')
    reconciled = reconcile_members(ARCHIVE, DATASET, source, staged, deadline, observed)
    durable_json(root / 'member-reconciliation.json', reconciled)
    # camera.tsv must point to these exact reconciled images in exact query order.
    images = read_json(source / 'source-images.json', deadline)
    rows = (source / 'camera.tsv').read_text().splitlines()
    if len(rows) != 601: raise ValueError('Camera TSV denominator differs')
    for line, target, image in zip(rows, staged['camera_source_targets_ns'], images):
        check_deadline(deadline)
        fields = line.split('\t')
        if fields != [target, str(source / 'images' / image['filename'])]:
            raise ValueError('Consumed camera path/clock differs from reconciled stage')
    # Only staged causal IMU prefix clocks, never the remaining raw rows or truth.
    clocks = []
    with (source / 'imu.tsv').open() as stream:
        for line in stream:
            check_deadline(deadline)
            fields = line.rstrip('\n').split('\t')
            if len(fields) != 7 or not fields[0].isascii() or not fields[0].isdigit():
                raise ValueError('Staged IMU source clock malformed')
            clock = int(fields[0])
            if clocks and clock <= clocks[-1]: raise ValueError('Staged IMU clocks unordered')
            clocks.append(clock)
            if len(clocks) > 100000: raise ValueError('Staged prefix clock cap')
    if len(clocks) != staged['inertial']['samples']:
        raise ValueError('Staged IMU prefix denominator differs')
    brackets = []
    for target in map(int, staged['camera_source_targets_ns']):
        index = bisect.bisect_right(clocks, target)
        if not 0 < index < len(clocks): raise ValueError('First-later raw IMU bracket unavailable')
        brackets.append(clocks[index])
    check_deadline(deadline)
    return source, staged, brackets, observed


def contextual_packets(packets, targets, brackets):
    for packet in packets:
        if packet.get('type') in ('camera_begin', 'update', 'camera_end'):
            query = packet.get('query')
            if (type(query) is not int or not 0 <= query < 601 or
                    packet.get('camera_source_ns') != targets[query] or
                    packet.get('required_raw_bracket_ns') != str(brackets[query])):
                raise ValueError('Actual packet does not match its exact staged raw availability bracket')
        yield packet


def process_cases(result, root, targets, brackets, deadline):
    # Import the reviewed numerical body only in the declared processing phase.
    from process_stream import bounded_packets, process_packets
    for case in result['cases']:
        local = min(deadline, time.monotonic() + 18)
        name = 'case-' + str(case['index'])
        try:
            if tree_bytes(root) + MAX_SUMMARY + 1024**2 > MAX_DERIVATIVE or shutil.disk_usage(root).free < MAX_SUMMARY + 1024**2:
                raise ValueError('Bounded processor output reservation unavailable')
            stream = root / (name + '-innovations.jsonl')
            summary = process_packets(contextual_packets(bounded_packets(stream, local), targets, brackets), local)
            summary['candidate_completed_successfully'] = case['execution']['status'] == 'exited'
            # A complete packet stream cannot recover a failed native command.
            if not summary['candidate_completed_successfully']:
                summary['status'] = 'native-failed-diagnostics-only'
            if len(json.dumps(summary, indent=2, allow_nan=False).encode()) + 1 > MAX_SUMMARY:
                raise ValueError('Processor summary exceeds fixed16MiB cap')
            check_deadline(local)
            path = root / (name + '-summary.json')
            durable_json(path, summary)
            case['diagnostics'] = {'status': summary['status'], 'cameras': summary['cameras'],
                                   'updates': summary['updates'],
                                   'cameras_without_msckf_update': summary['cameras_without_msckf_update'],
                                   'summary_path': str(path), 'summary_sha256': digest(path, local),
                                   'seed_selected': None, 'metric_provider_qualified': False}
        except Exception as error:
            case['diagnostics'] = {'status': 'unavailable', 'failure_type': type(error).__name__,
                                   'failure': str(error), 'conditional_rank': None, 'seed_selected': None}
        durable_json(root / 'receipt.json', result)
        check_deadline(deadline)


def recorded_candidate(case, result, receipt_path, command, log, output, root, deadline, env):
    def launched(evidence):
        case.update(status='running', execution=dict(evidence))
        result['no_children_remaining'] = False
        durable_json(receipt_path, result)

    try:
        return run_candidate(command, log, output, root, deadline, env, on_start=launched)
    except Exception as error:
        # The known helper normally returns its failures. An exceptional final
        # cleanup/hash must not erase the durable launched PID or invent exit.
        evidence = dict(case.get('execution', {}))
        evidence.update(status='terminal-outcome-unknown', terminal_outcome_known=False,
                        no_children_remaining=None, failure_type=type(error).__name__, failure=str(error))
        case.update(status='terminal-outcome-unknown', execution=evidence)
        result['no_children_remaining'] = None
        durable_json(receipt_path, result)
        raise


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--binding', type=Path, required=True)
    parser.add_argument('--binding-sha256', required=True)
    parser.add_argument('--execute', action='store_true')
    args = parser.parse_args()
    started = _VERIFIED_BOOTSTRAP['started']; deadline = started + CAP
    root, result = fresh_attempt('hook-capture', started, _VERIFIED_BOOTSTRAP['attempt_root'])
    result.update(cases=case_manifest(), query_denominator=601, warmup_denominator=401, suffix_denominator=200,
                  source_to_session_clock_mapping=None, target_time_publication=False,
                  global_observability_certificate=False, sensor_access_started=False,
                  all_native_commands_succeeded=None,
                  completion_semantics='completed-diagnostics records the fixed experiment; individual native commands/diagnostics may have failed')
    for case in result['cases']: case['warmup_denominator'] = 401
    try:
        if not args.execute: raise ValueError('Separate capture CPU release absent')
        binding, frozen, freeze_hash = release(args.binding, args.binding_sha256, 'hook-capture', started + 90)
        built = build_admission(binding, started + 90)
        profile = read_json(HERE / 'input-pins.json', started + 90)
        preparation = read_json(LEGACY / 'results/native-preparation.json', started + 90, profile['native_preparation_sha256'])
        if tuple((row['focal_fraction'], row['refine']) for row in preparation['seed_configs']) != CASES:
            raise ValueError('Unchanged six-case policy differs')
        result.update(freeze_sha256=freeze_hash, binding_sha256=args.binding_sha256, sensor_access_started=True)
        durable_json(root / 'receipt.json', result)
        stage_started = time.monotonic()
        stage_deadline = min(stage_started + STAGING, deadline - NATIVE - PROCESSING - FINAL)
        result['input_phase'] = {'started_host_monotonic_s': stage_started, 'ended_host_monotonic_s': None, 'cap_s': STAGING}
        durable_json(root / 'receipt.json', result)
        source, staged, brackets, archive_stat = stage_inputs(profile, root, stage_deadline)
        result['input_phase'] = {'started_host_monotonic_s': stage_started, 'wall_s': time.monotonic() - stage_started,
                                 'ended_host_monotonic_s': time.monotonic(),
                                 'cap_s': STAGING, 'within_budget': time.monotonic() <= stage_deadline}
        check_deadline(stage_deadline)
        env = environment(Path(built['library']).parent)
        native_started = time.monotonic(); native_deadline = min(native_started + NATIVE, deadline - PROCESSING - FINAL)
        for index, prior in enumerate(preparation['seed_configs']):
            case = result['cases'][index]
            for name, expected in prior['files'].items():
                if digest(Path(prior['directory']) / name, native_deadline) != expected: raise ValueError('Guessed prior changed')
            # Reserve all3 potential output streams before any process starts.
            reserve = 2 * FILE_LIMIT + MAX_DIAGNOSTIC + 1024**2
            if tree_bytes(root) + reserve > MAX_DERIVATIVE or shutil.disk_usage(root).free < reserve:
                raise ValueError('Combined finite native/diagnostic reservation unavailable')
            name = 'case-' + str(index)
            output = root / (name + '-publications.jsonl')
            diagnostic = root / (name + '-innovations.jsonl')
            command = [built['binary'], str(Path(prior['directory']) / 'estimator_config.yaml'),
                       str(source / 'imu.tsv'), str(source / 'camera.tsv'), str(output), staged['source_epoch_ns'],
                       str(prior['focal_fraction']), 'refine' if prior['refine'] else 'frozen', 'source-clock-relative-seconds-only']
            case.update(status='pending', execution={'launch_intent': True, 'started': None})
            result['no_children_remaining'] = None
            durable_json(root / 'receipt.json', result)

            execution = recorded_candidate(case, result, root / 'receipt.json', command,
                                           root / (name + '-native.log'), output, root,
                                           min(native_deadline, time.monotonic() + 100),
                                           dict(env, WALKTHU_INNOVATION_DIAGNOSTIC_PATH=str(diagnostic)))
            case.update(status=execution['status'], execution=execution)
            result['no_children_remaining'] = execution['no_children_remaining']
            if diagnostic.is_file():
                case['diagnostic_stream'] = {'bytes': diagnostic.stat().st_size,
                                             'sha256': digest(diagnostic, native_deadline)}
                if diagnostic.stat().st_size > MAX_DIAGNOSTIC: raise ValueError('Diagnostic hard cap violated')
            durable_json(root / 'receipt.json', result)
            if not result['no_children_remaining']: raise ValueError('Native child remains; processor blocked')
        result.update(native_batch_wall_s=time.monotonic() - native_started,
                      all_native_commands_succeeded=all(row['execution']['status'] == 'exited' for row in result['cases']))
        if not all(row['execution'].get('started') is True and row['execution'].get('no_children_remaining') is True for row in result['cases']):
            raise ValueError('Not all six candidates reached actual terminal no-child state')
        check_deadline(native_deadline)
        process_cases(result, root, staged['camera_source_targets_ns'], brackets,
                      min(time.monotonic() + PROCESSING, deadline - FINAL))
        # Recheck actual consumed stage files/images without re-extracting or
        # opening GT/K; shared180 prephase is not granted a second allowance.
        final_deadline = min(deadline, time.monotonic() + FINAL)
        for name, expected in (('stage.json', profile['staged_input']['stage_sha256']),
                               ('camera.tsv', staged['camera_tsv_sha256']), ('imu.tsv', staged['inertial']['input_tsv_sha256']),
                               ('imu-source-identities.jsonl', staged['inertial']['source_identity_sidecar_sha256'])):
            if digest(source / name, final_deadline) != expected: raise ValueError('Consumed prefix changed')
        for image in read_json(source / 'source-images.json', final_deadline, staged['source_images_manifest_sha256']):
            if digest(source / 'images' / image['filename'], final_deadline) != image['sha256']:
                raise ValueError('Consumed image changed')
        if archive_identity(ARCHIVE) != archive_stat: raise ValueError('Archive identity changed')
        verify_build(built, final_deadline)
        release(args.binding, args.binding_sha256, 'hook-capture', final_deadline)
        if tree_bytes(root) > MAX_DERIVATIVE: raise ValueError('Combined derivative cap exceeded')
        result.update(status='completed-diagnostics', no_children_remaining=True,
                      derivative_bytes=tree_bytes(root), diagnostic_failures=sum(row['diagnostics']['status'] != 'completed-diagnostics' for row in result['cases']),
                      native_failures=sum(row['execution']['status'] != 'exited' for row in result['cases']))
    except Exception as error:
        result.update(status='failed', failure_type=type(error).__name__, failure=str(error))
        if 'input_phase' in result and result['input_phase']['ended_host_monotonic_s'] is None:
            result['input_phase'].update(ended_host_monotonic_s=time.monotonic(), wall_s=time.monotonic() - stage_started,
                                         within_budget=time.monotonic() <= stage_deadline, completed=False)
    observed = terminal(root, result, started, CAP)
    return 0 if observed['status'] == 'completed-diagnostics' and observed['within_budget'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
