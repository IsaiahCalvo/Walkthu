"""MIT. Saved readable single-attempt external caller, never a pose/runtime authority.
The root caller must AST-parse these complete saved bytes before executing them.
Actual tool status remains an external observation, not a claim made by this program.
"""
import argparse
import json
import pathlib
import subprocess
import time
import uuid

H = pathlib.Path(__file__).resolve().parent
PYTHON = '/workspace/scratch/rgbd-odometry-venv/bin/python'

def identity(pid):
    try:
        text = pathlib.Path(f'/proc/{pid}/stat').read_text()
    except FileNotFoundError:
        return None
    values = text[text.rfind(')') + 2:].split()
    return {'pid': pid, 'start_ticks': values[19], 'group': int(values[2]), 'state': values[0]}

def group_members(group):
    members = []
    for path in pathlib.Path('/proc').glob('[0-9]*/stat'):
        try:
            current = identity(int(path.parent.name))
        except (ProcessLookupError, PermissionError):
            continue
        if current is not None and current['group'] == group:
            members.append(current)
    return members

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--expected-plan-sha256', required=True)
    parser.add_argument('--minor-reserve-bytes', type=int, required=True)
    args = parser.parse_args()
    assert len(args.expected_plan_sha256) == 64 and all(c in '0123456789abcdef' for c in args.expected_plan_sha256)
    assert args.minor_reserve_bytes >= 0
    caller = pathlib.Path('/workspace/scratch/ordinal-monocular-public320-external/streaming-long601-research64-runtime-callers') / str(uuid.uuid4())
    caller.mkdir(parents=True)
    command = ('time -p timeout --signal=TERM --kill-after=5s 355s ' + PYTHON +
               ' -B ' + str(H / 'research-owner.py') + ' --plan ' + str(H / 'research64-plan.json') +
               ' --expected-plan-sha256 ' + args.expected_plan_sha256 +
               ' --minor-reserve-bytes ' + str(args.minor_reserve_bytes))
    started = time.monotonic()
    with (caller / 'stdout').open('xb') as stdout, (caller / 'stderr').open('xb') as stderr:
        child = subprocess.Popen(['bash', '-c', command], stdout=stdout, stderr=stderr,
                                 cwd=str(H.parents[4]), start_new_session=True)
        original = identity(child.pid)
        assert original is not None
        launch = {'caller': str(caller), 'identity': original,
                  'plan_sha256': args.expected_plan_sha256, 'command': command,
                  'clock_scope': 'host monotonic immediately before Popen through caller final observation; not acquisition time'}
        (caller / 'launch.json').write_text(json.dumps(launch, indent=2, sort_keys=True) + '\n')
        print(json.dumps({'launched': launch}), flush=True)
        code = child.wait(timeout=365)
    after = identity(child.pid)
    members = group_members(original['group'])
    result = {'caller': str(caller), 'command': command, 'actual_inner_command_exit': code,
              'outer_identity': original, 'outer_group_members_after_wait': members,
              'outer_group_absent': not members,
              'original_outer_identity_absent': after is None or after['start_ticks'] != original['start_ticks'],
              'pid_reused': after is not None and after['start_ticks'] != original['start_ticks'],
              'actual_tool_exit_required_externally': True, 'whole_limit_s': 360}
    (caller / 'caller-result.json').write_text(json.dumps(result, indent=2, sort_keys=True) + '\n')
    print((caller / 'stdout').read_text(), end='', flush=True)
    print((caller / 'stderr').read_text(), end='', flush=True)
    result['actual_outer_monotonic_s'] = time.monotonic() - started
    result['final_observation_includes_first_result_write_and_stdout'] = True
    (caller / 'caller-result.json').write_text(json.dumps(result, indent=2, sort_keys=True) + '\n')
    print(json.dumps(result), flush=True)
    elapsed = time.monotonic() - started
    return 0 if (code == 0 and elapsed < 360 and not members and result['original_outer_identity_absent']) else 1

if __name__ == '__main__':
    raise SystemExit(main())
