#!/usr/bin/env python3
"""MIT. Fresh reversible small-source overlay; never edits/boots an existing guest.

This intentionally does NOT generate a released guest plan. Root must bind the
new APK/build/inspection and all original SDK/quarantine/tool inputs afterwards.
"""
import argparse
import hashlib
import json
import pathlib
import shutil


def digest(path):
    return hashlib.sha256(pathlib.Path(path).read_bytes()).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ['runtime-source', 'expected-run-sha256', 'binding', 'binding-sha256', 'output']:
        parser.add_argument('--' + name, required=True)
    args = parser.parse_args()
    source = pathlib.Path(args.runtime_source)
    assert digest(source / 'run.py') == args.expected_run_sha256
    assert digest(args.binding) == args.binding_sha256
    binding = json.loads(pathlib.Path(args.binding).read_text())
    assert set(binding) == {'artifact_sha256', 'case_sha256'}
    assert all(len(value) == 64 and all(c in '0123456789abcdef' for c in value) for value in binding.values())
    output = pathlib.Path(args.output)
    output.mkdir(mode=0o700, parents=True, exist_ok=False)
    names = ['run.py', 'verify_plan.py', 'selftest.py', 'authored_flow.py', 'generic_flow.py', 'stopped_avd.py', 'slow_guest.py',
             'namespace_lease.py', 'quarantine_avd.py', 'reuse_avd.py', 'package_readiness.py']
    before = {}
    for name in names:
        original = source / name
        assert original.is_file() and original.stat().st_size < 262144
        before[name] = digest(original)
        shutil.copyfile(original, output / name)
    replacements = [
        ('from selftest import collect as collect_selftest', 'from native_smoke import collect as collect_selftest'),
        ("'run.py', 'selftest.py', 'authored_flow.py', 'generic_flow.py', 'stopped_avd.py',",
         "'run.py', 'native_smoke.py', 'smoke-binding.json', 'selftest.py', 'authored_flow.py', 'generic_flow.py', 'stopped_avd.py',"),
        ("            command(device + ['shell', 'pm', 'grant', package, 'android.permission.CAMERA'], 'grant-camera')\n", ''),
        ("            command(device + ['shell', 'am', 'start', '-S', '-W', '-n', args.activity], 'start-app')\n", ''),
        ("            command(device + ['shell', 'pidof', args.activity.split('/')[0]], 'app-pid')\n", ''),
        ("            command(device + ['logcat', '-d', '-t', '1500'], 'app-logcat')\n", ''),
        ("'separate acquired-input and authored-Worker observations; consult per-lane statuses; physical accuracy unknown'",
         "'public8 measured-input private Service/Binder/native ABI1 only; no RN module, camera acquisition or physical qualification'")]
    text = (output / 'run.py').read_text()
    for old, new in replacements:
        assert text.count(old) == 1, 'exact-small-runtime-overlay-anchor'
        text = text.replace(old, new, 1)
    (output / 'run.py').write_text(text)
    restored = text
    for old, new in reversed(replacements):
        # Removed launch lines have unique original positions, so use full-string
        # reconstruction below rather than an ambiguous empty-string replace.
        if not new: continue
        assert restored.count(new) == 1
        restored = restored.replace(new, old, 1)
    expected_removed = [old for old, new in replacements if not new]
    original_without_removed = (source / 'run.py').read_text()
    for line in expected_removed: original_without_removed = original_without_removed.replace(line, '', 1)
    assert restored == original_without_removed, 'only-declared-overlay-differences'
    shutil.copyfile(pathlib.Path(__file__).with_name('native_smoke.py'), output / 'native_smoke.py')
    shutil.copyfile(args.binding, output / 'smoke-binding.json')
    assert all(digest(source / name) == value for name, value in before.items())
    result = {'schema': 'walkthu-native-smoke-runtime-overlay/v1', 'status': 'prepared-unrun-not-released',
              'original_source_held': True, 'original_sha256': before,
              'overlay_sha256': {p.name: digest(p) for p in output.iterdir() if p.is_file()},
              'removed_launch_operations': ['grant-camera', 'start-app', 'app-pid', 'app-logcat'],
              'preserved': ['all boot/PackageManager/install-success guards', 'private read-only-source AVD clone', 'quarantine and namespace lifecycle',
                            '4.25GiB QEMU forecast', '15GiB shared limit', '512MiB parent reserve', 'all prior failed receipts'],
              'emulator_started': False, 'APK_installed': False, 'native_library_loaded': False, 'release': False}
    (output / 'overlay.json').write_text(json.dumps(result, sort_keys=True, indent=2) + '\n')
    print(json.dumps({'status': result['status'], 'output': str(output), 'overlay_sha256': digest(output / 'overlay.json')}))


if __name__ == '__main__':
    main()
