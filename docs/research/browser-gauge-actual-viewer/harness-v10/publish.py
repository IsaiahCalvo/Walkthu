# Executed by the authenticated v4 owner's separately bounded publisher child.
import base64,hashlib,json,os,sys
from pathlib import Path
v=json.load(sys.stdin);root=Path(v.pop('publication_root'));log=base64.b64decode(v.pop('log_b64'))
plan_bytes=Path(PLAN_PATH).read_bytes()
if hashlib.sha256(plan_bytes).hexdigest()!=PLAN_SHA:raise ValueError('publisher plan drift')
plan=json.loads(plan_bytes)
# Only this bounded stdlib helper is imported; no app/Next/Playwright module.
helper=Path(plan['common']['path']).read_bytes()
if hashlib.sha256(helper).hexdigest()!=plan['common']['sha256']:raise ValueError('publisher helper drift')
ns={'__file__':plan['common']['path']};exec(compile(helper,plan['common']['path'],'exec'),ns)
ns['verify_sources'](plan)
root.mkdir(parents=True,exist_ok=True)
with (root/'inner.log').open('xb') as f:f.write(log);f.flush();os.fsync(f.fileno())
v['inner_receipt_verified']=False
if v['job_passed']:
    try:
        t=json.loads(log.decode().strip().splitlines()[-1]);p=Path(t['receipt'])
        if p!=Path(plan['external_root'])/'worker'/'receipt.json':raise ValueError('foreign worker receipt')
        raw=p.read_bytes();r=json.loads(raw)
        if hashlib.sha256(raw).hexdigest()!=t['sha256'] or r['status']!='passed' or r['child_exit']!=0 or r['source_unchanged'] is not True or r['remaining_owned'] or r['browser_passed_cases']!=2:raise ValueError('actual browser worker failure')
        ns['verify'](r['browser_results']);ns['verify'](r['chromium_before'])
        if r['chromium_before']!=r['chromium_after']:raise ValueError('actual browser executable drift')
        v.update(inner_receipt_verified=True,inner_receipt=str(p),inner_receipt_sha256=t['sha256'])
    except BaseException as e:v.update(job_passed=False,inner_receipt_error=type(e).__name__+': '+str(e))
v['status']='evidence-published-final-owner-tail-pending';p=root/'receipt.json'
with p.open('x') as f:json.dump(v,f,sort_keys=True,indent=2);f.write('\n');f.flush();os.fsync(f.fileno())
print(json.dumps({'receipt':str(p),'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'job_passed':v['job_passed'],'inner_receipt_verified':v['inner_receipt_verified']}),flush=True)
