"""MIT. Seal successful source checks/bundle only. This never grants numerical resources."""
from pathlib import Path
import argparse,json,hashlib
H=Path(__file__).resolve().parent
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def pin(p):p=Path(p).absolute();return{'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':sha(p)}
def main():
 c=argparse.ArgumentParser();c.add_argument('--controls',required=True);c.add_argument('--prepare',required=True);a=c.parse_args();want=sha(H/'plan.json');r={'schema':'longer-carry-prospective-analysis-admission/v1','sourcePlanSha256':want,'requiresRootResourceLease':True,'actualNumericalPost':'HELD-UNEXECUTED','pins':[]}
 for k,action,file in [('controlsReceipt','controls',a.controls),('prepareReceipt','prepare',a.prepare)]:
  v=json.loads(Path(file).read_text());assert v['status']=='passed'and v['action']==action and v['planSha256']==want and v['remainingOwned']==[];r[k]=pin(file);r['pins'].append(r[k])
  if action=='prepare':r['analysisBundle']=v['analysisBundle'];r['pins'].append(v['analysisBundle'])
 for x in r['pins']:assert pin(x['path'])['sha256']==x['sha256']
 (H/'analysis-admission.json').write_text(json.dumps(r,indent=2)+'\n');print(json.dumps({'analysisAdmissionSha256':sha(H/'analysis-admission.json'),'sourcePlanSha256':want,'numericalStillHeld':True}))
if __name__=='__main__':main()
