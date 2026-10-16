# SPDX-License-Identifier: MIT
"""Pinned link-only continuation; never recompile or rewrite prior attempts."""
import argparse, json, os, resource, shlex, signal, subprocess, time, uuid
from pathlib import Path
from build import sha, publish, members, Interrupted, EXTERNAL, HERE

def admit_dependencies(paths, frozen):
    canonical = {}
    for path, digest in frozen.items():
        key = str(Path(path).resolve(strict=True))
        if key in canonical and canonical[key] != digest:
            raise ValueError('Conflicting frozen canonical identity')
        canonical[key] = digest
    aliases = 0
    for path in paths:
        key = str(Path(path).resolve(strict=True))
        if key not in canonical or sha(path) != canonical[key]:
            raise ValueError('Unknown or changed resolved dependency: '+path)
        aliases += path not in frozen
    return {'entries': len(paths), 'lexical_aliases': aliases, 'unknown': 0}

def main():
    parser = argparse.ArgumentParser(); parser.add_argument('--plan-sha256', required=True)
    args = parser.parse_args(); start = time.monotonic()
    directory = EXTERNAL/('link-'+uuid.uuid4().hex); directory.mkdir()
    receipt = directory/'receipt.json'; child = None
    result = {'state': 'pending', 'execution_cap_s': 80, 'cleanup_cap_s': 10,
              'postcheck_cap_s': 30, 'whole_cap_s': 120, 'recompiled': False,
              'native_qualified': False, 'numerical_replay_executed': False}
    publish(receipt, result)
    def interrupted(signum, frame): raise Interrupted('signal-'+str(signum))
    signal.signal(signal.SIGTERM, interrupted); signal.signal(signal.SIGINT, interrupted)
    def verify(pins, deadline):
        for path, digest in pins.items():
            if time.monotonic() > deadline: raise TimeoutError('Phase cap')
            if sha(path) != digest: raise ValueError('Pinned input changed: '+path)
    try:
        plan_path = HERE/'link-plan.json'
        if sha(plan_path) != args.plan_sha256: raise ValueError('Caller-pinned plan changed')
        plan = json.loads(plan_path.read_text()); result['plan_sha256'] = args.plan_sha256
        executed = json.loads(Path(plan['executed_plan']).read_text())
        pins = {**executed['inputs_sha256'], **executed['headers_sha256'], **plan['pinned']}
        verify(pins, start+80)
        previous = json.loads(Path(plan['compile_receipt']).read_text())
        if previous['state'] != 'failed' or not previous.get('inputs_unchanged') or previous['final_owned_group'] or previous['cleanup_errors'] or not previous['failure'].startswith('Unfrozen compiler dependency:'):
            raise ValueError('Successful compile chain not established')
        compiled = [record for record in previous['commands'] if record['label'] == 'scalar-o3-estimator']
        wanted = [arg.replace('$OUT/', plan['compile_directory']+'/') for arg in executed['optimized_compile_command']]
        if len(compiled) != 1 or compiled[0]['state'] != 'passed' or compiled[0]['exit_code'] != 0 or compiled[0]['group_after_exit'] or compiled[0]['argv'] != wanted or previous['plan_sha256'] != plan['executed_plan_sha256']:
            raise ValueError('Exact compiler/flags/source receipt mismatch')
        paths = shlex.split(Path(plan['depfile']).read_text().replace('\\\n', ' ').split(':', 1)[1])
        if not paths: raise ValueError('Dependency closure absent')
        result['dependencies'] = admit_dependencies(paths, {**executed['inputs_sha256'], **executed['headers_sha256']})
        if sha(plan['original_module']) != executed['baseline_module_sha256'] or sha(plan['relinked_baseline']) != executed['baseline_module_sha256']:
            raise ValueError('Exact baseline byte identity lost')
        result['baseline_relink_identical'] = True
        command = [plan['compiled_object'] if arg == '$OUT/scalar-o3-estimator.o' else arg.replace('$OUT/', str(directory)+'/') for arg in executed['optimized_link_command']]
        result['command'] = {'argv': command, 'state': 'pending'}; publish(receipt, result)
        def limits(): resource.setrlimit(resource.RLIMIT_FSIZE, (64*1024*1024, 64*1024*1024))
        with (directory/'link.log').open('wb') as log:
            child = subprocess.Popen(command, cwd=directory, stdout=log, stderr=subprocess.STDOUT,
                                     start_new_session=True, preexec_fn=limits)
            result['command']['pid'] = child.pid; publish(receipt, result)
            result['command']['exit_code'] = child.wait(timeout=max(.001, start+80-time.monotonic()))
        result['command']['state'] = 'passed' if child.returncode == 0 else 'failed'
        if child.returncode != 0 or members(child.pid): raise ValueError('Link failure or surviving group')
        output = directory/'scalar-o3-estimator.wasm'
        result.update(state='compiled-not-numerically-qualified', output={'path': str(output), 'bytes': output.stat().st_size, 'sha256': sha(output)},
                      successful_compile_receipt_sha256=plan['pinned'][plan['compile_receipt']])
    except BaseException as error:
        result.update(state='failed', failure_type=type(error).__name__, failure=str(error)[:1024])
    finally:
        result['execution_wall_s'] = time.monotonic()-start
        signal.signal(signal.SIGTERM, signal.SIG_IGN); signal.signal(signal.SIGINT, signal.SIG_IGN)
        before = time.monotonic(); result['cleanup_errors'] = []
        if child:
            for sig in (signal.SIGTERM, signal.SIGKILL):
                try: os.killpg(child.pid, sig)
                except ProcessLookupError: pass
                except OSError as error: result['cleanup_errors'].append(type(error).__name__)
                try: child.wait(timeout=1)
                except subprocess.TimeoutExpired: pass
            result['final_owned_group'] = members(child.pid)
            result['command']['exit_code'] = child.returncode
            if result['command']['state'] == 'pending': result['command']['state'] = 'interrupted-or-failed'
        else: result['final_owned_group'] = []
        result['cleanup_wall_s'] = time.monotonic()-before; before = time.monotonic()
        try:
            if 'pins' in locals(): verify(pins, before+30)
            if sha(HERE/'link-plan.json') != args.plan_sha256: raise ValueError('Plan changed')
            result['inputs_unchanged'] = True
        except BaseException as error: result.update(state='failed', postcheck_error=type(error).__name__+':'+str(error)[:512])
        result['postcheck_wall_s'] = time.monotonic()-before; result['wall_s'] = time.monotonic()-start
        if (directory/'link.log').exists(): result['link_log_sha256'] = sha(directory/'link.log')
        result['output_bytes'] = sum(path.stat().st_size for path in directory.iterdir() if path.is_file())
        if result['execution_wall_s'] > 80 or result['cleanup_wall_s'] > 10 or result['postcheck_wall_s'] > 30 or result['wall_s'] > 120 or result['cleanup_errors'] or result['final_owned_group'] or result['output_bytes'] > 256*1024*1024:
            result['state'] = 'failed'
        publish(receipt, result)
    print(json.dumps({'state': result['state'], 'receipt': str(receipt), 'wall_s': result['wall_s']}))
    return 0 if result['state'] == 'compiled-not-numerically-qualified' else 1

if __name__ == '__main__': raise SystemExit(main())
