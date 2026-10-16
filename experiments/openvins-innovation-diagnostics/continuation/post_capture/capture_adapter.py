"""Reuse the immutable six-case body; adapt only separate postcheck admission."""
if __name__ == '__main__' and '_VERIFIED_BOOTSTRAP' not in globals():
    raise SystemExit('Use the externally pinned capture bootstrap')
import json
import os
from pathlib import Path
import time
import unittest

import gt_free_capture as capture
from common import source_guard, pinned, read_json, digest, identity, terminal
from certificate import validate, POST_FREEZE
import test_capture_admission

HERE = Path(__file__).resolve().parent
CONTEXT = None
BASE_VERIFY = capture.verify_build
BASE_FRESH = capture.fresh_attempt


def profile_at(deadline):
    frozen = read_json(HERE / 'freeze.json', deadline, CONTEXT['freeze_sha256'])
    return read_json(HERE / 'proof-pins.json', deadline, frozen['source_files']['proof-pins.json'])


def method_release(path, expected, phase, deadline):
    source_guard(deadline)
    frozen = read_json(HERE / 'freeze.json', deadline, CONTEXT['freeze_sha256'])
    for name, wanted in frozen['source_files'].items():
        if digest(HERE / name, deadline) != wanted: raise ValueError('Capture adapter source changed')
    if digest(frozen['report']['path'], deadline) != frozen['report']['sha256']:
        raise ValueError('Capture adapter report changed')
    binding = read_json(path, deadline, expected)
    if (binding.get('schema') != 'walkthu-openvins-innovation-release-v1' or binding.get('execute') is not True or
            phase != 'hook-capture' or binding.get('released_phase') != phase or
            binding.get('freeze_sha256') != CONTEXT['freeze_sha256']):
        raise ValueError('Exact separate capture release absent')
    review = pinned(binding['source_review'], deadline)
    if (review.get('schema') != 'walkthu-openvins-innovation-continuation-source-review-v1' or
            review.get('status') != 'source-ack-only' or review.get('freeze_sha256') != CONTEXT['freeze_sha256'] or
            review.get('source_files') != frozen['source_files']):
        raise ValueError('Exact adapter source acceptance absent')
    controls = pinned(binding['controls_review'], deadline)
    if (controls.get('passed') is not True or controls.get('freeze_sha256') != frozen['immutable_parent_freeze_sha256'] or
            any(controls.get(key) is not True for key in ('python21_passed', 'cpp_ownership_passed', 'continuation_controls_passed'))):
        raise ValueError('Original actual authored controls absent')
    return binding, frozen, CONTEXT['freeze_sha256']


def verify_artifacts(built, deadline):
    BASE_VERIFY(built, deadline)
    profile = profile_at(deadline)
    closure = pinned(profile['actual_dependencies'], deadline)
    if len(closure['occurrences']) != 4219 or len(closure['current_raw_observations']) != 1699:
        raise ValueError('Current consumed dependency denominator differs')
    for raw, observed in closure['current_raw_observations'].items():
        if Path(raw).resolve(strict=True) != Path(os.path.abspath(raw)).resolve(strict=True) or identity(raw, deadline) != observed:
            raise ValueError('Current admitted raw prerequisite identity differs')
    for row in profile['compiled_outputs']:
        if digest(row['path'], deadline) != row['sha256'] or digest(row['dependency_file'], deadline) != row['dependency_sha256']:
            raise ValueError('Exact reused compiled artifact/dependency record changed')


def build_admission(binding, deadline):
    profile = profile_at(deadline)
    records = {name: pinned(profile[name], deadline) for name in
               ('post_receipt', 'post_terminal', 'post_outer', 'post_outer_terminal', 'post_outer_final',
                'original_failed_receipt', 'original_failed_outer_final')}
    post = records['post_receipt']; inner = records['post_terminal']
    validate(post, inner, records['post_outer'], records['post_outer_terminal'], records['post_outer_final'],
             records['original_failed_receipt'], records['original_failed_outer_final'])
    if (inner['receipt'] != profile['post_receipt']['path'] or inner['receipt_sha256'] != profile['post_receipt']['sha256'] or
            records['post_outer']['bootstrap_terminal_stdout_sha256'] != profile['post_terminal']['sha256'] or
            records['post_outer_terminal']['receipt'] != profile['post_outer']['path'] or
            records['post_outer_terminal']['receipt_sha256'] != profile['post_outer']['sha256'] or
            records['post_outer_final']['outer_receipt_sha256'] != profile['post_outer']['sha256'] or
            records['post_outer_final']['outer_terminal_sha256'] != profile['post_outer_terminal']['sha256']):
        raise ValueError('Exact separate durable receipt/terminal chain differs')
    acceptance = pinned(binding['postchecks_acceptance'], deadline)
    if (acceptance.get('schema') != 'walkthu-openvins-hook-postchecks-acceptance-v1' or acceptance.get('accepted') is not True or
            acceptance.get('post_receipt_sha256') != profile['post_receipt']['sha256'] or
            acceptance.get('outer_final_sha256') != profile['post_outer_final']['sha256'] or
            acceptance.get('post_source_freeze_sha256') != POST_FREEZE or acceptance.get('original_failure_preserved') is not True):
        raise ValueError('Root acceptance of actual compiled/closure/loader/parser evidence absent')
    verify_artifacts(post, deadline)
    return post  # Keep its real separate-certificate status and immutable failure lineage.


def admitted_attempt(phase, started, bootstrap_root):
    root, result = BASE_FRESH(phase, started, bootstrap_root)
    profile = profile_at(started + 90)
    result.update(adapter_controls=CONTEXT['adapter_controls'],
                  compiled_artifact_admission_status='accepted-current-hook-artifact-postchecks',
                  original_hook_build_status='failed', original_hook_method_charged_wall_s=187.853919813002,
                  postchecks_receipt=profile['post_receipt'], postchecks_outer_final=profile['post_outer_final'],
                  original_hook_failed_receipt=profile['original_failed_receipt'],
                  historical_extra_raw_alias_chains_attested=False)
    from common import durable_json
    durable_json(root / 'receipt.json', result)
    return root, result


def main():
    global CONTEXT
    CONTEXT = _VERIFIED_BOOTSTRAP
    # Controls are part of the same original90s preflight, before sensor access.
    checked_started = time.monotonic()
    suite = unittest.defaultTestLoader.loadTestsFromModule(test_capture_admission)
    with (Path(CONTEXT['attempt_root']) / 'adapter-controls.log').open('x') as stream:
        checked = unittest.TextTestRunner(stream=stream, verbosity=2).run(suite)
    if checked.testsRun != 4 or not checked.wasSuccessful() or checked.skipped:
        from common import fresh_attempt
        root, result = fresh_attempt('hook-capture', CONTEXT['started'], CONTEXT['attempt_root'])
        result.update(status='failed', failure='Capture admission controls failed before sensor access', sensor_access_started=False)
        terminal(root, result, CONTEXT['started'], capture.CAP)
        return 1
    CONTEXT['adapter_controls'] = {'ran': checked.testsRun, 'passed': checked.wasSuccessful(),
                                   'skipped': len(checked.skipped), 'wall_s': time.monotonic()-checked_started}
    capture._VERIFIED_BOOTSTRAP = CONTEXT
    capture.release = method_release
    capture.build_admission = build_admission
    capture.verify_build = verify_artifacts
    capture.fresh_attempt = admitted_attempt
    return capture.main()


if __name__ == '__main__': raise SystemExit(main())
