"""Reuse the exact reviewed stdlib bootstrap; no project import before pins."""
import time
STARTED = time.monotonic()
import argparse
import hashlib
import json
import os
from pathlib import Path
import sys
import types
import uuid

HERE = Path(__file__).resolve().parent
PARENT = HERE.parent
PARENT_FREEZE = '47d5a1a4b69b71548a482568e9cf00a96cd76558d1b08993cdde7ccabd7e88ab'
CAP = 1080


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--binding', type=Path, required=True)
    parser.add_argument('--binding-sha256', required=True)
    parser.add_argument('--freeze-sha256', required=True)
    parser.add_argument('--execute', action='store_true')
    args = parser.parse_args()
    if not args.execute: raise ValueError('Separate capture CPU release absent')
    parent = Path('/workspace/scratch/openvins-innovation-external/hook-capture-attempts')
    parent.mkdir(exist_ok=True)
    if parent.is_symlink() or any(parent.iterdir()): raise ValueError('Prior capture state prevents retry')
    root = parent/str(uuid.uuid4()); root.mkdir(mode=0o700)
    result = {'schema':'walkthu-openvins-innovation-bootstrap-v1','phase':'hook-capture',
              'status':'bootstrap-pending','started_host_monotonic_s':STARTED,'cap_s':CAP,
              'no_children_remaining':True,'project_imports_started':False}
    # An unavailable trusted helper leaves an explicit unknown marker, never
    # an empty history that could authorize a second attempt.
    with (root/'receipt.json').open('x') as stream:
        json.dump(result,stream,indent=2);stream.write('\n');stream.flush();os.fsync(stream.fileno())
    descriptor=os.open(root,os.O_RDONLY|os.O_DIRECTORY)
    try:os.fsync(descriptor)
    finally:os.close(descriptor)
    raw = (PARENT / 'freeze.json').read_bytes()
    if hashlib.sha256(raw).hexdigest() != PARENT_FREEZE: raise ValueError('Original failed method changed')
    original = json.loads(raw)
    body = (PARENT / 'bootstrap.py').read_bytes()
    if hashlib.sha256(body).hexdigest() != original['source_files']['bootstrap.py']:
        raise ValueError('Reviewed stdlib bootstrap changed')
    boot = types.ModuleType('frozen_stdlib_bootstrap'); boot.__file__ = str(PARENT / 'bootstrap.py')
    exec(compile(body, boot.__file__, 'exec'), boot.__dict__)
    boot.HERE = HERE
    # The trusted helper still uses the original diagnostic/interpreter roots.
    args.phase = 'hook-capture'
    try:
        frozen, entry, modules = boot.admit(args, 'capture_adapter.py', STARTED + 90)
        code = compile(entry, str(HERE / 'capture_adapter.py'), 'exec')
    except Exception as error:
        result.update(status='failed', failure_type=type(error).__name__, failure=str(error))
        boot.publish_bootstrap(root, result, STARTED, CAP)
        raise SystemExit(1)
    result.update(status='bootstrap-verified-entry-outcome-pending', freeze_sha256=args.freeze_sha256,
                  binding_sha256=args.binding_sha256, no_children_remaining=None)
    boot.write_receipt(root, result)
    sys.meta_path.insert(0, boot.VerifiedFinder(modules))
    sys.argv = [str(HERE / 'capture_adapter.py'), '--binding', str(args.binding),
                '--binding-sha256', args.binding_sha256, '--execute']
    module = types.ModuleType('__main__')
    module.__dict__.update(__file__=str(HERE / 'capture_adapter.py'), _VERIFIED_BOOTSTRAP={
        'started': STARTED, 'attempt_root': str(root), 'freeze_sha256': args.freeze_sha256,
        'binding_sha256': args.binding_sha256, 'binding_path': str(args.binding)})
    sys.modules['__main__'] = module
    exec(code, module.__dict__)


if __name__ == '__main__': main()
