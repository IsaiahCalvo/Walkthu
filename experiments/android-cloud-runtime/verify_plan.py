"""One-shot source/tool/image admission, then exec the owned runtime (no guest here)."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import stat
import sys
import time

HERE = Path(__file__).resolve().parent
EXTERNAL = Path('/tmp/walkthu-android-cloud-runtime')


def parent_minimum(plan):
    minimum = plan.get('parent_free_minimum_bytes', 1536 * 1024 ** 2)
    if type(minimum) is not int or not 576 * 1024 ** 2 <= minimum <= 16 * 1024 ** 3:
        raise ValueError('Explicit bounded parent storage reserve required')
    if minimum < 1536 * 1024 ** 2 and not plan.get('reuse_checkpoint'):
        raise ValueError('Reduced parent reserve requires reviewed private-volume reuse')
    return minimum


def projected_reuse_memory(plan, measured_baseline):
    if not plan.get('reuse_checkpoint'):
        return measured_baseline
    forecast = plan.get('resource_forecast', {})
    limit = 15 * 1024 ** 3
    if forecast.get('sampled_shared_stop_bytes') != limit:
        raise ValueError('Warm reuse must retain the15GiB shared stop threshold')
    components = [forecast.get(k) for k in ('private_copy_bytes', 'new_guest_writes_bytes',
                                          'qemu_estimate_bytes', 'other_work_estimate_bytes')]
    if any(type(x) is not int or not 0 <= x < limit for x in components):
        raise ValueError('Warm reuse requires finite nonnegative integral resource forecasts')
    projected = measured_baseline + sum(components)
    if projected >= limit:
        raise RuntimeError('Measured baseline plus declared warm guest forecast does not fit')
    return projected


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--plan', type=Path, required=True)
    parser.add_argument('--expected-sha256', required=True)
    args = parser.parse_args()
    with args.plan.open('rb') as source:
        raw = source.read(1024 * 1024 + 1)
    if len(raw) > 1024 * 1024 or hashlib.sha256(raw).hexdigest() != args.expected_sha256:
        raise ValueError('Exact reviewed plan bytes required')
    plan = json.loads(raw)
    run_id = plan['run_id']
    if not isinstance(run_id, str) or not run_id or any(c not in 'abcdefghijklmnopqrstuvwxyz0123456789-' for c in run_id):
        raise ValueError('Invalid owned run identifier')
    if Path(plan['source_directory']) != HERE or Path(plan['interpreter']) != Path(sys.executable).resolve():
        raise ValueError('Current source/interpreter binding mismatch')
    started = time.monotonic()
    deadline = started + 120
    external_receipt = EXTERNAL / 'boot-runs' / (run_id + '-admission.json')
    if external_receipt.exists() or (EXTERNAL / 'boot-runs' / run_id).exists():
        raise ValueError('One-shot fresh admission/run required')
    receipt = {'status': 'pending', 'plan_sha256': args.expected_sha256,
               'no_child_launched': True, 'verified_files': 0}
    baseline = dict(x.split() for x in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())

    def save():
        receipt['elapsed_seconds_lower_bound'] = time.monotonic() - started
        external_receipt.write_text(json.dumps(receipt, indent=2) + '\n')

    def guard():
        if time.monotonic() >= deadline:
            raise TimeoutError('Admission120s deadline')
        memory = dict((k, int(v)) for k, v in (x.split() for x in
            Path('/sys/fs/cgroup/memory.stat').read_text().splitlines()))
        events = dict(x.split() for x in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
        measured = sum(memory[k] for k in ('anon', 'shmem', 'kernel'))
        if measured > 15 * 1024 ** 3 or any(
                int(events[k]) > int(baseline[k]) for k in ('oom', 'oom_kill', 'oom_group_kill')):
            raise RuntimeError('Admission shared-memory/OOM guard')
        receipt['latest_projected_reuse_bytes'] = projected_reuse_memory(plan, measured)

    def verify(path, expected, expected_bytes=None):
        guard()
        h = hashlib.sha256()
        with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW), 'rb') as source:
            before = os.fstat(source.fileno())
            if not stat.S_ISREG(before.st_mode) or (expected_bytes is not None and before.st_size != expected_bytes):
                raise ValueError('Registered regular-file/size mismatch')
            for block in iter(lambda: source.read(1024 ** 2), b''):
                guard()
                h.update(block)
            after = os.fstat(source.fileno())
            if (before.st_size, before.st_mtime_ns) != (after.st_size, after.st_mtime_ns):
                raise ValueError('Input changed while verifying')
        if h.hexdigest() != expected:
            raise ValueError('Pinned input hash mismatch: ' + str(path))
        receipt['verified_files'] += 1

    save()
    try:
        for name, expected in plan['source_files_sha256'].items():
            if Path(name).name != name:
                raise ValueError('Source input must be a current sibling')
            verify(HERE / name, expected)
        for name, expected in plan['tools_sha256'].items():
            verify(Path(name), expected)
        sdk = EXTERNAL / 'sdk'
        registered = {x['path']: x for x in plan['sdk_files']}
        actual = set()
        for member in sdk.rglob('*'):
            if member.is_symlink() or not (member.is_file() or member.is_dir()):
                raise ValueError('SDK link/special member not admitted')
            if member.is_file():
                actual.add(member.relative_to(EXTERNAL).as_posix())
        if actual != set(registered):
            raise ValueError('SDK file closure differs from verified extraction')
        for name, entry in registered.items():
            if not name.startswith('sdk/') or '..' in Path(name).parts:
                raise ValueError('Unsafe SDK member')
            verify(EXTERNAL / name, entry['sha256'], entry['bytes'])
        verify(Path(plan['apk']['path']), plan['apk']['sha256'], plan['apk']['bytes'])
        reuse = plan.get('reuse_checkpoint')
        if reuse:
            manifest = Path(reuse['manifest_path'])
            arguments = plan['run_arguments']
            for option, value in [('--reuse-quarantine', str(manifest.parent)),
                                  ('--reuse-manifest-sha256', reuse['manifest_sha256'])]:
                if arguments.count(option) != 1 or arguments[arguments.index(option) + 1] != value:
                    raise ValueError('Reuse command does not bind the reviewed stopped source')
            verify(manifest, reuse['manifest_sha256'], reuse['manifest_bytes'])
        minimum = parent_minimum(plan)
        if os.statvfs(EXTERNAL).f_bavail * os.statvfs(EXTERNAL).f_frsize < minimum:
            raise RuntimeError('Admission parent reserve/log storage requirement failed')
        receipt['parent_free_minimum_bytes'] = minimum
        if hashlib.sha256(args.plan.read_bytes()).hexdigest() != args.expected_sha256:
            raise ValueError('Plan changed during admission')
        for name, expected in plan['source_files_sha256'].items():
            verify(HERE / name, expected)
        receipt['status'] = 'passed-before-exec'
        save()
        guard()
    except BaseException as failure:
        receipt.update(status='failed', error_type=type(failure).__name__, error=str(failure))
        save()
        raise
    # No child or detached process exists to leak if admission fails. The runtime
    # replaces this process and owns its ordinary subreaper/phase cleanup.
    os.execv(plan['interpreter'], [plan['interpreter'], str(HERE / 'run.py'), *plan['run_arguments']])


if __name__ == '__main__':
    main()
