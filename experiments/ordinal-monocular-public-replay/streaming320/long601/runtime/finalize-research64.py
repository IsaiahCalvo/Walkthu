"""MIT. New exact research64 runtime plan; old failed fee plan stays byte-immutable."""
import hashlib
import json
from pathlib import Path

R=Path(__file__).resolve().parent
H=R.parent
FAILED='fee619491dd61d859040ec8764606d07cdcd1a73b3c6a95ace657bb268f8cec8'
CAPPLAN='aa3816021f24e3b3ad61b6465e2241d73c3373a1fbb0eeec69e76ba4856d73aa'
CAPPROOF='ee504ff9886f93e24b62a5fd963765f548d67e43d78a323367108ff6e9d46d22'

def sha(body):
    return hashlib.sha256(body).hexdigest()

def pin(path):
    body=path.read_bytes()
    return {'path':str(path),'realpath':str(path.resolve()),'bytes':len(body),'sha256':sha(body)}

def read_pinned(item):
    path=Path(item['path']);body=path.read_bytes()
    assert str(path.resolve())==item['realpath'] and len(body)==item['bytes'] and sha(body)==item['sha256']
    return json.loads(body)

def main():
    oldraw=(R/'plan.json').read_bytes();assert sha(oldraw)==FAILED
    result=json.loads(oldraw)
    controls_raw=(R/'cap-controls-plan.json').read_bytes();assert sha(controls_raw)==CAPPLAN
    controls=json.loads(controls_raw)
    proof_path=H/'results/cap-controls-v1/completed-proof.json'
    proof_raw=proof_path.read_bytes();assert sha(proof_raw)==CAPPROOF
    proof=json.loads(proof_raw)
    assert proof['schema']=='provided-streaming320-long601-research-cap8-completed/v1'
    assert proof['status']=='passed' and proof['actual_tool_exit']==0
    assert proof['tests']==proof['pass']==8 and proof['fail']==proof['skip']==0
    assert proof['source_pre_post_final_held'] and proof['remaining_owned']==[]
    assert proof['actual_outer_monotonic_s']<120 and proof['known_outer_identity_and_group_absent']
    receipt=read_pinned(proof['receipt']);caller=read_pinned(proof['caller_result'])
    counts=read_pinned(proof['counts']);post=read_pinned(proof['post_write'])
    assert receipt['source_plan_sha256']==CAPPLAN and receipt['status']==post['status']=='passed'
    assert receipt['source_pre_post_held'] and receipt['source_final_held'] and receipt['remaining_owned']==[]
    assert all(receipt['group_absence'].values()) and post['observation']['remaining_owned']==[] and all(post['observation']['group_absence'].values())
    assert counts['tests']==counts['pass']==8 and counts['fail']==counts['skip']==0
    assert caller['actual_inner_command_exit']==0 and caller['actual_outer_monotonic_s']==proof['actual_outer_monotonic_s']
    assert caller['outer_group_absent'] and caller['original_outer_identity_absent'] and not caller['pid_reused']
    for sample in [receipt['initial_resources'],receipt['final_resources'],post['observation']['resources']]:
        assert all(sample[key]==0 for key in ['oom','oom_kill','oom_group_kill'])
    for name,item in controls['inputs'].items():
        path=Path(name)
        assert str(path.resolve())==item['realpath'] and path.stat().st_size==item['bytes']
        assert sha(path.read_bytes())==item['sha256'],name
    fixture=json.loads((R/'cap-fixture905.json').read_text())
    result['research_journal_caps']={'row_bytes':65536,'case_bytes':41943040,'total_bytes':67108864}
    assert all(result[key]==value for key,value in fixture.items())
    result['research_cap_controls_completed_proof']=pin(proof_path)
    result['research_budget_admission_contract']='research905-exact64MiB-output-admission-and-three-OOM-counter/v1'
    result['original_failed_runtime_plan']=pin(R/'plan.json')
    result['command_model_admission_plan_scope']='Unchanged commands.py reads original fee plan only to authenticate unchanged base/model/source7; its invalid generic total-output admission is not execution authority. This new research64 plan independently owns supervisor budget and cap8 proof.'
    result['root_execution_lease']=None
    inputs=result['inputs']
    additions=[R/'plan.json',R/'cap-controls-plan.json',R/'research_cap.py',R/'research-owner.py',
               R/'research-owner-derivation.json',R/'cap-fixture905.json',R/'observe-research64.py',
               R/'RESEARCH64.md',Path(__file__).resolve(),
               H/'results/failed-runtime-output-admission-v1/failure-proof.json']
    additions.extend(p for p in (H/'results/cap-controls-v1').iterdir() if p.is_file())
    for path in additions:
        item=pin(path);inputs[item['path']]={key:item[key] for key in ['realpath','bytes','sha256']}
    result['inputs']=dict(sorted(inputs.items()))
    # Preserve every preexisting source/data pin and every command/model/case/limit value.
    original=json.loads(oldraw)
    assert all(result['inputs'][key]==item for key,item in original['inputs'].items())
    for key in ['commands','base_plan_sha256','fixed_cases','transactions','owned_rss_bytes',
                'physical_estimate_bytes','anticipated_minor_reserve_bytes','whole_cap_s','work_cap_s','output_cap_bytes']:
        assert result[key]==original[key]
    body=(json.dumps(result,indent=2,sort_keys=True)+'\n').encode()
    target=R/'research64-plan.json';assert not target.exists();target.write_bytes(body)
    assert sha((R/'plan.json').read_bytes())==FAILED
    print(json.dumps({'new_runtime_plan_sha256':sha(body),'pins':len(result['inputs']),
                      'all_old1043_pins_exact':True,'old_failed_plan_byte_unchanged':True,
                      'genuine_cap8_proof_sha256':CAPPROOF,'transactions':905,
                      'root_execution_lease':None,'provided_image_bytes_read_decode_or_geometry':False}))

if __name__=='__main__':
    main()
