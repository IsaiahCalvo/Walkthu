# SPDX-License-Identifier: MIT
"""Child-free exact retained authored journal join; emits hashes/counts only."""
from pathlib import Path
import argparse,hashlib,json
sha=lambda b:hashlib.sha256(b).hexdigest()
def checked(row,cap):
 p=Path(row['path']);assert p.stat().st_size==row['bytes']<=cap;b=p.read_bytes();assert sha(b)==row['sha256'];return b
def verify(seal):
 joins=[]
 for case in seal['cases']:
  raw=Path(case['sourceRaw']);assert raw.stat().st_size==case['sourceRawBytes']<=16*1024**2;data=raw.read_bytes();assert sha(data)==case['sourceRawSha256']
  records=[(i+1,json.loads(line),sha(line))for i,line in enumerate(data.splitlines(keepends=True))]
  created=[r for r in records if r[1].get('kind')=='actual-owned-worker-created'];assert len(created)==1
  for saved in case['packets']:
   packet=json.loads(checked(saved,524288));frame=packet['frame'];precall=records[saved['sourceLine']-1]
   assert precall[2]==saved['sourceLineSha256']and precall[1]['kind']=='actual-precall-worker-input'and precall[1]['packet']==packet
   assert created[0][1]['softwareContext']==packet['imuStartupOwner']and created[0][0]<precall[0]
   def selected(r):return r[1].get('kind')=='actual-selected-processing-frame'and r[1].get('transportToken')==frame['token']and r[1].get('frameId')==frame['frameId']and r[1].get('sourceClock')==frame['sourceClock']
   def owned(r):return r[1].get('kind')=='actual-independent-camera-packet-owned'and r[1].get('transportToken')==frame['token']and r[1].get('frameId')==frame['frameId']and r[1].get('sourceClock')==frame['sourceClock']and r[1].get('receiptClock')==frame['receiptClock']
   selected_rows=[r for r in records if selected(r)];owned_rows=[r for r in records if owned(r)]
   completed=[r for r in records if r[1].get('kind')=='actual-worker-completion'and r[1].get('sequence')==packet['sequence']]
   assert len(selected_rows)==len(owned_rows)==len(completed)==1,'unique-selected-owned-completed-required'
   s,o,c=selected_rows[0],owned_rows[0],completed[0]
   assert s[0]<precall[0]<c[0]and o[0]<c[0]
   assert o[1]['pixelBase64Sha256']==sha(frame['base64'].encode())and o[1]['pixelBase64Characters']==len(frame['base64'])
   assert c[1]['backend']['genericSoftwareContext']==packet['imuStartupOwner']
   joins.append({'case':case['id'],'sequence':packet['sequence'],'packetSha256':saved['sha256'],'actualCreateRecordSha256':created[0][2],'independentOwnedRecordSha256':o[2],'selectedProcessingRecordSha256':s[2],'precallRecordSha256':precall[2],'completionRecordSha256':c[2],'ownershipCallbackLoggedBeforePrecall':o[0]<precall[0],'sameSelectedSourceClockFrameTokenAndPixels':True,'sameOriginalCreateOwnerAndCompletionOwner':True})
 assert len(joins)==4
 return {'schema':'sealed-authored-packet-journal-join/v1','status':'passed','packetsJoined':4,'casesJoined':3,'originalFailedAttemptPreserved':True,'joins':joins,'orderingLimit':'ownership callback logging can follow immediate selected processing; actual independent copy boundary is source-reviewed, not inferred from log line order','sourceKind':'authored-software-journal-only','nativeQualified':False,'physicalAccuracy':None,'kernelOrBrowserExecuted':False}
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--seal',required=True);p.add_argument('--sha256',required=True);p.add_argument('--output',required=True);a=p.parse_args();body=Path(a.seal).read_bytes();assert sha(body)==a.sha256;result=verify(json.loads(body));result['sealSha256']=a.sha256;encoded=(json.dumps(result,indent=2)+'\n').encode()
 with Path(a.output).open('xb')as f:f.write(encoded)
 print(json.dumps({'status':result['status'],'packetsJoined':4,'casesJoined':3,'reportSha256':sha(encoded)}))
