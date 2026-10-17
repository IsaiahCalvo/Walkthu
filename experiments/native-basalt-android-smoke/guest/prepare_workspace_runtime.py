#!/usr/bin/env python3
"""MIT. Generate a checked new-source overlay, never copy disks/start Android.

Only the original six-file sparse-copy method is enabled. This replaces its
namespace-private tmpfs output with a fresh persistent workspace directory;
SDK/original forensic paths remain unchanged and readonly inside the namespace.
"""
import argparse
import hashlib
import json
import pathlib
import shutil

HERE = pathlib.Path(__file__).resolve().parent
RUNTIME_FILES = ['run.py', 'verify_plan.py', 'selftest.py', 'authored_flow.py', 'generic_flow.py', 'stopped_avd.py',
                 'slow_guest.py', 'namespace_lease.py', 'quarantine_avd.py', 'reuse_avd.py', 'package_readiness.py']


def sha(path):
    return hashlib.sha256(pathlib.Path(path).read_bytes()).hexdigest()


def replace_one(text, old, new, records):
    if text.count(old) != 1:
        raise ValueError('exact-runtime-overlay-anchor-count')
    records.append({'before': old, 'after': new})
    return text.replace(old, new, 1)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ['runtime-source', 'expected-run-sha256', 'binding', 'binding-sha256', 'output', 'run-output-root']:
        parser.add_argument('--' + name, required=True)
    args = parser.parse_args()
    source = pathlib.Path(args.runtime_source).absolute()
    output = pathlib.Path(args.output).absolute()
    runs = pathlib.Path(args.run_output_root).absolute()
    if source != source.resolve() or runs != runs.resolve() or output != output.resolve():
        raise ValueError('canonical-no-symlink-source-and-new-output-paths')
    if not str(runs).startswith('/workspace/scratch/native-basalt-android-smoke-guest-'):
        raise ValueError('dedicated-new-workspace-run-prefix-required')
    if runs.exists():
        raise ValueError('new-run-output-root-must-not-exist')
    if sha(source / 'run.py') != args.expected_run_sha256 or sha(args.binding) != args.binding_sha256:
        raise ValueError('exact-source-and-binding-required')
    binding = json.loads(pathlib.Path(args.binding).read_bytes())
    if set(binding) != {'artifact_sha256', 'case_sha256'}:
        raise ValueError('exact-artifact-case-binding')
    if any(not isinstance(v, str) or len(v) != 64 or any(c not in '0123456789abcdef' for c in v) for v in binding.values()):
        raise ValueError('canonical-binding-digests')
    output.mkdir(mode=0o700, parents=True, exist_ok=False)
    originals = {}
    for name in RUNTIME_FILES:
        path = source / name
        if path.is_symlink() or not path.is_file() or path.stat().st_size > 262144:
            raise ValueError('bounded-regular-runtime-source-required')
        originals[name] = sha(path)
        shutil.copyfile(path, output / name)
    changes = {}
    def amend(name, pairs):
        text = (output / name).read_text()
        records = []
        for old, new in pairs:
            text = replace_one(text, old, new, records)
        (output / name).write_text(text)
        changes[name] = records
    amend('run.py', [
        ('from selftest import collect as collect_selftest', 'from guest_collector import collect as collect_selftest, retain as retain_private_journal'),
        ('from reuse_avd import seed_private_volume', 'from reuse_avd import seed_private_volume, audit as audit_original_source'),
        ("ROOT = SDK.parent / 'boot-runs'", 'ROOT = Path(' + repr(str(runs)) + ')'),
        ("'run.py', 'selftest.py', 'authored_flow.py', 'generic_flow.py', 'stopped_avd.py',",
         "'run.py', 'guest_collector.py', 'native_smoke.py', 'smoke-binding.json', 'selftest.py', 'authored_flow.py', 'generic_flow.py', 'stopped_avd.py',"),
        ("    if args.reuse_quarantine and not args.retain_stopped_avd:\n        raise ValueError('Private-volume reuse requires owned namespace retention/finite failure hold')",
         "    if not args.reuse_quarantine or args.retain_stopped_avd:\n        raise ValueError('Workspace disposable-copy method requires original source and no RAM/tmpfs retention')"),
        ('        root.mkdir(parents=True, exist_ok=False, mode=0o700)',
         "        ROOT.mkdir(parents=True, exist_ok=False, mode=0o700)\n        root.mkdir(parents=True, exist_ok=False, mode=0o700)"),
        ("        outer_path = root / 'outer.json'", "        outer['new_workspace_identity'] = {'run_root': str(root), 'run_id': args.run_id,\n            'device': root.stat().st_dev, 'inode': root.stat().st_ino, 'owner_uid': os.getuid(),\n            'cleanup_relative_path': 'avd', 'method': 'NEW-workspace-independent-six-file-sparse-copy'}\n        outer_path = root / 'outer.json'"),
        ("        outer_path = root / 'outer.json'", "        outer_stat = (Path('/proc') / str(os.getpid()) / 'stat').read_text()\n        outer['outer_runtime_process'] = {'pid': os.getpid(), 'start_ticks': outer_stat[outer_stat.rfind(')')+2:].split()[19],\n            'process_group': os.getpgrp(), 'group_owned_by_runtime': False}\n        outer_path = root / 'outer.json'"),
        ("                outer['namespace'] = 'started'", "                inner_stat = (Path('/proc') / str(child.pid) / 'stat').read_text()\n                inner_group = os.getpgid(child.pid)\n                if inner_group != child.pid:\n                    raise RuntimeError('New inner-runtime session group identity mismatch')\n                outer['inner_runtime_process_group'] = {'pid': child.pid, 'process_group': inner_group,\n                    'start_ticks': inner_stat[inner_stat.rfind(')')+2:].split()[19],\n                    'PID_namespace': 'same-host-PID-namespace-user-mount-net-only'}\n                outer['namespace'] = 'started'"),
        ('    avd = None\n', "    avd = None\n    app_attempted = False\n"),
        ('        for p in (state, avds, avd, tmp):', '        for p in (state, avds, tmp):'),
        ('        env = os.environ.copy()', "        after_copy_memory = memory()\n        after_copy_baseline = sum(after_copy_memory['stat'][key] for key in ('anon','shmem','kernel'))\n        projected = after_copy_baseline + 4563402752 + 268435456 + 134217728\n        receipt['after_copy_guest_forecast'] = {'baseline_bytes': after_copy_baseline, 'projected_bytes': projected, 'sampled_limit_bytes': 15*1024**3, 'not_a_reservation': True}\n        if projected >= 15*1024**3:\n            raise RuntimeError('Fresh post-copy guest memory forecast does not fit')\n        env = os.environ.copy()"),
        ("        if shutil.disk_usage(root).free < 512 * MIB:\n            raise RuntimeError('Parent filesystem reached 512MiB reserve')",
         "        if shutil.disk_usage(root).free < 128 * MIB or shutil.disk_usage('/tmp').free < 512 * MIB:\n            raise RuntimeError('Workspace128MiB-or-tmp512MiB-reserve')"),
        ('    def command(argv, label, allow_failure=False, timeout_seconds=None):',
         '    def command(argv, label, allow_failure=False, timeout_seconds=None, raw_bytes=False, return_observation=False):'),
        ("        return data.decode(errors='replace').strip()", "        if return_observation:\n            return {'exit': p.returncode, 'bytes': data} if raw_bytes else {'exit': p.returncode, 'text': data.decode(errors='replace').strip()}\n        return data if raw_bytes else data.decode(errors='replace').strip()"),
        ("        parent_minimum = (512 + 64) * MIB if args.reuse_quarantine else 1536 * MIB", "        parent_minimum = 660180992 + (4 + 256 + 128) * MIB\n        if shutil.disk_usage('/tmp').free < 512 * MIB:\n            raise RuntimeError('Separate tmp512MiB reserve')"),
        ("'scope': 'Parent reserve+logs only for private-volume reuse; private clone/growth charged to shared memory.'", "'scope': 'Workspace copy660180992B+metadata4MiB+new-growth256MiB+floor128MiB initial guard; dynamic exact copy repeated by clone helper; tmp512MiB separately.'"),
        ("        mount = subprocess.run(['mount', '-t', 'tmpfs', '-o', 'size=8G,mode=0700',\n                                'walkthu-owned-avd', str(avds)],\n                               stdout=subprocess.PIPE, stderr=subprocess.STDOUT,\n                               timeout=min(20, phase_deadline - time.monotonic()))\n        receipt['avd_mount'] = {'argv_scope': str(avds), 'exit': mount.returncode,\n            'output': mount.stdout.decode(errors='replace'), 'logical_capacity_bytes': 8 * 1024 ** 3,\n            'allocated_monitor_cap_bytes': MAX_WRITABLE,\n            'note': 'Namespace-private tmpfs; 6 GiB sparse userdata logical size is not allocated RAM.'}\n        if mount.returncode:\n            raise RuntimeError('Owned namespace AVD mount failed')",
         "        receipt['avd_storage'] = {'method': 'NEW-workspace-independent-six-file-sparse-copy', 'path': str(avds),\n            'allocated_monitor_cap_bytes': MAX_WRITABLE, 'originals_writable': False, 'RAM_snapshot': False}\n        for argv in [['mount', '--bind', str(SDK), str(SDK)], ['mount', '-o', 'remount,bind,ro', str(SDK)]]:\n            subprocess.run(argv, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=min(20, phase_deadline-time.monotonic()))\n        if not os.statvfs(SDK).f_flag & os.ST_RDONLY:\n            raise RuntimeError('Original SDK read-only bind not observed')"),
        ("            command(device + ['shell', 'pm', 'grant', package, 'android.permission.CAMERA'], 'grant-camera')\n", ''),
        ("            command(device + ['shell', 'am', 'start', '-S', '-W', '-n', args.activity], 'start-app')\n", ''),
        ("            command(device + ['shell', 'pidof', args.activity.split('/')[0]], 'app-pid')\n", ''),
        ('            app_result = collect_selftest(command, device, package, publish_selftest,',
         '            app_attempted = True\n            app_result = collect_selftest(command, device, package, publish_selftest,'),
        ("            command(device + ['logcat', '-d', '-t', '1500'], 'app-logcat')\n", ''),
        ("'separate acquired-input and authored-Worker observations; consult per-lane statuses; physical accuracy unknown'",
         "'public8 actual native ABI1/Service/Binder only; no RN module or hardware qualification'"),
        ("    finally:\n        # All owned process groups receive KILL even if their leaders already exited.\n        end = time.monotonic() + 15", "    finally:\n        if app_attempted:\n            phase_deadline = time.monotonic() + 120\n            receipt['raw_retention'] = retain_private_journal(command, device, args.activity.split('/')[0],\n                receipt.get('app_selftest', {}).get('private_journal_sha256'))\n            if receipt['raw_retention'].get('new_disk_cleanup_eligible') is not True:\n                receipt['status'] = 'failed'\n        else:\n            receipt['raw_retention'] = {'status': 'instrumentation-not-attempted', 'new_disk_cleanup_eligible': True,\n                'empty_journal_inferred': False, 'scope': 'No new app instrumentation was launched by this runtime; retain available boot/package logs.'}\n        # All owned process groups receive KILL even if their leaders already exited.\n        end = time.monotonic() + 15"),
        ("                       + (60 if args.package_install_seconds is not None else 0) + 20)",
         "                       + (60 if args.package_install_seconds is not None else 0) + 120 + 30 + 20)"),
        ("        receipt['memory_after'] = memory()", "        try:\n            post_deadline = time.monotonic() + 30\n            def post_guard():\n                if time.monotonic() >= post_deadline:\n                    raise TimeoutError('Post-source30s cap')\n                current = memory()\n                before_oom = dict(line.split() for line in receipt['memory_before']['events'].splitlines())\n                now_oom = dict(line.split() for line in current['events'].splitlines())\n                if sum(current['stat'][key] for key in ('anon','shmem','kernel')) > 15*1024**3 or any(int(now_oom.get(k,0)) > int(before_oom.get(k,0)) for k in ('oom','oom_kill','oom_group_kill')):\n                    raise RuntimeError('Post-source memory/OOM guard')\n                if shutil.disk_usage(root).free < 128*MIB or shutil.disk_usage('/tmp').free < 512*MIB:\n                    raise RuntimeError('Post-source filesystem reserve')\n            post_guard()\n            checked_original = audit_original_source(args.reuse_quarantine, args.reuse_manifest_sha256, post_deadline, post_guard)\n            receipt['original_source_post_guest'] = {'status': checked_original['status'], 'manifest_sha256': checked_original['manifest_sha256'],\n                'verified_regular_files': checked_original['verified_regular_files'], 'restoration_ready': False}\n        except BaseException as post_error:\n            receipt['status'] = 'failed'\n            receipt['original_source_post_guest'] = {'status': 'failed-or-unknown', 'failure_class': type(post_error).__name__}\n        receipt['memory_after'] = memory()"),
    ])
    amend('reuse_avd.py', [
        ("clone_allocated + 4 * MIB + 512 * MIB", "clone_allocated + (4 + 256 + 128) * MIB"),
        ("Full clone plus 512MiB reserve does not fit", "Full workspace clone plus4MiBmetadata256MiBgrowth128MiBfloor does not fit"),
        ("if space.f_bavail * space.f_frsize < 512 * MIB or used > 1024 * MIB:", "if space.f_bavail * space.f_frsize < 128 * MIB or used > 1024 * MIB:"),
        ('            dst.truncate(initial.st_size)', '            dst.truncate(initial.st_size)\n            dst.flush()\n            os.fsync(dst.fileno())'),
        ("'private-volume-seeded-unqualified'", "'workspace-independent-copy-seeded-unqualified'"),
        ("    return {'status': 'paired-disks-cloned-unqualified', 'copied_files': len(DISKS),", "    if any((source / name).stat().st_ino == (destination / name).stat().st_ino and\n           (source / name).stat().st_dev == (destination / name).stat().st_dev for name in DISKS):\n        raise ValueError('Source-clone-inode-alias')\n    return {'status': 'paired-disks-cloned-unqualified', 'copied_files': len(DISKS),"),
    ])
    amend('verify_plan.py', [
        ("EXTERNAL = Path('/tmp/walkthu-android-cloud-runtime')", "EXTERNAL = Path('/tmp/walkthu-android-cloud-runtime')\nOUTPUT_ROOT = Path(" + repr(str(runs)) + ')'),
        ("if type(minimum) is not int or not 576 * 1024 ** 2 <= minimum <= 16 * 1024 ** 3:", "if type(minimum) is not int or not 660180992 + (4 + 256 + 128) * 1024 ** 2 <= minimum <= 16 * 1024 ** 3:"),
        ("    external_receipt = EXTERNAL / 'boot-runs' / (run_id + '-admission.json')", "    if OUTPUT_ROOT.exists():\n        raise ValueError('Fresh workspace run-output root required')\n    OUTPUT_ROOT.parent.mkdir(parents=True, exist_ok=True)\n    external_receipt = OUTPUT_ROOT.parent / (OUTPUT_ROOT.name + '-admission.json')"),
        ("(EXTERNAL / 'boot-runs' / run_id).exists()", "(OUTPUT_ROOT / run_id).exists()"),
        ("        if os.statvfs(EXTERNAL).f_bavail * os.statvfs(EXTERNAL).f_frsize < minimum:", "        if os.statvfs(OUTPUT_ROOT.parent).f_bavail * os.statvfs(OUTPUT_ROOT.parent).f_frsize < minimum:"),
        ("        receipt['parent_free_minimum_bytes'] = minimum", "        if os.statvfs(EXTERNAL).f_bavail * os.statvfs(EXTERNAL).f_frsize < 512 * 1024 ** 2:\n            raise RuntimeError('Original tmp filesystem512MiB reserve')\n        receipt['parent_free_minimum_bytes'] = minimum"),
    ])
    shutil.copyfile(HERE / 'collector.py', output / 'guest_collector.py')
    shutil.copyfile(HERE.parent / 'native_smoke.py', output / 'native_smoke.py')
    shutil.copyfile(args.binding, output / 'smoke-binding.json')
    for name, expected in originals.items():
        if sha(source / name) != expected:
            raise ValueError('original-source-mutated')
    metadata = {'schema': 'walkthu-workspace-six-copy-runtime-overlay/v1', 'status': 'prepared-source-only-unreleased',
                'original_source_sha256': originals, 'overlay_sha256': {p.name: sha(p) for p in output.iterdir() if p.is_file()},
                'changes': changes, 'new_run_output_root': str(runs), 'SDK_root_unchanged': True,
                'real_disks_copied': False, 'emulator_started': False, 'qemu_img_executed': False,
                'new_disk_cleanup_automatic': False, 'release': False}
    (output / 'overlay.json').write_text(json.dumps(metadata, sort_keys=True, indent=2) + '\n')
    print(json.dumps({'status': metadata['status'], 'overlay_sha256': sha(output / 'overlay.json')}))


if __name__ == '__main__':
    main()
