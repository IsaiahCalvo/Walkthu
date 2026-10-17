"""MIT. Source-only explicit resolution variant. No image/NumPy/solver imports."""
import hashlib,json,pathlib
H=pathlib.Path(__file__).resolve().parent;OLD=H.parent
sha=lambda b:hashlib.sha256(b).hexdigest()
SPEC=[(OLD/'producer.test.py',H/'producer.test.py',[('160','320'),('120','240'),('K[2],79.5','K[2],159.5'),('K[5],59.5','K[5],119.5'),('19200','76800')]),(OLD.parent/'iphone-motion-check/camera-observations/local-feature-port.test.js',H/'local-feature-port.test.cjs',[("require('./local-feature-port')","require('./local-feature-port.cjs')"),('160','320'),('120','240')]),(OLD/'producer.py',H/'producer.py',[('160','320'),('120','240')]),(OLD.parent/'iphone-motion-check/camera-observations/local-feature-port.js',H/'local-feature-port.cjs',[("'walkthu-go-local-feature-read/v1'","'walkthu-provided-public-local-feature-read/320x240-v1'"),('m.width !== 160 || m.height !== 120','m.width !== 320 || m.height !== 240')])]
def main():
 proof=[]
 for source,target,changes in SPEC:
  body=source.read_bytes();text=body.decode();edits=[]
  for before,after in changes:
   count=text.count(before);assert count>0 and after not in text,'unambiguous-literal-change';text=text.replace(before,after);edits.append({'before':before,'after':after,'count':count})
  derived=text.encode();target.write_bytes(derived)
  for edit in reversed(edits):assert text.count(edit['after'])==edit['count'];text=text.replace(edit['after'],edit['before'])
  assert text.encode()==body,'reverse-original-byte-exact'
  proof.append({'source':str(source),'source_sha256':sha(body),'derived':target.name,'derived_sha256':sha(derived),'bytes':len(derived),'edits':edits,'reverse_exact':True})
 (H/'derivation.json').write_text(json.dumps({'schema':'ordinal-public-resolution320-source-inverse/v1','files':proof,'original_producer_and_Go_port_unchanged':True,'thresholds_and_tracker_math_changed':False},indent=2,sort_keys=True)+'\n')
if __name__=='__main__':main()
