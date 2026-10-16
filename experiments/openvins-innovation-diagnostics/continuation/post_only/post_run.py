"""One post-only continuation: no compiler/Ninja/CMake/public-input entry."""
if __name__ == '__main__' and '_VERIFIED_BOOTSTRAP' not in globals():
    raise SystemExit('Use the pinned post-only bootstrap')
import json
import os
from pathlib import Path
import time
import unittest

from common import (read_json, pinned, digest, identity, check_deadline, durable_json,
                    fresh_attempt, terminal, source_guard, environment)
from native_build import admitted_inputs, snapshot, native_postchecks
from build_plan import CACHE, five_actions
from posthoc_runtime_contract import runtime_pins
from post_contract import audit_dependencies
import test_post_dependencies

HERE = Path(__file__).resolve().parent
CAP = 150
PREVIOUS_WALL = 144.30742973499582


def artifacts(profile, deadline):
    for row in profile['compiled_outputs']:
        if digest(row['path'], deadline) != row['sha256']:
            raise ValueError('One of the exact five compiled artifacts changed')
        if digest(row['dependency_file'], deadline) != row['dependency_sha256']:
            raise ValueError('Actual emitted dependency record changed')
    for name, expected in profile['overlay_pins'].items():
        if digest(name, deadline) != expected: raise ValueError('Compiled source overlay changed')


