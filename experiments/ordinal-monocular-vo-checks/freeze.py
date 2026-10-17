# SPDX-License-Identifier: MIT
"""Only source/metadata pin bookkeeping; no module/control/SDK/data execution."""
import hashlib, json
from pathlib import Path
H = Path(__file__).resolve().parent
ROOT = Path('/workspace/scratch/indoor-runtime')
ALGORITHM = H.parent/'ordinal-monocular-vo'

def pin(p):
    p = Path(p); b = p.read_bytes()
    return {'bytes': len(b), 'realpath': str(p.resolve()), 'sha256': hashlib.sha256(b).hexdigest()}

def main():
    target = H/'plan.json'
    if target.exists(): raise ValueError('immutable-first-plan-already-exists')
    historical = ROOT/'experiments/native-basalt-carry-heading-qualification-v1/plan.json'
    prior = json.loads(historical.read_bytes())
    node = '/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node'
    python = '/opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python'
    owner = str(ROOT/'experiments/learned-revisit-ambiguity-support/execution-watchdog-v4/run_actual.py')
    pins = {node: prior['pins'][node], python: prior['pins'][python]}
    for path in [*ALGORITHM.rglob('*'), *H.iterdir(), Path(owner), Path('/usr/bin/ps'), historical]:
        if path.is_file() and path != target: pins[str(path)] = pin(path)
    if pins[owner]['sha256'] != '32f031f6c13aa05fae0b1ae6c2b9f53e9c1b1a8dc34a7f9a91bbbf5cf81107d8': raise ValueError('exact-heading-v4-owner-required')
    plan = {'schema': 'walkthu-ordinal-monocular-owned-controls/v1', 'released': False,
            'algorithm_commit': 'c3884b55253b1a87c023a673f0aed147fe376683', 'algorithm_numerics_modified': False,
            'expected_controls': 37, 'actual_controls_executed': 0,
            'python': python, 'node': node, 'owner': owner, 'ps': '/usr/bin/ps', 'pins': pins,
            'cwd': str(H.parent.parent), 'output': '/workspace/scratch/ordinal-monocular-vo-external/controls-v1',
            'command': [node, '--max-old-space-size=128', '--max-semi-space-size=16', '--test', '--test-concurrency=1',
                        str(ALGORITHM/'contract.test.mjs'), str(ALGORITHM/'initializer.test.mjs')],
            'CPU': 1, 'whole_cap_s': 60, 'execution_cap_s': 50, 'budgets_s': [50,4,4,2],
            'own_growth_forecast_bytes': 256*1024**2, 'own_RSS_coverage': 'UNKNOWN;forecast-not-quota',
            'shared_conservative_cap_bytes': 15*1024**3, 'sample_interval_s': .5,
            'output_cap_bytes': 16*1024**2, 'individual_file_cap_bytes': 8*1024**2,
            'tmp_reserve_bytes': 512*1024**2, 'source_reserve_bytes': 128*1024**2,
            'actual_owner_output_reserve_bytes': 160*1024**2, 'actual_owner_output_admission_bytes': 352*1024**2,
            'prospective_output_admission_bytes': (512+16)*1024**2,
            'large_tool_pins': 'copied unchanged from exact pinned historical heading plan; fresh body verification occurs inside bounded worker before AND after controls',
            'ps_runtime_DSO_closure': 'UNKNOWN; pinned cached OS executable, no Android/runtime identity claim',
            'required_actual_evidence': ['actual outer tool exit0 and Bash whole time below60; not worker self-assertion',
                'matching owner receipt+terminal hashes, actual37 unskipped TAP methods and inner exit0',
                'source/tool pre/post holds and all observed actual child/groups/adopted absence',
                'actual final caller resource/OOM/disk/output sample and entry PID absence',
                'positive algorithm failures preserved; no tests/controls rerun without a new lease'],
            'camera_data_OpenCV_Basalt_SDK_compiler_app_mount': False}
    target.write_text(json.dumps(plan,indent=2)+'\n')
    print(json.dumps({'plan_sha256':pin(target)['sha256'],'pin_count':len(pins),'no_module_or_controls_executed':True}))

if __name__ == '__main__': main()
