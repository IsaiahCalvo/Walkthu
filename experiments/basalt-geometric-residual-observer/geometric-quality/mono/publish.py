"""MIT. Publish saved scalar aggregates, exact metadata/logs and opaque file hashes."""
import hashlib
import json
from pathlib import Path
import shutil
HERE=Path(__file__).resolve().parent
EXTERNAL=Path('/tmp/walkthu-basalt-geometric-quality-replay-v1')

def sha(path):
    h=hashlib.sha256()
    with Path(path).open('rb') as stream:
        for block in iter(lambda:stream.read(1024*1024),b''):h.update(block)
    return h.hexdigest()

def main():
    receipt=EXTERNAL/'receipt.json';actual=json.loads(receipt.read_bytes())
    if sha(receipt)!='73baed8b54f3ff4934a05c4419e5e9dcf0ee858f1c78d541f265d3a026f1c8f2' or actual['status']!='passed' or actual['emitted_queries']!=2404:raise ValueError('exact terminal metadata required')
    out=HERE/'results/actual';out.mkdir(exist_ok=False)
    shutil.copyfile(receipt,out/'receipt.json')
    terminal={'tool_session':35197,'actual_tool_exit_code':0,'status':'passed','post_primary_publication_wall_s_lower_bound':117.81289594099508,'budget_s':900,'emitted_queries':2404,'missing_queries_upper_bound':0,'no_child_running':True,'final_same_process_tail':'unmeasured','source_at_launch':'e5d32c0'}
    (out/'terminal.json').write_text(json.dumps(terminal,indent=2)+'\n')
    for command in actual['commands']:
        p=EXTERNAL/(command['name']+'.log')
        if sha(p)!=command['log_sha256']:raise ValueError('exact outer log changed')
        shutil.copyfile(p,out/p.name)
    cases=[]
    for case in actual['cases']:
        if case['status']!='passed' or case['emitted_queries']!=601 or case['quality']['queries']!=601:raise ValueError('complete case accounting required')
        for policy in case['quality']['policies']:
            if sum(policy['states'].values())!=601 or sum(policy['reasons'].values())!=601:raise ValueError('policy denominator')
        cases.append({'runtime':case['runtime'],'method':case['method'],'queries':601,
            'unchanged_provider_states':case['case_receipt']['provider_states'],'unchanged_provider_candidates':case['case_receipt']['provider_candidates'],
            'quality':case['quality'],'output_sha256':case['case_receipt']['output_sha256'],'output_bytes':case['case_receipt']['output_bytes']})
    for method in ('basalt-nominal','jsfeat-nominal'):
        pair=[c for c in cases if c['method']==method]
        if pair[0]['quality']!=pair[1]['quality'] or pair[0]['unchanged_provider_states']!=pair[1]['unchanged_provider_states']:raise ValueError('runtime policy or provider mismatch')
        old=actual['comparisons'][method]['wasm_vs_old659']
        if old['exact_pose_pairs']!=601 or old['source_identity_mismatches'] or old['provider_state_mismatches']:raise ValueError('old659 equality differs')
    groups=[]
    for command in actual['commands']:
        group=command['process_group'];members=[]
        for p in Path('/proc').iterdir():
            if not p.name.isdecimal():continue
            try:
                fields=(p/'stat').read_text().rsplit(') ',1)[1].split()
                if int(fields[2])==group:members.append({'pid':int(p.name),'state':fields[0],'start_ticks':fields[19]})
            except (FileNotFoundError,ProcessLookupError):pass
        groups.append({'group':group,'terminal_step_cleanup_complete':command['cleanup_complete'],'current_members_including_zombies':members})
    if any(g['current_members_including_zombies'] for g in groups):raise ValueError('old owned group still present')
    (out/'process-proof.json').write_text(json.dumps({'owned_groups':groups,'global_process_absence_claimed':False},indent=2)+'\n')
    inventory={str(p):{'bytes':p.stat().st_size,'sha256':sha(p)} for p in sorted(EXTERNAL.rglob('*')) if p.is_file()}
    (out/'external-inventory.json').write_text(json.dumps({'files':inventory,'bytes':sum(v['bytes'] for v in inventory.values()),'raw_rows_copied_to_git':False},indent=2)+'\n')
    summary={'schema':'walkthu-geometric-quality-mono-saved-aggregate-v1','status':'completed-fixed-software-comparison','receipt_sha256':sha(receipt),
        'cases':cases,'comparisons':actual['comparisons'],'queries':2404,'source_inputs_unchanged':actual['source_inputs_unchanged'],
        'all_candidates_terminal_before_comparison':actual['all_candidates_terminal_before_comparison'],
        'ground_truth_or_image_rows_read':False,'old659_estimated_output_rows_compared_after_candidates':True,
        'reference_word_in_original_receipt':'reference means ground-truth/label source; saved old659 software estimates were compared',
        'new_frontend_execution':False,'threshold_tuning':False,'native_qualified_positions':0,'physical_accuracy':None,
        'strict_model_is_diagnostic_comparator':True,'post_support_policy_still_requires_unchanged_provider':True,
        'runtime_policy_counts_equal':True,'older_failed_statuses_reclassified':False}
    (out/'summary.json').write_text(json.dumps(summary,indent=2)+'\n')
    return out

if __name__=='__main__':print(main())