def main():
    context = _VERIFIED_BOOTSTRAP
    started = context['started']; deadline = started + CAP
    root, result = fresh_attempt('hook-post-only', started, context['attempt_root'])
    result.update(status='pending', original_hook_build_status='failed', prior_hook_build_whole_wall_s=PREVIOUS_WALL,
                  original_hook_method_cap_s=300, new_compiler_actions=0, public_data_opened=False,
                  original_failed_method_source_freeze_sha256='47d5a1a4b69b71548a482568e9cf00a96cd76558d1b08993cdde7ccabd7e88ab',
                  post_method_freeze_sha256=context['freeze_sha256'], processes=[])
    try:
        pre = started + 60
        post_freeze = read_json(HERE/'freeze.json', pre, context['freeze_sha256'])
        profile = read_json(HERE / 'inputs.json', pre, post_freeze['source_files']['inputs.json'])
        binding = read_json(context['binding_path'], pre, context['binding_sha256'])
        accepted_controls = pinned(binding['controls_review'], pre)
        if (accepted_controls.get('passed') is not True or accepted_controls.get('freeze_sha256') != profile['parent_freeze_sha256'] or
                accepted_controls.get('python21_passed') is not True or accepted_controls.get('cpp_ownership_passed') is not True or
                accepted_controls.get('continuation_controls_passed') is not True):
            raise ValueError('Accepted original authored control proof absent')
        source_guard(pre)  # Original47 source/14 observer/35 helpers stay unchanged.
        original = pinned(profile['failed_build_receipt'], pre)
        outer = pinned(profile['failed_outer_final'], pre)
        if (original['status'] != 'failed' or original['failure'] != 'Missing/duplicate emitted dependencies' or
                len(original['processes']) != 5 or any(row['exit_code'] != 0 for row in original['processes']) or
                original['no_children_remaining'] is not True or outer['status'] != 'failed' or
                outer['actual_final_postwrite_wall_s'] != PREVIOUS_WALL or outer['no_children_remaining'] is not True):
            raise ValueError('Exact immutable five-action failure basis differs')
        fixture_started=time.monotonic()
        with (root / 'fixture-controls.log').open('x') as stream:
            controls = unittest.TextTestRunner(stream=stream, verbosity=2).run(
                unittest.defaultTestLoader.loadTestsFromModule(test_post_dependencies))
        result['fixture_controls'] = {'ran': controls.testsRun, 'passed': controls.wasSuccessful(),
                                      'skipped': len(controls.skipped), 'wall_s': time.monotonic() - fixture_started,
                                      'stage_elapsed_s':time.monotonic()-started}
        if controls.testsRun != 4 or not controls.wasSuccessful() or controls.skipped:
            raise ValueError('Meaningful saved-record parser fixtures failed')
        plan = five_actions(CACHE, Path(original['overlay']), Path(original['binary']).parent)
        if plan['actions'] != original['actions'] or any(row['command'] != action['argv'] for row, action in zip(original['processes'], plan['actions'])):
            raise ValueError('Actual five commands differ from the frozen original plan')
        original_before = pinned(profile['original_before_ledger'], pre)
        _, compile_pins, link_pins, pins = admitted_inputs(pre)
        current_before = snapshot(pins, pre)
        if current_before != original_before: raise ValueError('Original dedicated3999-input bookend differs now')
        artifacts(profile, pre)
        runtime = runtime_pins(read_json(profile['runtime_manifest']['path'], pre, profile['runtime_manifest']['sha256']))
        audit = audit_dependencies(original['actions'], compile_pins, runtime, original_before,
                                   original['overlay_pins'], pre)
        durable_json(root / 'actual-dependencies.json', audit)
        durable_json(root / 'inputs-before.json', current_before)
        result.update(binary=original['binary'], library=original['library'], overlay_pins=original['overlay_pins'],
                      binary_sha256=next(row['sha256'] for row in profile['compiled_outputs'] if row['action']=='link-driver'),
                      library_sha256=next(row['sha256'] for row in profile['compiled_outputs'] if row['action']=='link-library'),
                      prerequisite_occurrences=len(audit['occurrences']), unique_raw_prerequisites=len(audit['current_raw_observations']),
                      historical_extra_raw_alias_chains_attested=False, preflight_wall_s=time.monotonic()-started)
        durable_json(root / 'receipt.json', result)
        check_deadline(pre)
        approved = {str(Path(name).resolve()): expected for name, expected in {**compile_pins, **link_pins}.items()}
        approved[original['library']] = result['library_sha256']
        result['no_children_remaining'] = None
        result['actual_loaded_runtime'] = native_postchecks(plan, root, read_json(profile['preparation']['path'], deadline,
            profile['preparation']['sha256'])['seed_configs'], approved, min(time.monotonic()+30, deadline-60),
            environment(Path(original['library']).parent), result['processes'])
        final = min(time.monotonic()+60, deadline)
        after = snapshot(pins, final)
        if after != current_before: raise ValueError('Post-only input bookends differ')
        for raw, observed in audit['current_raw_observations'].items():
            if Path(raw).resolve(strict=True) != Path(os.path.abspath(raw)).resolve(strict=True):
                raise ValueError('Current raw lexical resolution changed after loader')
            if identity(raw, final) != observed: raise ValueError('Current post-only raw prerequisite changed')
        artifacts(profile, final); source_guard(final)
        final_freeze=read_json(HERE/'freeze.json',final,context['freeze_sha256'])
        for name, expected in final_freeze['source_files'].items():
            if digest(HERE/name, final) != expected: raise ValueError('Post-only source changed')
        if digest(final_freeze['report']['path'],final) != final_freeze['report']['sha256']:
            raise ValueError('Post-only report changed')
        if digest(HERE/'freeze.json', final) != context['freeze_sha256']: raise ValueError('Post-only freeze changed')
        if digest(context['binding_path'], final) != context['binding_sha256']: raise ValueError('Released binding changed')
        pinned(binding['source_review'],final);pinned(binding['controls_review'],final)
        durable_json(root/'inputs-after.json', after)
        result.update(status='accepted-current-hook-artifact-postchecks', no_children_remaining=True,
                      input_ledger_after={'path':str(root/'inputs-after.json'),'sha256':digest(root/'inputs-after.json',final)},
                      original_failure_rewritten=False, runtime_capture_admitted=False)
    except Exception as error:
        result.update(status='failed', failure_type=type(error).__name__, failure=str(error))
        known=[row for row in result['processes'] if row.get('started')]
        if known: result['no_children_remaining']=all(row.get('termination',{}).get('original_process_group_still_present') is False for row in known)
    observed = terminal(root,result,started,CAP)
    return 0 if observed['status']=='accepted-current-hook-artifact-postchecks' and observed['within_budget'] else 1


if __name__=='__main__': raise SystemExit(main())
