"""MIT. Copy unchanged current engine and mechanically retarget existing public helper imports."""
from pathlib import Path
import hashlib,json,re
H=Path(__file__).resolve().parent;BASE=Path('/workspace/scratch/indoor-runtime');PUBLIC=Path('/tmp/walkthu-original-flow-packaged-replay/experiments/native-high-detail-profile/public-worker/usability/experiments/public-tracking-usability/evaluator.ts')
sha=lambda b:hashlib.sha256(b).hexdigest()
if __name__=='__main__':
 records=[];(H/'engine').mkdir(exist_ok=True)
 for name in ['engine.ts','registration.ts','types.ts']:
  p=BASE/'packages/shared/src/indoor'/name;b=p.read_bytes();(H/'engine'/name).write_bytes(b);records.append({'source':str(p),'target':'engine/'+name,'sha256':sha(b),'byteExact':True})
 source=PUBLIC.read_text();changes=[("'../../packages/shared/src/indoor/engine'","'./engine/engine'",1),("'../../packages/shared/src/indoor/types'","'./engine/types'",1),("type BasaltConditionalCandidate,", "type BasaltConditionalCandidate as StrictCandidate,",1),("from '../basalt-frontend-pipeline/rolling/provider';", "from './strict-provider';\nimport type {BasaltConditionalCandidate as AcceptedCandidate} from './provider';\ntype BasaltConditionalCandidate=StrictCandidate|AcceptedCandidate;",1)]
 target=source
 for a,b,n in changes:assert target.count(a)==n;target=target.replace(a,b)
 for digits in dict.fromkeys(re.findall(r'\b([0-9]+)n\b',target)):
  a=digits+'n';b='BigInt(\"'+digits+'\")';n=target.count(a);changes.append((a,b,n));target=target.replace(a,b)
 rev=target
 for a,b,n in reversed(changes):assert rev.count(b)==n;rev=rev.replace(b,a)
 assert rev==source;(H/'usability.ts').write_text(target)
 (H/'replay-derivation.json').write_text(json.dumps({'protocol':'accepted-budget-existing-engine-port/v1','engineCopies':records,'publicHelper':{'source':str(PUBLIC),'sourceSha256':sha(source.encode()),'targetSha256':sha(target.encode()),'changes':[{'from':a,'to':b,'count':n}for a,b,n in changes],'reverseByteExact':True},'registrationThresholdsChanged':False,'syntheticFixedTapsChanged':False,'rawCoordinatesRead':False},indent=2)+'\n');print(json.dumps({'copiedEngineFiles':3,'helperReverseByteExact':True,'noRowsRead':True}))
