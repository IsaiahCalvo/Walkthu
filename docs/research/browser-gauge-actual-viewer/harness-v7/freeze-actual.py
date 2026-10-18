"""Actual bounded full freeze, no server/browser/package/application execution."""
import argparse,json,time,os,stat,subprocess
from pathlib import Path
from common import pin,verify_sources,load_plan,write_json
p=argparse.ArgumentParser();p.add_argument('--plan',required=True);p.add_argument('--sha256',required=True);p.add_argument('--output',required=True);p.add_argument('--receipt',required=True);a=p.parse_args();start=time.monotonic();v=load_plan(a.plan,a.sha256);root=Path(v['source_root']);target=Path(a.output);assert not target.exists()
verify_sources(v)
chrome=pin(v['chromium_metadata']['path']);assert chrome['sha256']=='22d72b589f908111fa29ff4e61ead8a0601e925177f59c70e2e851c22e9b1886','actual known Chromium body changed'
tools={item['realpath']:item for item in v['tool_pins']};tools[chrome['realpath']]=chrome
playwright_bytes=0;playwright_files=0
for package in ['/workspace/Survey/node_modules/playwright','/workspace/Survey/node_modules/playwright-core']:
 for directory,dirs,files in os.walk(package,followlinks=False):
  for name in dirs:
   assert not (Path(directory)/name).is_symlink(),'unexpected Playwright directory alias'
  for name in files:
   source=Path(directory)/name;assert not source.is_symlink()and stat.S_ISREG(source.stat().st_mode),'unexpected Playwright source alias/type'
   item=pin(source);playwright_bytes+=item['bytes'];playwright_files+=1;assert playwright_bytes<256*1024**2 and playwright_files<8192
   tools[item['realpath']]=item
v['tool_pins']=list(tools.values());v['source_pins'].append(pin(__file__))
v['chromium_metadata']['expected_sha256']=chrome['sha256'];v['chromium_metadata']['actual_byte_sha256']='Actual full body pinned during admitted pre-runtime freeze; runtime source/tool guards also rehash this body before/after.'
v['tool_closure_limit']='Full Node/Python/Chromium executable bodies, all regular Playwright and Playwright-core package bodies, owner/helpers plus full installed copied regular dependency/stat/alias closure pinned. OS/libc/browser ancillary libraries remain trusted environment, not whole-machine attestation.'
h=Path(__file__).resolve().parent
v['expected_product_dirty_lines']=sorted(subprocess.check_output(['git','-c','core.preloadIndex=false','status','--porcelain','--untracked-files=all','--','apps','packages','experiments/visual-features','experiments/native-auxiliary-adapter',str(h.relative_to(root)),':(exclude)'+str(h.relative_to(root))+'/execution-plan*.json'],cwd=root,text=True).rstrip().splitlines())
verify_sources(v);assert time.monotonic()-start<85,'actual freeze work cap'
write_json(target,v)
r={'schema':'walkthu-h7-actual-freeze/v1','passed':True,'inputPlanSha256':a.sha256,'runtimePlan':pin(target),'sourceHead':subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip(),'sourceFiles':len(v['source_pins']),'toolFiles':len(v['tool_pins']),'playwrightFiles':playwright_files,'playwrightBytes':playwright_bytes,'chromium':chrome,'elapsedS':time.monotonic()-start,'fullSourceToolDependencyAliasGuardsHeld':True,'authority':'Full body/stat source/tool/dependency freeze only; no application/Node/browser/Worker executed'}
write_json(a.receipt,r);print(json.dumps(r))
