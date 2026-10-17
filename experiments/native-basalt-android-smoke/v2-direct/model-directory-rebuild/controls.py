#!/usr/bin/env python3
"""Source/guard controls only. UNRUN; never executes a compiler or SDK tool."""
import ast,difflib,hashlib,json,unittest
from pathlib import Path
from bind_candidate import join_tested_sources,complete_API_budget
from build_guards import child_environment,temporary_argv,finish_observed,JAVA_ENV_FLAGS
HERE=Path(__file__).resolve().parent
class Controls(unittest.TestCase):
    def test_late_zero_keeps_actual_terminal(self):
        for elapsed in (150.,150.25,float('nan'),float('inf'),-1):
            phase={'label':'d8','pid':7,'start_ticks':'9','group':7}
            with self.assertRaises(RuntimeError):finish_observed(phase,0,elapsed,150)
            self.assertEqual(phase['exit_code'],0);self.assertEqual(phase['pid'],7);self.assertEqual(phase['start_ticks'],'9');self.assertEqual(phase['status'],'failed')
        phase={'label':'d8'};finish_observed(phase,0,149.999,150);self.assertEqual(phase['status'],'passed')
    def test_nonzero_never_passes(self):
        phase={'label':'d8'}
        with self.assertRaises(RuntimeError):finish_observed(phase,1,1,150)
        self.assertEqual(phase['exit_code'],1);self.assertEqual(phase['status'],'failed')
    def test_workspace_environment_and_exact_argv(self):
        env,removed=child_environment({**{k:'authored-flag'for k in JAVA_ENV_FLAGS},'PATH':'public'},Path('/workspace/owned/tmp'))
        self.assertEqual(removed,sorted(JAVA_ENV_FLAGS));self.assertFalse(set(env)&set(JAVA_ENV_FLAGS))
        for name in ('TMPDIR','TMP','TEMP'):self.assertEqual(env[name],'/workspace/owned/tmp')
        self.assertEqual(temporary_argv(['/jdk/java','Main'],Path('/workspace/owned/tmp')),['/jdk/java','-Djava.io.tmpdir=/workspace/owned/tmp','Main'])
        self.assertEqual(temporary_argv(['/jdk/javac','Main.java'],Path('/workspace/owned/tmp')),['/jdk/javac','-J-Djava.io.tmpdir=/workspace/owned/tmp','Main.java'])
        with self.assertRaises(ValueError):temporary_argv(['/jdk/java','-Djava.io.tmpdir=/tmp'],Path('/workspace/owned/tmp'))
    def test_actual_derivation_is_reversible(self):
        meta=json.loads((HERE/'derivation.json').read_bytes());source=(HERE/'build.py').read_text()
        old=''.join(difflib.restore(meta['reversible_ndiff'],1));new=''.join(difflib.restore(meta['reversible_ndiff'],2))
        self.assertEqual(source,new);self.assertEqual(hashlib.sha256(old.encode()).hexdigest(),meta['original_sha256'])
        self.assertEqual(hashlib.sha256(source.encode()).hexdigest(),meta['candidate_sha256']);ast.parse(source)
    def test_actual_command_source_boundaries_and_new_D8_cap(self):
        tree=ast.parse((HERE/'build.py').read_bytes());main=next(n for n in tree.body if isinstance(n,ast.FunctionDef)and n.name=='main')
        command=next(n for n in ast.walk(main)if isinstance(n,ast.FunctionDef)and n.name=='command')
        launch=next(n for n in ast.walk(command)if isinstance(n,ast.Assign)and isinstance(n.value,ast.Call)and isinstance(n.value.func,ast.Attribute)and n.value.func.attr=='Popen')
        with_=next(n for n in ast.walk(command)if isinstance(n,ast.With)and launch in n.body)
        self.assertEqual(ast.unparse(with_.body[with_.body.index(launch)-1]),'at = time.monotonic()')
        source=ast.unparse(command);self.assertIn('finish_observed(phase, current.returncode, time.monotonic() - at, cap)',source)
        calls=[n for n in ast.walk(main)if isinstance(n,ast.Call)and isinstance(n.func,ast.Name)and n.func.id=='command']
        d8=next(n for n in calls if isinstance(n.args[0],ast.Constant)and n.args[0].value=='d8');self.assertEqual(d8.args[-1].value,150)
        self.assertIn('oom_group_kill',ast.unparse(main))
    def test_every_selected_production_source_joins_actual_API(self):
        names=['ModelDirectory.kt','NativeCalls.kt','NativeBasaltClient.kt','NativeBasaltService.kt','NativeWire.kt']
        items=[{'path':'/module/src/'+name,'realpath':'/module/src/'+name,'bytes':1,'sha256':'a'*64}for name in names]
        tested={p['path']:{k:v for k,v in p.items()if k!='path'}for p in items}
        plan={'source_root':'/module/src','inputs':items}
        self.assertEqual(len(join_tested_sources(plan,tested)),5)
        tested[items[-1]['path']]['sha256']='b'*64
        with self.assertRaises(ValueError):join_tested_sources(plan,tested)
        tested.pop(items[-1]['path'])
        with self.assertRaises(ValueError):join_tested_sources(plan,tested)
    def test_complete_Bash_budget_overrides_short_partial(self):
        partial={'actual_whole_s':1.0}
        actual=complete_API_budget({'actual_Bash_time_p_s':199.86},partial)
        self.assertEqual(actual['complete_Bash_reported_seconds'],199.86)
        self.assertEqual(actual['reported_resolution_seconds'],.01)
        self.assertEqual(actual['legacy_partial_observer_interval_seconds'],1.)
        for late_or_unknown in (360.,360.25,-.01,float('nan'),float('inf'),True,'199.86',None):
            with self.assertRaises(ValueError):complete_API_budget({'actual_Bash_time_p_s':late_or_unknown},partial)
        self.assertEqual(complete_API_budget({'actual_Bash_time_p_s':0},partial)['complete_Bash_reported_seconds'],0)
        self.assertEqual(complete_API_budget({'actual_Bash_time_p_s':359.99},partial)['complete_Bash_reported_seconds'],359.99)
if __name__=='__main__':unittest.main()
