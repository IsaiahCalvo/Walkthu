"""MIT. Validate sealed mixed stdout from an already completed real GNU case. Never reruns the kernel."""
import argparse, hashlib, json, math, os, shlex, signal, sys, time
from pathlib import Path
START = time.monotonic()
BASE = Path('/workspace/scratch/native-basalt-jni-external')

def main():
    a = argparse.ArgumentParser(description=__doc__)
    for name in ('plan', 'plan-sha256', 'admission', 'admission-sha256', 'output'):
        a.add_argument('--' + name, required=True)
    a = a.parse_args(); out = Path(a.output).absolute()
    if out.parent != BASE or out.exists() or any(p.is_symlink() for p in (BASE, *BASE.parents)):
        raise ValueError('fresh-owned-output-required')
    out.mkdir(mode=0o700)
    r = {'schema':'walkthu-native-basalt-bounded-stage/v1', 'status':'pending', 'stage':'gnu-saved-case-protocol-completion', 'memory':[], 'objects_compiled':False, 'estimator_executed':False, 'Android_executed':False, 'native_qualified':False, 'kernel_reruns':0, 'prior_actual_estimator_executed':True}
    plan = None; baseline = None; last = None; work = True
    def sample(force=False):
        nonlocal last
        now = time.monotonic()
        if not force and last is not None and now-last < .5: return
        cg = Path('/sys/fs/cgroup'); stat = dict((k,int(v)) for k,v in map(str.split,(cg/'memory.stat').read_text().splitlines())); events = dict((k,int(v)) for k,v in map(str.split,(cg/'memory.events').read_text().splitlines()))
        m = {'at_s':now-START,'conservative_bytes':sum(stat.get(k,0) for k in ('anon','shmem','kernel','file_dirty','file_writeback')),'current_bytes':int((cg/'memory.current').read_text()),'oom':events.get('oom',0),'oom_kill':events.get('oom_kill',0),'sample_gap_s':None if last is None else now-last}
        last=now; r['memory'].append(m)
        if m['conservative_bytes'] >= 15*1024**3 or baseline and any(m[k]>baseline[k] for k in ('oom','oom_kill')): raise RuntimeError('shared-memory-or-OOM-guard')
        return m
    def bound():
        limit=(plan['work_cap_s'] if work else plan['whole_cap_s']) if plan else 120
        if (plan['prior_charged_wall_s'] if plan else 3.040)+time.monotonic()-START >= limit: raise TimeoutError('inclusive-completion-cap')
        sample()
    def digest(path):
        h=hashlib.sha256()
        with Path(path).open('rb') as f:
            for b in iter(lambda:f.read(1024**2),b''): bound(); h.update(b)
        return h.hexdigest()
    def pin(path):
        p=Path(path); return {'bytes':p.stat().st_size,'sha256':digest(p),'realpath':str(p.resolve())}
    def exact_json(path, sha):
        b=Path(path).read_bytes()
        if hashlib.sha256(b).hexdigest()!=sha: raise ValueError('same-byte-JSON-identity')
        return json.loads(b)
    def disk():
        if sum(p.stat().st_size for p in out.iterdir() if p.is_file())>32*1024**2: raise RuntimeError('output-cap')
        for p,reserve in ((out,128*1024**2),(Path('/tmp'),512*1024**2)):
            v=os.statvfs(p)
            if v.f_bavail*v.f_frsize<reserve: raise RuntimeError('filesystem-reserve')
    def children():
        # No subprocess is launched; inspect direct-child PPIDs without relying on an optional children file.
        own=[]
        for p in Path('/proc').iterdir():
            if not p.name.isdecimal(): continue
            try:
                s=(p/'stat').read_text(); fields=s[s.rfind(')')+2:].split()
                if int(fields[1])==os.getpid(): own.append({'pid':int(p.name),'start_ticks':int(fields[19])})
            except (FileNotFoundError,ProcessLookupError): pass
        return own
    def groups(ids):
        rows=[]
        for pg in ids:
            try: os.killpg(pg,0); absent=False
            except ProcessLookupError: absent=True
            except BaseException as e: rows.append({'pgid':pg,'absent':None,'error':type(e).__name__}); continue
            rows.append({'pgid':pg,'absent':absent})
        return rows
    def save():
        own=time.monotonic()-START; prior=plan['prior_charged_wall_s'] if plan else 3.040
        r.update(completion_elapsed_s_lower_bound=own,prior_charged_wall_s=prior,elapsed_s_lower_bound=prior+own,cumulative_elapsed_s_lower_bound=prior+own)
        (out/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
    def guard(full,stage):
        if digest(a.plan)!=a.plan_sha256: raise ValueError('reviewed-plan-drift')
        for row in plan['license_record']['uapi']:
            alias=Path(row['alias'])
            if not alias.is_symlink() or str(alias.readlink())!=row['link_target'] or str(alias.resolve())!=row['canonical']: raise ValueError('exact-UAPI-alias-drift')
        for mapping in (full['source'],full['candidate_source_tool_platform_closure'],stage['extra_inputs'],plan['fixed_inputs'],plan['measured_header_closure']):
            for path,expected in mapping.items():
                if pin(path)!=expected: raise ValueError('source-tool-header-drift:'+path)
    def dep_paths(path,cwd):
        body=Path(path).read_text().replace('\\\n',' ')
        return sorted({str((Path(v) if Path(v).is_absolute() else Path(cwd)/v).resolve()) for v in shlex.split(body.split(':',1)[1])})
    def signature(argv):
        inc=[];defines={};other=[]
        for v in argv[1:]:
            if v.startswith('-I'):inc.append(str(Path(v[2:]).resolve()))
            elif v.startswith('-D'):
                key,_,value=v[2:].partition('=')
                if key in defines and defines[key]!=value:raise ValueError('conflicting-compiler-definition')
                defines[key]=value
            elif v.startswith(('-std=','-O','-fexceptions','-frtti','-fPIC','-pthread')):other.append(v)
        return {'compiler':str(Path(argv[0]).resolve()),'include_order':inc,'defines':defines,'semantic_flags':sorted(set(other))}
    save()
    try:
        def stop(*_): raise InterruptedError('owned-stop')
        signal.signal(signal.SIGTERM,stop); signal.signal(signal.SIGINT,stop)
        plan=exact_json(a.plan,a.plan_sha256); admission=exact_json(a.admission,a.admission_sha256)
        if admission.get('schema')!='walkthu-native-basalt-execution-admission/v1' or admission.get('released') is not True or admission.get('stage_plan_sha256')!=a.plan_sha256: raise ValueError('exact-root-admission-required')
        full=exact_json(plan['parent_plan']['path'],plan['parent_plan']['sha256']); stage=exact_json(plan['original_stage_plan']['path'],plan['original_stage_plan']['sha256'])
        if str(Path(sys.executable).resolve())!=full['python']: raise ValueError('pinned-interpreter')
        os.sched_setaffinity(0,{0}); r['affinity']=sorted(os.sched_getaffinity(0)); baseline=sample(True)
        growth=admission.get('other_future_growth_bytes')
        if type(growth) is not int or growth<0 or baseline['conservative_bytes']+plan['forecast_additional_bytes']+growth>=15*1024**3: raise RuntimeError('combined-forecast')
        if children(): raise RuntimeError('unexpected-owned-child')
        disk(); guard(full,stage); r['source_pre_guard']=True
        old=exact_json(plan['original_receipt']['path'],plan['original_receipt']['sha256'])
        if old['status']!='failed' or old['error']!=plan['original_error'] or old['plan_sha256']!=plan['original_stage_plan']['sha256'] or old['parent_plan_sha256']!=plan['parent_plan']['sha256'] or old['source_pre_guard'] is not True: raise ValueError('preserved-original-parser-failure')
        if len(old['phases'])!=1 or old['phases'][0]['name']!='consumer' or old['phases'][0]['status']!='passed' or old['phases'][0]['exit_code']!=0 or old['phases'][0]['cleanup']['remaining_owned_children']!=[] or old['phases'][0]['group']['absent'] is not True: raise ValueError('actual-consumer-must-have-completed-exit0')
        if digest(plan['consumer_log'])!=old['phases'][0]['log_sha256']: raise ValueError('actual-sealed-consumer-log')
        scope={'__name__':'saved_actual_consumer_framing'}
        exec(compile(Path(plan['framing_source']).read_bytes(),plan['framing_source'],'exec'),scope)
        r['authored_framing_counterexamples_passed']=scope['controls']()
        rows,diagnostics=scope['frame'](Path(plan['consumer_log']).read_text())
        case=exact_json(plan['case']['path'],plan['case']['sha256'])
        if rows[0]['input_case_sha256']!=plan['case']['sha256'] or rows[0]['input_derivation']!=case['derivation'] or rows[0]['physical_accuracy'] is not None or rows[0]['camera_imu_mapping_qualification'] is not None: raise ValueError('exact-case-input-provenance')
        declaration=case['model']['declaration'];body=Path(declaration['path']).read_bytes()
        if len(body)!=declaration['bytes'] or hashlib.sha256(body).hexdigest()!=declaration['sha256']: raise ValueError('actual-independent-declaration')
        validator={'__name__':'saved_actual_case_validator'}
        exec(compile(Path(plan['validator_source']).read_bytes(),plan['validator_source'],'exec'),validator)
        validation=validator['validate'](rows,case,plan['host_elf']['sha256'],json.loads(body))
        if validation['frames']!=8 or validation['emissions']!=8: raise ValueError('exact-eight-fixed-inputs')
        raw_validation=out/'validation.json';raw_validation.write_text(json.dumps(validation,indent=2)+'\n')
        safe={k:v for k,v in validation.items()if k!='emitted_targets'}
        r.update(status='passed-GNU-case-ABI-only',parent_plan_sha256=plan['parent_plan']['sha256'],plan_sha256=a.plan_sha256,admission_sha256=a.admission_sha256,original_stage_status='failed',original_error=old['error'],original_receipt=plan['original_receipt'],protocol_records=21,unstructured_diagnostic_lines=len(diagnostics),unstructured_diagnostics_sha256=hashlib.sha256(('\n'.join(diagnostics)+'\n').encode()).hexdigest(),raw_consumer_log_sha256=digest(plan['consumer_log']),validation=safe,raw_validation_sha256=digest(raw_validation),original_group_ids=[old['phases'][0]['pid']],no_raw_values_published=True)
        guard(full,stage); r['source_post_guard']=True; disk()
    except BaseException as e: r.update(status='failed',error={'type':type(e).__name__,'reason':str(e)[:800]})
    finally:
        work=False
        try:
            r['final_groups']=groups(r.get('original_group_ids',plan['original_group_ids'] if plan else [])); r['final_cleanup']={'remaining_owned_children':children(),'scope':'this child-free metadata process; original23groups checked independently'}
            if r['final_cleanup']['remaining_owned_children'] or any(g['absent'] is not True for g in r['final_groups']): raise RuntimeError('owned-or-original-group-not-absent')
            bound(); sample(True); disk()
        except BaseException as e: r.update(status='failed',final_guard_error=type(e).__name__)
        save()
    try: bound(); sample(True); disk()
    except BaseException as e: r.update(status='failed',post_publication_guard_error=type(e).__name__); save()
    terminal={'status':r['status'],'receipt_sha256':hashlib.sha256((out/'receipt.json').read_bytes()).hexdigest(),'completion_post_publication_s_lower_bound':time.monotonic()-START,'cumulative_post_publication_s_lower_bound':(plan['prior_charged_wall_s'] if plan else 3.040)+time.monotonic()-START,'actual_exit_required':True,'no_kernel_rerun':True}
    print(json.dumps(terminal),flush=True)
    try: bound(); sample(True)
    except BaseException: return 1
    return 0 if r['status']=='passed-GNU-case-ABI-only' else 1
if __name__=='__main__': raise SystemExit(main())
