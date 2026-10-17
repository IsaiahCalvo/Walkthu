"""MIT. Freeze source/tools/argv only; never launch a child or control."""
from pathlib import Path
import hashlib,json
HERE=Path(__file__).resolve().parent

def sha(path):
    digest=hashlib.sha256()
    with path.open('rb')as f:
        for block in iter(lambda:f.read(65536),b''):digest.update(block)
    return digest.hexdigest()
def pin(path):
    p=path.resolve();return {'path':str(p),'bytes':p.stat().st_size,'sha256':sha(p)}
def main():
    source_plan=json.loads((HERE/'source-plan.json').read_bytes())
    names=['source-methods','compile-collector','collector','compile-bridge','bridge','bridge-late-bind','bridge-prebind-null','compile-serializer','serializer','compile-journal','journal','journal-write-failure','journal-budget']
    assert len(source_plan['future_control_commands'])==len(names)
    python=str(Path('/opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python3.12').resolve())
    compiler=str(Path('/usr/bin/c++').resolve());commands=[]
    for name,args in zip(names,source_plan['future_control_commands']):
        args=[arg.replace('${FRESH_OUTPUT}','{output}')for arg in args]
        if args[0]=='/usr/bin/c++':args[0]=compiler
        if args[0].endswith('python3.12'):args[0]=python
        cap=80 if name in ['compile-serializer','compile-journal']else 40 if name.startswith('compile-')else 20 if name=='source-methods'else 15
        commands.append({'name':name,'argv':args,'cap_s':cap,'AS_bytes':536870912 if name.startswith('compile-')else 268435456})
    paths=[p for p in HERE.iterdir()if p.is_file()and p.name not in ['controls-execution.plan.json','publication.source-only.json']]
    paths+=list(Path('/workspace/scratch/basalt-runtime-external/deps/json-extracted/json-3.11.3/include').rglob('*.hpp'))
    paths+=[Path('/tmp/walkthu-basalt-solver-health-external/continuity-prepared-final-v1/sqrt_keypoint_vio.cpp'),Path('/workspace/scratch/indoor-basalt-native-quality/experiments/basalt-accepted-budget-policy/v2/run-replay.py')]
    tools=[Path(python),Path(compiler),Path('/usr/libexec/gcc/x86_64-linux-gnu/14/cc1plus'),Path('/usr/libexec/gcc/x86_64-linux-gnu/14/collect2'),Path('/usr/bin/x86_64-linux-gnu-as'),Path('/usr/bin/x86_64-linux-gnu-ld.bfd')]
    plan={'protocol':'walkthu-retirement-witness-controls-execution-plan/v1','status':'frozen-awaiting-root-lease-no-execution','python':python,'consumer_root':str(HERE),'cpu':0,'phase_caps_s':{c['name']:c['cap_s']for c in commands},'whole_cap_s':240,'work_cap_s':210,'cleanup_cap_s':10,'post_cap_s':20,'outer_timeout_s':250,'outer_kill_after_s':5,'outer_AS_bytes':268435456,'analysis_additional_forecast_bytes':536870912,'concurrent_forecast_bytes':134217728,'forecast_note':'Own summed RSS512MiB monitored;128MiB root metadata estimate, no fullgate/guest/native/compiler reserve. Forecasts are not quota; fresh root lease required. No other heavy job assumed.','pins':[pin(p)for p in sorted(set(p.resolve()for p in paths+tools))],'tool_stat':{str(p.resolve()):{k:getattr(p.stat(),k)for k in ['st_dev','st_ino','st_size','st_mtime_ns']}for p in tools},'commands':commands,'guard':{'conservative':'anon+shmem+kernel+file_dirty+file_writeback','shared_limit_bytes':16106127360,'owned_summed_RSS_limit_bytes':536870912,'poll_s':0.5,'OOM0_and_no_drift':True,'tmp_reserve_bytes':536870912,'overlay_reserve_bytes':134217728,'output_limit_bytes':67108864,'subreaper_required':True,'all_state_owned_group_and_adopted_cleanup':True},'denominator':{'commands':13,'source_methods':9,'collector_authored_assertions':38,'serializer_authored_assertions':7,'bridge_scenarios':3,'journal_scenarios':3,'all_required':True},'forbidden':['estimator','WASM','GT/data','app/JNI/canonical edits','network/downloads'],'completion':'all13 exact commands exit0 within caps; source/tools unchanged; receipt+mandatory terminal hash marker+actual outer exit0+owned0','source_preparation_history':[{'status':'source-freeze-not-control-failure','reason':'initial guessed /usr/lib/gcc path absent; resolved installed cc1plus/collect2 under /usr/libexec/gcc; no subprocess/compiler/control launched'}]}
    target=HERE/'controls-execution.plan.json';target.write_text(json.dumps(plan,indent=2)+'\n')
    print(json.dumps({'plan':str(target),'sha256':sha(target),'pins':len(plan['pins']),'commands':len(commands),'controls_launched':False}))
if __name__=='__main__':main()
