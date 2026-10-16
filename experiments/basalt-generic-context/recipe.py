"""MIT. Emit a source-only thin-wrapper build recipe; never executes commands."""
import argparse
import hashlib
import json
from pathlib import Path
from prepare import PORT

PLAN = Path('/tmp/walkthu-basalt-solver-health-external/continuity-build-plan-replay-closure-v8.json')
PLAN_SHA = '05cd21b9dadf864f5572982471ee1f24630e6fe4c97b46afcf727d9dac173fc3'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--prepared', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    raw = PLAN.read_bytes()
    if hashlib.sha256(raw).hexdigest() != PLAN_SHA:
        raise ValueError('pinned-parent-plan')
    plan = json.loads(raw)
    prepared = args.prepared.resolve()
    proof_raw = (prepared / 'source-proof.json').read_bytes()
    proof = json.loads(proof_raw)
    if proof.get('ready') is not False or proof.get('status') != 'source-prepared-not-compiled':
        raise ValueError('source-only-proof-required')
    for name, digest in proof['prepared'].items():
        if hashlib.sha256((prepared / name).read_bytes()).hexdigest() != digest:
            raise ValueError('prepared-source-drift')
    reuse = {'wasm-estimator.o':plan['reuse_estimator']['object']['path']}
    reuse.update({item['basename']+'.o':item['object']['path'] for item in plan['reuse_bridges']})
    commands = []
    for stage in plan['commands']:
        if stage['name'] not in {'exploratory480-reactor-preflight','exploratory480-reactor','exploratory480-link'}:
            continue
        command = []
        for value in stage['command']:
            if value.startswith('-DWALKTHU_GEOMETRIC_'):
                continue
            if value == str(PORT / 'reactor.cpp'):
                value = str(prepared / 'reactor.cpp')
            for basename, path in reuse.items():
                if value == '@BUILD@/' + basename:
                    value = path
            value = value.replace('@BUILD@/exploratory480', '@BUILD@/generic')
            command.append(value)
        if stage['name'] != 'exploratory480-link':
            command.insert(1, '-I' + str(prepared))
        commands.append({'stage':stage['name'].replace('exploratory480','generic'), 'command':command,
                         'cap_s':300 if stage['name']=='exploratory480-reactor' else stage['cap_s']})
    if len(commands)!=3:
        raise ValueError('exact-three-stage-recipe')
    recipe = {
        'schema':'basalt-generic-owned-context-build-recipe-v1','ready':False,
        'status':'source-only-no-compile-or-runtime-qualification',
        'parent_plan':{'path':str(PLAN),'sha256':PLAN_SHA},
        'source_proof':{'path':str(prepared/'source-proof.json'),'sha256':hashlib.sha256(proof_raw).hexdigest()},
        'commands':commands,
        'reuse_estimator':plan['reuse_estimator'],'reuse_bridges':plan['reuse_bridges'],
        'required_original_closure':plan['original_header_closure'],
        'required_parent_inputs':{'known_sha256':plan['known_sha256'],'sources':plan['sources'],'tool_realpaths':plan['tool_realpaths']},
        'new_estimator_compiles':0,'new_bridge_compiles':0,'new_wrapper_compiles':1,
        'mandatory_before_execution':[
            'caller-pinned recipe and complete input/source/tool/reuse dep-command/object hash guards',
            'fresh resource admission; owned-group supervisor and existing 15GiB/OOM/disk watchdog',
            'full actual -M/-MD header closure admission including new generic header; no broad exclusions',
            'fresh external @BUILD@ directory; retain every failure and actual child cleanup',
            'original baseline exact link; actual compiled closure review separate from source derivation',
            'do not populate privileged runtime registry until actual lifecycle/negative and numerical parity qualification',
        ],
        'runtime_required_later':[
            'old artifact rejects extra manifest and generic loader rejects missing creation context',
            'two distinct immutable actual calibration/config contexts; compare source-owned creation/residual/certificate context',
            'matched public contexts: exact original numeric parity, complete certificates, empty/gap/stale/clock/scope negatives',
            'fresh module for every profile/owner restart; lifetime retirement and no old registration reuse',
        ],
        'registry_entries_admitted':0, 'native_qualified':False, 'physical_accuracy':None,
    }
    with args.output.open('x') as file:
        file.write(json.dumps(recipe,indent=2)+'\n')


if __name__ == '__main__':
    main()
