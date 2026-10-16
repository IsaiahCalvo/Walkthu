"""Serial new-unit build against exact original math closure, no data input."""
import argparse,hashlib,json,shlex,subprocess,time
from pathlib import Path
from execution import Budget,save_previous
from freeze import verify,source_snapshot
from prepare import HERE,external
from plan import EXTERNAL

sha=lambda path:hashlib.sha256(Path(path).read_bytes()).hexdigest()


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--external',required=True);args=parser.parse_args()
    receipt=HERE/'results/build.json';save_previous(receipt)
    result={'status':'pending','completed':False,'commands':[],'native_qualified_positions':0}
    save=lambda:receipt.write_text(json.dumps(result,indent=2)+'\n')
    save();budget=None
    try:
        root=external(args.external)
        if root!=EXTERNAL:raise ValueError('Dedicated external prefix required')
        budget=Budget(HERE/'results/build-attempts.json',900)
        result.update(attempt_id=budget.id,source_freeze=source_snapshot(),method_sha256=sha(HERE/'method-freeze.json'))
        verify(HERE/'component-freeze.json');verify(HERE/'method-freeze.json')
        plan=json.loads((HERE/'results/build-plan.json').read_text())
        build=root/'build';build.mkdir(exist_ok=True)
        def run(command,label,cap):
            try:record=budget.run(command,HERE/'results'/('build-'+budget.id+'-'+label+'.log'),root,label,cap)
            finally:result['commands']=budget.attempt['commands'];save()
            if record['exit_code']!=0 or record['timed_out']:raise RuntimeError('Build step failed: '+label)
            return record
        # Actual archive/sysroot source verification and compiler version are
        # subprocess-owned and charged against the same900s, not a hidden stage.
        run(['/workspace/scratch/rgbd-odometry-venv/bin/python',HERE/'sdk.py'],'SDK-extraction-verifier',60)
        header_paths=set()
        for job in plan['jobs']:
            if 'preprocess_command'not in job:continue
            run(job['preprocess_command'],'headers-'+job['name'],60)
            dep=build/(job['name']+'.d')
            for path in shlex.split(dep.read_text().replace('\\\n',' ').split(':',1)[1]):
                value=Path(path)
                if not value.is_absolute():value=Path.cwd()/value
                if not value.is_file():raise ValueError('Missing actual compiler dependency')
                header_paths.add(value)
        headers={str(path):sha(path)for path in sorted(header_paths)}
        header_receipt=HERE/'results'/('actual-headers-'+budget.id+'.json')
        header_receipt.write_text(json.dumps({'files_sha256':headers,'actual_preprocessors':8},indent=2)+'\n')
        result.update(actual_header_closure_sha256=sha(header_receipt),actual_header_files=len(headers),actual_header_receipt=str(header_receipt));save()
        for job in plan['jobs']:
            command=job['command']
            if '-o'in command:
                output=Path(command[command.index('-o')+1])
                if not output.resolve().is_relative_to(build.resolve()):raise ValueError('New build output escapes dedicated build')
                output.unlink(missing_ok=True)
            run(command,job['name'],job['cap_s'])
        host=root/('host-'+budget.id)
        run(['node',HERE/'prepare.cjs',host],'actual-host-bundle',30)
        prepared_path=host/'preparation.json';prepared=json.loads(prepared_path.read_text())
        if prepared.get('status')!='completed':raise ValueError('Actual host preparation incomplete')
        verify(HERE/'component-freeze.json');verify(HERE/'method-freeze.json')
        if any(sha(path)!=digest for path,digest in headers.items()):raise ValueError('Compile header closure changed')
        artifacts={}
        for name in ['support-native','reactor.wasm']:
            file=build/name
            if not file.is_file()or file.stat().st_size>64*1024*1024:raise ValueError('Missing/oversized new binary')
            artifacts[name]={'path':str(file),'sha256':sha(file),'bytes':file.stat().st_size}
        for name,file in [('host.js',host/'host.js'),('host-preparation.json',prepared_path)]:
            if not file.is_file()or file.stat().st_size>1024*1024:raise ValueError('Missing/oversized new host artifact')
            artifacts[name]={'path':str(file),'sha256':sha(file),'bytes':file.stat().st_size}
        if artifacts['host.js']['sha256']!=prepared['bundle_sha256']:raise ValueError('Prepared host artifact mismatch')
        result.update(completed=True,status='complete',source_unchanged=True,artifacts=artifacts,
                      other_math_objects_unchanged=True,header_and_class_layout_unchanged=True,
                      actual_header_closure_unchanged=True)
    except Exception as error:
        result.update(completed=False,status='failed',failure_type=type(error).__name__,failure=str(error))
    finally:
        if budget is not None:
            try:
                budget.close(result['status']);result.update(cumulative_wall_s=budget.attempt['cumulative_wall_s'],within_budget=budget.attempt['within_budget'],no_child_running=budget.attempt['no_child_running'])
                if not result['within_budget']:result.update(completed=False,status='failed')
            except Exception as error:
                result.update(completed=False,status='failed',no_child_running=budget.attempt['no_child_running'],within_budget=None,finalization_failure=str(error))
            result.update(budget_ledger=str(budget.path),budget_ledger_sha256=sha(budget.path))
        save()
    print(json.dumps({key:result.get(key)for key in ['status','completed','cumulative_wall_s','within_budget']}))
    return 0 if result['completed']else 1


if __name__=='__main__':raise SystemExit(main())
