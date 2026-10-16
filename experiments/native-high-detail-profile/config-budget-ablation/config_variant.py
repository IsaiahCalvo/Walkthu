"""MIT. Byte-reversible single-token controlled configuration ablation."""
import json,re,hashlib
BASE_SHA='3b4d22e20da0f19ada6af656ca29a931f010bd7eb2daf36fbe4b4e9a6b8c2b3d'
def derive_config15(original):
 if hashlib.sha256(original).hexdigest()!=BASE_SHA:raise ValueError('entire-exact-baseline-config3b')
 parsed=json.loads(original)
 if parsed['value0']['config.vio_max_iterations']!=7 or parsed['value0']['config.optical_flow_max_iterations']!=5:raise ValueError('baseline-field-values')
 matches=list(re.finditer(rb'("config\.vio_max_iterations"\s*:\s*)7(?=\s*[,}])',original))
 if len(matches)!=1:raise ValueError('unique-config7-token')
 match=matches[0];at=match.end()-1
 result=original[:at]+b'15'+original[at+1:]
 if result[:at]+b'7'+result[at+2:]!=original:raise ValueError('byte-reverse-proof')
 changed=json.loads(result);changed['value0']['config.vio_max_iterations']=7
 if changed!=parsed:raise ValueError('only-semantic-field-changed')
 return result
