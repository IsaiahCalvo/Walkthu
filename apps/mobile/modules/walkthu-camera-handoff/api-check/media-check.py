"""Ordinary bounded25 pure controls + changed TS boundary; no Android/ARCore run."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import time

ROOT = Path(__file__).resolve().parents[5]
HERE = ROOT / 'apps/mobile/modules/walkthu-camera-handoff'
EXTERNAL = Path('/workspace/scratch/camera-handoff-api-check/media-admission')
HELPER = Path('/workspace/scratch/indoor-runtime/experiments/basalt-incremental-support/execution.py')
HELPER_SHA = 'e0959936ad8d0004f1d914f3afcc53ab77a47c16dba4af550b8391f5df256855'


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def main():
    started = time.monotonic()
    EXTERNAL.mkdir(parents=True, exist_ok=False)
    result = {'state': 'pending', 'passed': False, 'whole_cap_s': 120, 'expected_controls': 25,
              'contention': 'root Gradle config concurrently active; no latency/hardware qualification',
              'commands': [{'label': x, 'state': 'not-executed'} for x in ['compile-media-controls', 'media-controls', 'typescript-broker-boundary']]}
    receipt = EXTERNAL / 'receipt.json'
    def save(): receipt.write_text(json.dumps(result, indent=2) + '\n')
    save()
    budget = None
    try:
        prior_raw = (HERE / 'api-check/prebind-controls-plan.json').read_bytes()
        if hashlib.sha256(prior_raw).hexdigest() != '29bafafb27e45e0130ffc763d14723e113902afb1744343a026796861c076bb3':
            raise ValueError('cached actual compiler recipe changed')
        prior = json.loads(prior_raw)
        ts_raw = (HERE.parent / 'walkthu-arcore-pose/api-check/continuation-plan.json').read_bytes()
        if hashlib.sha256(ts_raw).hexdigest() != 'fa135a794b46f7549409e3f91a516b3888e684d74fa10162151a41ed6efec633':
            raise ValueError('cached TS recipe changed')
        ts = json.loads(ts_raw)
        sources = [HERE / 'android/src/main/java/expo/modules/walkthucamerahandoff/CameraHandoffCore.kt',
                   HERE / 'android/src/main/java/expo/modules/walkthucamerahandoff/WalkthuCameraHandoffModule.kt',
                   HERE / 'controls/MediaAdmissionCheck.kt', HERE / 'index.ts', Path(__file__)]
        source_pins = {str(p): sha(p) for p in sources}
        tools = {p: h for p, h in prior['inputs_sha256'].items() if not p.startswith(str(ROOT) + '/')}
        tools.update({p: h for p, h in ts['inputs_sha256'].items() if p.startswith('/opt/codex/runtimes/codex-primary-runtime/dependencies/node/') or '/node_modules/typescript/' in p})
        result['source_sha256'] = source_pins
        result['tool_sha256'] = tools
        def verify():
            for path, expected in {**source_pins, **tools}.items():
                if sha(path) != expected: raise ValueError('input changed: ' + path)
            for path, target in prior['jdk_symlinks'].items():
                if not Path(path).is_symlink() or os.readlink(path) != target: raise ValueError('JDK link changed')
        if sha(HELPER) != HELPER_SHA: raise ValueError('helper changed')
        spec = importlib.util.spec_from_file_location('approved_execution', HELPER)
        helper = importlib.util.module_from_spec(spec); spec.loader.exec_module(helper)
        helper.FILE_CAP = 8 * 1024 * 1024
        helper.TREE_CAP = 64 * 1024 * 1024
        helper.FREE_RESERVE = 512 * 1024 * 1024
        budget = helper.Budget(EXTERNAL / 'budget.json', 120 - (time.monotonic() - started))
        compiler = prior['commands'][0]['argv']
        compiler = compiler[:compiler.index('-d')] + ['-d', str(EXTERNAL / 'controls.jar'), str(sources[0]), str(sources[2])]
        java = compiler[0]
        stdlib = compiler[compiler.index('-classpath') + 1]
        typed = ts['commands'][1]['argv'][:-1] + [str(HERE / 'index.ts')]
        commands = [
            ('compile-media-controls', 90, compiler),
            ('media-controls', 10, [java, '-Xmx64m', '-cp', str(EXTERNAL / 'controls.jar') + ':' + stdlib,
                                    'expo.modules.walkthucamerahandoff.MediaAdmissionCheckKt']),
            ('typescript-broker-boundary', 15, typed),
        ]
        for key in ['JAVA_TOOL_OPTIONS', '_JAVA_OPTIONS', 'JDK_JAVA_OPTIONS']: os.environ.pop(key, None)
        os.chdir(ROOT)
        for index, (label, cap, argv) in enumerate(commands):
            verify()
            result['commands'][index] = {'label': label, 'state': 'started'}
            save()
            record = budget.run(argv, EXTERNAL / (label + '.log'), EXTERNAL, label, cap_s=cap)
            result['commands'][index] = record
            save()
            if record['status'] != 'finished': raise ValueError('failed command: ' + label)
            if label == 'media-controls' and 'authored-media-admission-checks-passed=25; Android-loaded=false; hardware-qualified=false' not in (EXTERNAL / (label + '.log')).read_text():
                raise ValueError('exact25 controls absent')
        verify()
        result['source_tools_unchanged'] = True
        result['state'] = 'complete'
        result['controls_jar_sha256'] = sha(EXTERNAL / 'controls.jar')
    except BaseException as failure:
        result.update(state='failed', error_type=type(failure).__name__, error=str(failure))
        if budget is not None: result['actual_helper_commands'] = budget.attempt['commands']
    finally:
        if budget is not None:
            try: budget.close(result['state'])
            except BaseException as failure: result.update(state='failed', close_error=str(failure))
            result['no_child_running'] = budget.attempt.get('no_child_running')
            result['budget_sha256'] = sha(EXTERNAL / 'budget.json')
        else: result['no_child_running'] = True
        result['elapsed_lower_bound_s'] = time.monotonic() - started
        result['passed'] = result['state'] == 'complete' and result['no_child_running'] is True and result['elapsed_lower_bound_s'] <= 120
        save()
    observed = time.monotonic() - started
    passed = result['passed'] and observed <= 120
    print(json.dumps({'passed': passed, 'state': result['state'], 'no_child_running': result['no_child_running'],
                      'post_write_elapsed_lower_bound_s': observed, 'exact_exit_tail_unmeasured': True}))
    return 0 if passed else 1


if __name__ == '__main__': raise SystemExit(main())
