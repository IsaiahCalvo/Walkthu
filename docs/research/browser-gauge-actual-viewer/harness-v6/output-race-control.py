"""Deterministic real-I/O control for narrowly owned Chromium temp disappearance."""
import importlib.util,json,resource
from pathlib import Path
resource.setrlimit(resource.RLIMIT_AS,(128*1024**2,128*1024**2))
H=Path(__file__).resolve().parent
root=Path('/tmp/walkthu-browser-gauge-v6-output-race-controls');assert not root.exists();root.mkdir()
def load(name,p):
 s=importlib.util.spec_from_file_location(name,p);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
old=load('old_output_common',H.parent/'harness-v5/common.py');new=load('new_output_common',H/'common.py')
rows=[]
def check(name,module,browser,path,expected):
 scope=root/name;scope.mkdir();(scope/'fixed').write_bytes(b'a'*4096);target=scope/path;target.mkdir(parents=True)
 original=Path.lstat;removed=False
 def race(p,*a,**kw):
  nonlocal removed
  if p==target and not removed:target.rmdir();removed=True
  return original(p,*a,**kw)
 Path.lstat=race
 try:
  try:value=module.output_size(scope,browser_ephemera=browser);actual='counts-fixed-output'if value==4096 else'wrong-count'
  except FileNotFoundError:actual='refuses-ENOENT'
 finally:Path.lstat=original
 assert removed and actual==expected,(name,removed,actual)
 rows.append({'name':name,'actual':actual,'expected':expected,'real_directory_removed_between_enumeration_and_lstat':True})
check('prior-code-genuine-refusal',old,True,Path('tmp/.org.chromium.Chromium.authored'),'refuses-ENOENT')
check('owned-Chromium-temp-skipped',new,True,Path('tmp/.org.chromium.Chromium.authored'),'counts-fixed-output')
check('nonbrowser-output-still-refuses',new,False,Path('tmp/.org.chromium.Chromium.authored'),'refuses-ENOENT')
check('other-temp-still-refuses',new,True,Path('tmp/other-owned-temp'),'refuses-ENOENT')
check('outside-owner-tmp-still-refuses',new,True,Path('other/.org.chromium.Chromium.authored'),'refuses-ENOENT')
v={'schema':'walkthu-owned-Chromium-temp-ENOENT-controls/v1','passed':True,'cases':rows,'scope':'Actual authored empty directories removed in a scoped Path.lstat interception; fixed4096-byte output remains counted. Source/dependency verification is separate and unchanged; no browser/Next claim.'}
(H/'output-race-control-observation.json').write_text(json.dumps(v,indent=2)+'\n');print(json.dumps(v))
