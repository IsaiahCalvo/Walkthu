"""One separate five-action hooked variant; no public sensor input accepted."""
if __name__ == '__main__' and '_VERIFIED_BOOTSTRAP' not in globals():
    raise SystemExit('Use the externally pinned stdlib bootstrap before project imports')
import argparse
import json
from pathlib import Path
import time

from common import (HERE, DIAGNOSTIC, LEGACY, EXTERNAL, OLD_EXTERNAL, CASES, read_json, pinned,
                    release, fresh_attempt, terminal, environment, digest, identity,
                    check_deadline, durable_json)
from build_plan import CACHE, five_actions, make_dependencies
import build_native
from build_native import bounded_process, actual_loaded_libraries, ProcessFailure
from controls import negative_cases, hard_control_limits
from posthoc_runtime_contract import runtime_pins, elf_kind
from source_hooks import prepare_overlay

CAP = 300
PREFLIGHT = 60
ACTIONS = 180
POST = 60


def admitted_inputs(deadline):
    profile = read_json(HERE / 'input-pins.json', deadline)
    closure = pinned(profile['original_closure'], deadline)
    metadata = pinned(profile['current_metadata_receipt'], deadline)
    review = pinned(profile['current_metadata_review'], deadline)
    if (metadata['status'] != 'passed' or metadata['historical_raw_alias_chain_attested'] is not False or
            metadata['original_native_stage_status'] != 'failed' or metadata['native_qualified_positions'] != 0 or
            review['public_runtime_admission_basis']['status'] != 'accepted-current-metadata-only' or
            review['public_runtime_admission_basis']['metadata_receipt_sha256'] != profile['current_metadata_receipt']['sha256']):
        raise ValueError('Original current-metadata-only basis differs')
    compile_pins = {name: row['sha256'] for name, row in closure['files'].items()}
    runtime = runtime_pins(read_json(LEGACY / 'results/dependency-audit.json', deadline,
                                   profile['runtime_manifest_sha256']))
    link_pins = dict(runtime)
    for row in metadata['dependency_audit']['new_runtime_alias_observations']:
        name, observed = row['raw_path'], row['current_identity']
        if runtime.get(observed['resolved']) != observed['sha256']:
            raise ValueError('Runtime alias is outside already-frozen canonical namespace')
        link_pins[name] = observed['sha256']
    all_pins = dict(compile_pins)
    for group in (link_pins, profile['cache_files'], profile['tool_files']):
        for name, expected in group.items():
            if name in all_pins and all_pins[name] != expected:
                raise ValueError('Input namespace hash conflict')
            all_pins[name] = expected
    preparation = read_json(LEGACY / 'results/native-preparation.json', deadline,
                            profile['native_preparation_sha256'])
    if tuple((row['focal_fraction'], row['refine']) for row in preparation['seed_configs']) != CASES:
        raise ValueError('Original six seed priors changed')
    for row in preparation['seed_configs']:
        for name, expected in row['files'].items():
            all_pins[str(Path(row['directory']) / name)] = expected
    return profile, compile_pins, link_pins, all_pins


def snapshot(pins, deadline):
    result = {}
    for name, expected in sorted(pins.items()):
        row = identity(name, deadline)
        if row['sha256'] != expected: raise ValueError('Consumed-input baseline changed: ' + name)
        result[name] = row
    return result


def dependency_audit(plan, compile_pins, link_pins, overlay_pins, before, deadline):
    generated = {row['output'] for row in plan['actions']}
    occurrences = []
    for action in plan['actions']:
        path = Path(action['dependency_file'])
        if path.is_symlink() or not path.is_file() or path.stat().st_size > 8 * 1024**2:
            raise ValueError('Actual compiler/linker dependency record absent or oversized')
        names = make_dependencies(path.read_text(), action['output'])
        for raw in names:
            name = str(Path(raw) if Path(raw).is_absolute() else Path.cwd() / raw)
            # All commanded generated paths are absolute; relative consumed paths
            # are interpreted in the actual process working directory, never cache.
            if name in generated:
                if action['name'].startswith('compile-'):
                    raise ValueError('Compilation unexpectedly consumed a generated object')
                category = 'new-output'
            elif name in overlay_pins:
                category = 'reviewed-overlay'
            elif name in compile_pins or name in plan['reused_library_objects']:
                category = 'original-frozen-input'
            elif action['name'].startswith('link-') and name in link_pins:
                elf_kind(name, 3)
                category = 'separately-frozen-runtime-ELF'
            else:
                raise ValueError('Unadmitted actual consumed input: ' + name)
            observed = identity(name, deadline)
            if category == 'reviewed-overlay' and observed['sha256'] != overlay_pins[name]:
                raise ValueError('Reviewed overlay input changed')
            if name in before and before[name] != observed:
                raise ValueError('Consumed input changed during compilation/link')
            occurrences.append({'action': action['name'], 'path': name, 'category': category,
                                'identity': observed})
    return occurrences


