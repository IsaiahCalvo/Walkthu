"""MIT. Metadata-only admission seal; never executes data/modules or grants CPU permission."""
from pathlib import Path
import argparse,hashlib,json
H=Path(__file__).resolve().parent
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def pin(p):p=Path(p).absolute();return{'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':sha(p)}
def main():
 c=argparse.ArgumentParser();c.add_argument('action',choices=['runtime','post']);c.add_argument('--controls');c.add_argument('--prepare');c.add_argument('--runtime');a=c.parse_args();want=sha(H/'plan.json');p=json.loads((H/'plan.json').read_text());r={'schema':'longer20Hz-'+a.action+'-prospective-admission/v1','sourcePlanSha256':want,'requiresFreshRootRuntimeRelease':True,'runtimeStillUnexecuted':a.action=='runtime','pins':[]}
 def prior(file,action):
  spec=pin(file);v=json.loads(Path(file).read_text());assert v['action']==action and v['status']=='passed'and v['planSha256']==want and v['remainingOwned']==[];r['pins'].append(spec);return spec,v
 if a.action=='runtime':
  r['controlsReceipt'],_=prior(a.controls,'controls');r['prepareReceipt'],v=prior(a.prepare,'prepare');r['postBundle']=v['preparedPost']['bundle'];r['pins'].append(r['postBundle']);r['expectedTransactions']=906;r['wholeSeconds']=900;r['childSeconds']=870
 else:
  r['runtimeReceipt'],v=prior(a.runtime,'runtime');d=Path(a.runtime).parent;r['runtimeSeal']=pin(d/'runtime-seal.json');r['pins'].append(r['runtimeSeal']);seal=json.loads((d/'runtime-seal.json').read_text());assert seal['planSha256']==want
  r['pins'].append(seal['summary'])
  for c in seal['cases'].values():r['pins'] += [c['rows'],c['trace']]
  admission=json.loads(Path(v['runtimeAdmissionPath']).read_text());r['postBundle']=admission['postBundle'];r['pins'].append(r['postBundle']);r['wholeSeconds']=180;r['childSeconds']=150
 for x in r['pins']:assert pin(x['path'])['sha256']==x['sha256']
 out=H/(a.action+'-admission.json');out.write_text(json.dumps(r,indent=2)+'\n');print(json.dumps({'admission':str(out),'sha256':sha(out),'requiresSeparateRootCPUGrant':True}))
if __name__=='__main__':main()
