"""Admission of separate current postchecks without rewriting the build failure."""
import math

PREVIOUS = 144.30742973499582
REMAINING = 300 - PREVIOUS
POST_FREEZE = '6111ad4504af3dc921afca43f8b725e174027e2c19cf7627eed69e5b7ba2b5a2'


def number(value):
    return type(value) in (int, float) and math.isfinite(value)


def validate(post, inner, outer, durable, final, original, original_final):
    if (original.get('status') != 'failed' or original.get('failure') != 'Missing/duplicate emitted dependencies' or
            len(original.get('processes', [])) != 5 or any(row.get('exit_code') != 0 for row in original['processes']) or
            original.get('no_children_remaining') is not True or original_final.get('status') != 'failed' or
            original_final.get('actual_final_postwrite_wall_s') != PREVIOUS or original_final.get('no_children_remaining') is not True):
        raise ValueError('Immutable original five-action failure differs')
    if (post.get('status') != 'accepted-current-hook-artifact-postchecks' or inner.get('status') != post['status'] or
            post.get('post_method_freeze_sha256') != POST_FREEZE or post.get('original_hook_build_status') != 'failed' or
            post.get('prior_hook_build_whole_wall_s') != PREVIOUS or post.get('original_failure_rewritten') is not False or
            post.get('new_compiler_actions') != 0 or post.get('runtime_capture_admitted') is not False or
            post.get('historical_extra_raw_alias_chains_attested') is not False):
        raise ValueError('Separate current-artifact certificate differs')
    walls = (post.get('wall_s'), inner.get('whole_stage_wall_s'), outer.get('wall_s'),
             durable.get('actual_after_receipt_write_wall_s'), final.get('actual_final_postwrite_wall_s'))
    if (not all(number(value) for value in walls) or not 0 <= walls[0] <= walls[1] <= 150 or
            not 0 <= walls[2] <= walls[3] <= walls[4] <= REMAINING or PREVIOUS + walls[4] > 300 or
            post.get('cap_s') != 150 or inner.get('cap_s') != 150 or outer.get('cap_s') != REMAINING or
            post.get('within_budget') is not True or inner.get('within_budget') is not True or
            inner.get('after_all_terminal_durable_writes') is not True):
        raise ValueError('Original cumulative inclusive cap is not established')
    for row in (outer, durable, final):
        if row.get('status') != 'passed' or row.get('exit_code') != 0 or row.get('no_children_remaining') is not True:
            raise ValueError('Actual postchecks outer completion/cleanup absent')
    if (post.get('no_children_remaining') is not True or inner.get('no_children_remaining') is not True or
            outer.get('timed_out') is not False or outer.get('remaining_members') != [] or
            durable.get('within_remaining_original300s') is not True or final.get('within_remaining_original300s') is not True):
        raise ValueError('Actual postchecks terminal/cleanup absent')
    if (post.get('fixture_controls', {}).get('ran') != 4 or post['fixture_controls'].get('passed') is not True or
            post['fixture_controls'].get('skipped') != 0 or post.get('prerequisite_occurrences') != 4219 or
            post.get('unique_raw_prerequisites') != 1699):
        raise ValueError('Actual fixture/closure basis differs')
    commands = post.get('processes', [])
    if len(commands) != 15 or any(row.get('started') is not True or row.get('timed_out') is not False for row in commands):
        raise ValueError('Loader/six smokes/eight rejects were not all executed')
    if ([row.get('exit_code') for row in commands] != [0] * 7 + [2] * 8 or
            any(row.get('expected_rejection') is not True for row in commands[7:])):
        raise ValueError('Actual loader/smoke/parser outcomes differ')
