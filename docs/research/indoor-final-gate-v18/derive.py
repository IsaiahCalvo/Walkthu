"""Exact reversible v12 runner derivation: output/temp binding and safe Next cutover."""
import argparse
import hashlib
import json
from pathlib import Path


EDITS = [('import uuid\n',
  'import uuid\n'
  'from next_binding import NextBinding, require_workspace_admission\n'
  'from shared_dist_binding import SharedDistBinding, BuildInfoBinding\n'),
 ("    label = p.get('label')",
  "    if p.get('output_readers_released') is not True:\n"
  "        raise RuntimeError('No released exclusive Next output ownership')\n"
  "    if not Path(p['output_directory']).is_absolute() or not "
  "str(Path(p['output_directory'])).startswith('/workspace/scratch/'):\n"
  "        raise RuntimeError('Fresh output must be workspace-owned')\n"
  "    label = p.get('label')"),
 ("    target=Path('/tmp')/('walkthu-final-gate-v12-'+str(uuid.uuid4()));target.mkdir(mode=0o700)",
  "    target=Path(plan['output_directory']);target.mkdir(mode=0o700)\n"
  "    temporary=target/'owned-temp';temporary.mkdir(mode=0o700)\n"
  "    binding=NextBinding(root/'apps/web/.next',target/'next-binding',plan['next_binding'])\n"
  '    '
  "dist_binding=SharedDistBinding(root/'packages/shared/dist',target/'shared-dist-binding',plan['shared_dist_binding'])\n"
  '    '
  "build_info_binding=BuildInfoBinding(root/'apps/web/tsconfig.tsbuildinfo',target/'build-info-binding',plan['build_info_binding'])"),
 ("for name in ['wrapper','monitor','supervisor','node','npm','python','git']:",
  "for name in ['wrapper','monitor','supervisor','node','npm','python','git','binding','dist_binding']:"),
 ('    # The same verified bytes are compiled;',
  "    if Path(tools['binding']['path']).resolve()!=HERE/'next_binding.py': raise RuntimeError('Binding "
  "helper location mismatch')\n"
  "    if Path(tools['dist_binding']['path']).resolve()!=HERE/'shared_dist_binding.py': raise "
  "RuntimeError('Shared dist helper location mismatch')\n"
  '    # The same verified bytes are compiled;'),
 ("'PYTHONDONTWRITEBYTECODE':'1'}",
  "'PYTHONDONTWRITEBYTECODE':'1','TMPDIR':str(temporary),'TMP':str(temporary),'TEMP':str(temporary),'NODE_COMPILE_CACHE':str(temporary/'node-compile-cache')}"),
 ("        stage[0]='full-supervisor'",
  "        result['next_cutover']=binding.begin();publish()\n"
  "        result['shared_dist_cutover']=dist_binding.begin();publish()\n"
  "        result['build_info_cutover']=build_info_binding.begin();publish()\n"
  "        if abort.is_set(): raise RuntimeError('Resource/interrupt failure during output cutover')\n"
  "        stage[0]='full-supervisor'"),
 ("        first=watch.sample('admission')",
  "        first=watch.sample('admission')\n        require_workspace_admission(first['overlay_free'])"),
 ('        publish();stop.set()',
  "        early_clean=cleanup_result is not None and cleanup_result['remaining']==[] and "
  "cleanup_result['elapsed_s']<=30\n"
  "        early_passed=code==0 and core_receipt is not None and core_receipt.get('passed') is True and "
  "core_receipt.get('full_verification') is True and core_receipt.get('stage')=='full' and early_clean and "
  'not failure and not interruptions and not watch.failure and time.monotonic()-START<=3740\n'
  '        try:\n'
  "            result['next_finalization']=binding.finish(early_passed,early_clean)\n"
  "            if result['next_finalization'].get('preserved_target_verified') is False:failure=failure or "
  "'preserved-target-changed'\n"
  '        except Exception as error:\n'
  "            failure=failure or 'next-finalization: '+repr(error)\n"
  "            result['next_finalization']={'state':'failed','error':repr(error)}\n"
  '        try:\n'
  "            result['shared_dist_finalization']=dist_binding.finish(early_passed and not "
  'failure,early_clean)\n'
  "            if result['shared_dist_finalization'].get('preserved_target_verified') is "
  "False:failure=failure or 'preserved-shared-dist-changed'\n"
  '        except Exception as error:\n'
  "            failure=failure or 'shared-dist-finalization: '+repr(error)\n"
  "            result['shared_dist_finalization']={'state':'failed','error':repr(error)}\n"
  '        try:\n'
  "            result['build_info_finalization']=build_info_binding.finish(early_passed and not "
  'failure,early_clean)\n'
  "            if result['build_info_finalization'].get('preserved_target_verified') is "
  "False:failure=failure or 'preserved-build-info-changed'\n"
  '        except Exception as error:\n'
  "            failure=failure or 'build-info-finalization: '+repr(error)\n"
  "            result['build_info_finalization']={'state':'failed','error':repr(error)}\n"
  '        publish();stop.set()'),
 ("        result.update(status='passed' if passed else "
  "'failed',failure=failure,resources=monitor_summary,elapsed_s_before_final_receipt=time.monotonic()-START)",
  '        if not passed and '
  "result.get('next_finalization',{}).get('state')=='success-fresh-next-retained':\n"
  "            try:result['next_finalization']=binding.finish(False,clean)\n"
  "            except Exception as error:failure=failure or 'late-failure-restoration: '+repr(error)\n"
  '        if not passed and '
  "result.get('shared_dist_finalization',{}).get('state')=='success-fresh-dist-retained':\n"
  "            try:result['shared_dist_finalization']=dist_binding.finish(False,clean)\n"
  "            except Exception as error:failure=failure or 'late-shared-dist-restoration: '+repr(error)\n"
  '        if not passed and '
  "result.get('build_info_finalization',{}).get('state')=='success-fresh-build-info-retained':\n"
  "            try:result['build_info_finalization']=build_info_binding.finish(False,clean)\n"
  "            except Exception as error:failure=failure or 'late-build-info-restoration: '+repr(error)\n"
  "        result.update(status='passed' if passed else "
  "'failed',failure=failure,resources=monitor_summary,elapsed_s_before_final_receipt=time.monotonic()-START)")]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--original', type=Path, required=True)
    parser.add_argument('--destination', type=Path, required=True)
    args = parser.parse_args()
    raw = args.original.read_bytes()
    body = raw.decode()
    for before, after in EDITS:
        if body.count(before) != 1:
            raise RuntimeError('Original edit occurrence differs: ' + before[:60])
        body = body.replace(before, after, 1)
    reverse = body
    for before, after in reversed(EDITS):
        if reverse.count(after) != 1:
            raise RuntimeError('Derived inverse differs')
        reverse = reverse.replace(after, before, 1)
    assert reverse.encode() == raw
    args.destination.write_text(body)
    args.destination.with_name('derivation.json').write_text(json.dumps({
        'schema': 'full-gate-v18-exact-v12-derivation/v1',
        'original': str(args.original), 'original_sha256': hashlib.sha256(raw).hexdigest(),
        'derived_sha256': hashlib.sha256(body.encode()).hexdigest(),
        'edits': len(EDITS), 'inverse_byte_equal': True,
        'command_phase_heap_worker_forecast_or_resource_limit_changes': False,
    }, indent=2)+'\n')


if __name__ == '__main__':
    main()
