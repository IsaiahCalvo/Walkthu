"""Five source-only checks. AST/check-syntax never executes modules or source images."""
import ast,hashlib,json,os,pathlib,subprocess,sys
R=pathlib.Path(__file__).resolve().parent;H=R.parent;out=pathlib.Path(sys.argv[1]);base=json.loads((H/'plan.json').read_text());sources=[R/'commands.py',R/'owner.py',pathlib.Path(base['producer_path'])]
proof=[]
for path in sources:
 body=path.read_bytes();ast.parse(body,filename=str(path));proof.append({'path':str(path),'sha256':hashlib.sha256(body).hexdigest(),'python_AST_parse':True,'module_executed':False})
# Demonstrate refusal of the exact global-extra-indent failure class, not a passing string mirror.
try:ast.parse('if False:\n pass\nx=1\n y=2\n',filename='authored-global-extra-indent-negative')
except IndentationError:negative=True
else:raise AssertionError('checker-must-reject-global-extra-indent')
node=base['tools']['node']['path'];env={k:v for k,v in os.environ.items()if k not in ['NODE_OPTIONS','NODE_PATH','NODE_REPL_EXTERNAL_MODULE','PYTHONPATH','PYTHONHOME','LD_PRELOAD','LD_AUDIT']};env.update(NODE_DISABLE_COMPILE_CACHE='1',NODE_OPTIONS='--max-old-space-size=96',NODE_COMPILE_CACHE=env['TMPDIR']+'/node-cache',PYTHONDONTWRITEBYTECODE='1')
with(out/'driver-check.stdout').open('xb')as stdout,(out/'driver-check.stderr').open('xb')as stderr:
 child=subprocess.run([node,'--max-old-space-size=96','--check',str(H/'driver.mjs')],env=env,stdout=stdout,stderr=stderr,timeout=10)
if child.returncode!=0:raise ValueError('actual-Node-driver-syntax-check')
result={'schema':'ordinal-public-runtime-entry-syntax/v1','python_entry_AST_checks':proof,'negative_extra_indent_fixture_rejected':negative,'actual_Node_driver_check_exit':child.returncode,'assertion_count':5,'public_images_decoded':False,'modules_or_VO_PnP_executed':False}
body=(json.dumps(result,indent=2,sort_keys=True)+'\n').encode()
with(out/'syntax-proof.json').open('xb')as f:f.write(body);f.flush();os.fsync(f.fileno())
print(json.dumps({'status':'five-source-syntax-checks-passed','sha256':hashlib.sha256(body).hexdigest(),'assertions':5}),flush=True)
