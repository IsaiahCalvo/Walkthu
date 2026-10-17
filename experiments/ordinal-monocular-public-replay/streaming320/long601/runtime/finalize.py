"""MIT. Bind genuine completed source7 to the held905 draft; never read PNG/row bodies."""
import hashlib
import json
from pathlib import Path

H=Path(__file__).resolve().parents[1]
R=H/'runtime'
DRAFT='ca36b6cb2ddc0ff8f7f0197bd564d36494465270e6f56d25a0d8332b632fc228'
CONTROL='acb9bd57770b16130295ed986266c15f450e9092de603b5f76a5ba7cdcc8a1f8'
PROOF='11668ba09977dea3a28217ed3f81f38812c83989eb812b1abd59506ff835e919'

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
    raw=(R/'plan.json').read_bytes();assert sha(raw)==DRAFT
    runtime=json.loads(raw)
    control_raw=(H/'source-controls-plan.json').read_bytes();assert sha(control_raw)==CONTROL
    controls=json.loads(control_raw)
    proof_path=H/'results/source-controls-v1/completed-proof.json'
    proof_raw=proof_path.read_bytes();assert sha(proof_raw)==PROOF
    proof=json.loads(proof_raw)
    assert proof['schema']=='provided-streaming320-long601-source7-completed/v1'
    assert proof['status']=='passed' and proof['actual_tool_exit']==0
    assert proof['tests']==proof['pass']==7 and proof['fail']==proof['skip']==0
    assert proof['source_pre_post_final_held'] and proof['remaining_owned']==[]
    assert proof['actual_outer_monotonic_s']<120 and proof['known_outer_identity_and_group_absent']
    receipt=read_pinned(proof['receipt']);caller=read_pinned(proof['caller_result'])
    counts=read_pinned(proof['counts']);post=read_pinned(proof['post_write'])
    assert receipt['source_plan_sha256']==CONTROL and receipt['status']==post['status']=='passed'
    assert receipt['source_pre_post_held'] and receipt['source_final_held'] and receipt['remaining_owned']==[]
    assert all(receipt['group_absence'].values()) and post['observation']['remaining_owned']==[]
    assert all(post['observation']['group_absence'].values())
    assert counts['tests']==counts['pass']==7 and counts['fail']==counts['skip']==0
    assert caller['actual_inner_command_exit']==0 and caller['actual_outer_monotonic_s']==proof['actual_outer_monotonic_s']
    assert caller['outer_group_absent'] and caller['original_outer_identity_absent'] and not caller['pid_reused']
    assert str(caller['outer_identity']['start_ticks'])==proof['known_outer_start_ticks']
    for sample in [receipt['initial_resources'],receipt['final_resources'],post['observation']['resources']]:
        assert all(sample[key]==0 for key in ['oom','oom_kill','oom_group_kill'])
    # Actual source7 body pins stay byte-exact. Large tools reuse sealed SHA metadata here;
    # full tool hashes remain mandatory in the future905 owner's before/post/final guard.
    base=json.loads((H/'plan.json').read_text())
    tool_paths={item['path'] for item in base['tools'].values()}
    for name,item in controls['inputs'].items():
        path=Path(name)
        assert str(path.resolve())==item['realpath'] and path.stat().st_size==item['bytes']
        if name not in tool_paths:
            assert sha(path.read_bytes())==item['sha256'],name
    runtime['new_source7_completed_proof']=pin(proof_path)
    runtime['actual_source7_plan_sha256']=CONTROL
    runtime['original_unrun_runtime_draft_sha256']=DRAFT
    runtime['base_plan_null_source7_field_scope']='immutable historical preparation field only; actual source7 is independently required by this runtime plan and verified before image submission'
    runtime['actual_source7_non_tool_bodies_still_exact']=True
    for path in sorted((H/'results/source-controls-v1').iterdir()):
        if path.is_file():
            item=pin(path);runtime['inputs'][item['path']]={k:item[k] for k in ['realpath','bytes','sha256']}
    item=pin(Path(__file__).resolve())
    runtime['inputs'][item['path']]={k:item[k] for k in ['realpath','bytes','sha256']}
    runtime['inputs']=dict(sorted(runtime['inputs'].items()))
    body=(json.dumps(runtime,indent=2,sort_keys=True)+'\n').encode()
    (R/'plan.json').write_bytes(body)
    print(json.dumps({'runtime_plan_sha256':sha(body),'pins':len(runtime['inputs']),
                      'actual_source7_proof_sha256':PROOF,'transactions':905,
                      'minor_reserve_bytes':runtime['anticipated_minor_reserve_bytes'],
                      'root_execution_lease':None,'provided_data_or_geometry_executed':False}))

if __name__=='__main__':
    main()
