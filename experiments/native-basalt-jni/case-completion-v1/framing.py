"""MIT. Consumer protocol framing; other stdout is retained diagnostics, never ABI evidence."""
import json
PROTOCOL='walkthu-gnu-native-core-consumer/v1'
def frame(text):
 rows=[];diagnostics=[]
 for line in text.splitlines():
  stripped=line.strip()
  if stripped.startswith('{'):
   try:r=json.loads(stripped)
   except ValueError as e:raise ValueError('malformed-JSON-in-consumer-channel')from e
   if type(r)is not dict or r.get('protocol')!=PROTOCOL:raise ValueError('foreign-JSON-protocol')
   rows.append(r)
  else:
   if PROTOCOL in line:raise ValueError('unframed-consumer-protocol')
   diagnostics.append(line)
 actions=['create','creation']+['submit','pump']*8+['close']
 if len(rows)!=21 or [r.get('action')for r in rows]!=[None,*actions,None]:raise ValueError('exact21-protocol-records-and-sequence')
 if 'action'in rows[0]or set(rows[0])!={'protocol','input_derivation','input_case_sha256','expected_frames','physical_accuracy','camera_imu_mapping_qualification'}or type(rows[0]['expected_frames'])is not int or rows[0]['expected_frames']!=8:raise ValueError('exact-input-provenance-record')
 for r in rows[1:-1]:
  if set(r)!={'protocol','action','abi_code','response','Android_executed','native_qualified'}or type(r['abi_code'])is not int or type(r['response'])is not dict or r['Android_executed']is not False or r['native_qualified']is not False:raise ValueError('exact-ABI-record-schema')
 if set(rows[-1])!={'protocol','status','submitted_frames','Android_executed','tracking_qualification','native_qualified'}or rows[-1]['status']!='completed-ABI-calls-only'or type(rows[-1]['submitted_frames'])is not int or rows[-1]['submitted_frames']!=8 or rows[-1]['Android_executed']is not False or rows[-1]['native_qualified']is not False or rows[-1]['tracking_qualification']is not None:raise ValueError('exact-terminal-schema')
 return rows,diagnostics

def controls():
 # Authored parser counterexamples only: never a native/estimator substitute.
 bad=['', 'kernel diagnostic only', '{"protocol":"'+PROTOCOL+'"', json.dumps({'protocol':'foreign'}), 'prefix '+PROTOCOL, '\n'.join(json.dumps({'protocol':PROTOCOL,'action':'submit'})for _ in range(21))]
 for text in bad:
  try:frame(text)
  except ValueError:continue
  raise AssertionError('authored-malformed-framing-accepted')
 return len(bad)
