"""MIT. Same-helper terminal mutations, no runtime or signal operations."""
import ast
import copy
from pathlib import Path
import sys
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parent))
import run_guest
from level1_audit import need


class Controls(unittest.TestCase):
    def test_late_failed_or_changed_terminal_never_promoted(self):
        base=dict(status='terminal-observed',actual_tool_exit=0,actual_whole_s=3990,all_observed_owned_groups_absent=True,source_pre_post_held=True,plan_pre_post_held=True)
        self.assertTrue(run_guest.terminal_pass(base))
        for key,value in [('status','failed-or-unknown'),('actual_whole_s',3990.000001),('actual_whole_s',float('nan')),('actual_tool_exit',False),('source_pre_post_held',False),('plan_pre_post_held',False)]:
            changed=dict(base); changed[key]=value; self.assertFalse(run_guest.terminal_pass(changed))
        # Execute the publisher's actual admission expression, rather than a
        # separately duplicated predicate or the full I/O/publishing main.
        tree=ast.parse(Path(__file__).with_name('publish_level1.py').read_bytes())
        node=next(n for n in ast.walk(tree) if isinstance(n,ast.Expr) and isinstance(n.value,ast.Call)
                  and any(isinstance(a,ast.Constant) and a.value=='actual-independent-root-tool-and-process-observations' for a in n.value.args))
        code=compile(ast.Module(body=[node],type_ignores=[]),'<same-publisher-actual-observation-guard>','exec')
        observed=dict(schema='walkthu-dual-guest-tool-observation/v1',caller_status='terminal-observed',caller_terminal_conditions_passed=True,actual_tool_exit=0,final_owned=[],remaining_groups=[],all_observed_owned_groups_absent=True,source_pre_post_held=True,plan_pre_post_held=True)
        exec(code,{'need':need,'observed':observed})
        for key,value in [('caller_status','failed-or-unknown'),('caller_terminal_conditions_passed',False),('source_pre_post_held',False),('plan_pre_post_held',False)]:
            changed=dict(observed); changed[key]=value
            with self.assertRaises(ValueError): exec(code,{'need':need,'observed':changed})


if __name__=='__main__': unittest.main()