def native_postchecks(plan, root, seeds, approved, deadline, env, records):
    def run(command, log):
        try:
            evidence = bounded_process(command, log, deadline - 4, root, env)
        except ProcessFailure as error:
            records.append(error.evidence)
            raise
        records.append(evidence)
        if evidence['termination']['original_process_group_still_present']:
            raise ValueError('Native postcheck group remains')
        return evidence
    loader_log = root / 'loader.log'
    run(['/usr/bin/ldd', plan['binary']], loader_log)
    loaded = actual_loaded_libraries(loader_log.read_text(), approved)
    if sum(row['path'] == plan['library'] for row in loaded) != 1:
        raise ValueError('Actual executable did not load the fresh hooked library exactly once')
    for index, case in enumerate(seeds):
        command = [plan['binary'], '--smoke', str(Path(case['directory']) / 'estimator_config.yaml'),
                   str(case['focal_fraction']), 'refine' if case['refine'] else 'frozen']
        run(command, root / ('smoke-' + str(index) + '.log'))
    rejects = root / 'parser-controls'; rejects.mkdir()
    cases = negative_cases(rejects, Path(seeds[0]['directory']) / 'estimator_config.yaml', Path(plan['binary']))
    batch = min(deadline - 4, time.monotonic() + 10)
    for index, (name, command) in enumerate(cases):
        diagnostic = rejects / ('diagnostic-' + str(index) + '.jsonl')
        local = dict(env, WALKTHU_INNOVATION_DIAGNOSTIC_PATH=str(diagnostic))
        inclusive = min(batch, time.monotonic() + 2)
        expected = False
        with hard_control_limits():
            try:
                evidence = bounded_process(command, rejects / (name + '.log'), inclusive - .5, root, local)
            except ProcessFailure as error:
                evidence = error.evidence
                expected = str(error) == 'Native process returned nonzero: 2'
        evidence.update(expected_rejection=expected, control=name, within_budget=time.monotonic() <= inclusive)
        records.append(evidence)
        if (not expected or evidence['exit_code'] != 2 or evidence['timed_out'] or
                not evidence['within_budget'] or evidence['termination']['original_process_group_still_present']):
            raise ValueError('Actual hooked native parser control failed: ' + name)
        if index < 6:
            # A fresh stream for every malformed sensor case prevents O_EXCL
            # failure from masquerading as a genuine native parser rejection.
            if not diagnostic.is_file() or diagnostic.stat().st_size > 4096:
                raise ValueError('Actual parser did not enter its fresh observer context')
            packets = [json.loads(line) for line in diagnostic.read_text().splitlines()]
            if len(packets) != 1 or packets[0].get('type') != 'start':
                raise ValueError('Malformed input unexpectedly reached camera/updater capture')
        elif diagnostic.exists():
            raise ValueError('Smoke rejection unexpectedly opened diagnostic output')
    if any(rejects.glob('*must-not-publish.jsonl')):
        raise ValueError('Malformed parser control published a pose')
    check_deadline(deadline)
    return loaded


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--binding', type=Path, required=True)
    parser.add_argument('--binding-sha256', required=True)
    parser.add_argument('--execute', action='store_true')
    args = parser.parse_args()
    started = _VERIFIED_BOOTSTRAP['started']; deadline = started + CAP
    root, result = fresh_attempt('hook-build', started, _VERIFIED_BOOTSTRAP['attempt_root'])
    result.update(actions=[], processes=[], public_sensor_access=False, capture_admitted=False)
    try:
        if not args.execute: raise ValueError('Separate build CPU release absent')
        binding, frozen, frozen_hash = release(args.binding, args.binding_sha256, 'hook-build', min(deadline, started + PREFLIGHT))
        result.update(freeze_sha256=frozen_hash, binding_sha256=args.binding_sha256)
        profile, compile_pins, link_pins, pins = admitted_inputs(started + PREFLIGHT)
        before = snapshot(pins, started + PREFLIGHT)
        durable_json(root / 'inputs-before.json', before)
        overlay = EXTERNAL / ('overlay-' + root.name)
        prepare_overlay(profile['source_root'], overlay)
        overlay_pins = {str(path): digest(path, started + PREFLIGHT) for path in overlay.rglob('*') if path.is_file()}
        output = root / 'build'; output.mkdir()
        plan = five_actions(CACHE, overlay, output)
        durable_json(root / 'plan.json', plan)
        result.update(overlay=str(overlay), overlay_pins=overlay_pins, binary=plan['binary'], library=plan['library'],
                      reused_library_objects=plan['reused_library_objects'], actions=plan['actions'])
        durable_json(root / 'receipt.json', result)
        check_deadline(started + PREFLIGHT)
        result['preflight_wall_s'] = time.monotonic() - started
        action_start = time.monotonic(); action_deadline = min(action_start + ACTIONS, deadline - POST)
        env = environment(output)
        for action in plan['actions']:
            result['no_children_remaining'] = None
            durable_json(root / 'receipt.json', result)
            try:
                evidence = bounded_process(action['argv'], root / (action['name'] + '.log'), action_deadline - 4, root, env)
            except ProcessFailure as error:
                result['processes'].append(error.evidence)
                raise
            result['processes'].append(evidence)
            result['no_children_remaining'] = not evidence['termination']['original_process_group_still_present']
            if not result['no_children_remaining']: raise ValueError('Build group remains')
            check_deadline(action_deadline)
            durable_json(root / 'receipt.json', result)
        result['action_wall_s'] = time.monotonic() - action_start
        post_deadline = min(time.monotonic() + POST, deadline)
        dependencies = dependency_audit(plan, compile_pins, link_pins, overlay_pins, before, post_deadline)
        durable_json(root / 'actual-dependencies.json', dependencies)
        approved = {str(Path(name).resolve()): expected for name, expected in {**compile_pins, **link_pins}.items()}
        result.update(binary_sha256=digest(plan['binary'], post_deadline), library_sha256=digest(plan['library'], post_deadline))
        approved[plan['library']] = result['library_sha256']
        result['no_children_remaining'] = None
        loaded = native_postchecks(plan, root, read_json(LEGACY / 'results/native-preparation.json', post_deadline)['seed_configs'], approved, post_deadline, env, result['processes'])
        result['actual_loaded_runtime'] = loaded
        after = snapshot(pins, post_deadline)
        if before != after: raise ValueError('Pre-existing consumed namespace changed')
        for name, expected in overlay_pins.items():
            if digest(name, post_deadline) != expected: raise ValueError('Overlay changed after build')
        durable_json(root / 'inputs-after.json', after)
        result['input_ledger_after'] = {'path': str(root / 'inputs-after.json'),
                                        'sha256': digest(root / 'inputs-after.json', post_deadline)}
        release(args.binding, args.binding_sha256, 'hook-build', post_deadline)
        check_deadline(post_deadline)
        result.update(status='built-hook-variant-awaiting-independent-audit', no_children_remaining=True,
                      consumed_dependency_occurrences=len(dependencies), unchanged_cached_inputs=True,
                      actions_executed=5, original_cache_targets_written=0, runtime_admitted=False)
    except Exception as error:
        result.update(status='failed', failure_type=type(error).__name__, failure=str(error))
        known = [row for row in result['processes'] if row.get('started')]
        if known:
            result['no_children_remaining'] = all(row.get('termination', {}).get('original_process_group_still_present') is False for row in known)
    observed = terminal(root, result, started, CAP)
    return 0 if observed['status'] == 'built-hook-variant-awaiting-independent-audit' and observed['within_budget'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
