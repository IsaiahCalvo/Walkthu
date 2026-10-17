"""MIT. Mechanical orchestration-only derivative and exact reverse reconstruction."""
from pathlib import Path
H=Path(__file__).resolve().parent
SUMMARY_OLD="causalPrefix:Object.fromEntries(['source20Hz','authored10Hz'].map(rate=>[rate,{expected:101,status:'not-executed',exact:null}]))"
SUMMARY_NEW="causalPrefix:Object.fromEntries(COMPARISONS.map(([name,,,,,])=>[name,{status:'not-executed',exact:null}]))"
OLD_START=" for(const rate of['source20Hz','authored10Hz'])"
NEW_PREFIX=""" for(const[name,left,right,count,leftCount,rightCount]of COMPARISONS){const a=r.cases.find(c=>c.name===left),b=r.cases.find(c=>c.name===right),external=plan.sealedPrefixes[right];if(a?.completed===leftCount&&(external||b?.completed===rightCount)){const leftFile=path.join(folder,left,'raw.jsonl'),rightFile=external?.path??path.join(folder,right,'raw.jsonl');if(external&&(fs.statSync(rightFile).size!==external.bytes||shaFile(rightFile)!==external.sha256))throw Error('exact-sealed-prefix-before-compare');r.causalPrefix[name]=comparePrefix(leftFile,rightFile,count,leftCount,rightCount);if(external&&shaFile(rightFile)!==external.sha256)throw Error('sealed-prefix-changed');save();}}
"""
def driver():
 original=(H.parent/'run.mjs').read_text();start=original.index(OLD_START);end=original.index(' r.status=',start);oldPrefix=original[start:end]
 changes=[("from'../worker/worker-port.mjs'","from'./worker-port.mjs'"),("from'./client.mjs'","from'../client.mjs'"),("import{logical}from'./profile.mjs';","import{comparePrefix,COMPARISONS}from'./prefix.mjs';"),("from'./retirement.mjs'","from'../retirement.mjs'"),("require('./producer-owner.cjs')","require('../producer-owner.cjs')"),("'../worker/bootstrap.cjs'","'../../worker/bootstrap.cjs'"),("protocol:'high-detail-provided-node-worker-actual/v1'","protocol:'high-detail-longer20Hz-node-worker-actual/v1'"),('expected:610,completed:0,unknown:610','expected:906,completed:0,unknown:906'),(SUMMARY_OLD,SUMMARY_NEW),(oldPrefix,NEW_PREFIX),('r.completed===610','r.completed===906')]
 result=original
 for a,b in changes:
  if result.count(a)!=1:raise ValueError('mechanical-unique-replacement:'+a[:100])
  result=result.replace(a,b)
 reverse=result
 for a,b in reversed(changes):
  if reverse.count(b)!=1:raise ValueError('reverse-unique-replacement:'+b[:100])
  reverse=reverse.replace(b,a)
 if reverse!=original:raise ValueError('driver-reverse-proof')
 return result,changes
def inbox():
 original=(H.parent/'inbox.cjs').read_text();a='32*1024**2';b='128*1024**2'
 if original.count(a)!=1:raise ValueError('inbox-single-storage-delta')
 result=original.replace(a,b)
 if result.replace(b,a)!=original:raise ValueError('inbox-reverse-proof')
 return result
def worker_port():
 original=(H.parent.parent/'worker/worker-port.mjs').read_text();a='this.observations.length>=512';b='this.observations.length>=604'
 if original.count(a)!=1:raise ValueError('single-ownership-metadata-cap-delta')
 result=original.replace(a,b)
 if result.replace(b,a)!=original:raise ValueError('ownership-adapter-reverse-proof')
 return result
if __name__=='__main__':
 (H/'run.mjs').write_text(driver()[0]);(H/'inbox.cjs').write_text(inbox());(H/'worker-port.mjs').write_text(worker_port());print('driver and research-only inbox exact reverse reconstruction')
