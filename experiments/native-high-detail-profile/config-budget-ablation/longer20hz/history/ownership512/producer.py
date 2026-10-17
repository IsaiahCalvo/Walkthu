"""MIT. Private count-only adaptation; exact frozen transform, pairing, ACK and source clocks."""
import hashlib,importlib.util,sys
from pathlib import Path
H=Path(__file__).resolve().parent
ORIGINAL_SHA='ea890b9ef58c3ec88d557bca6cb8421e9a404752d3e1a5f7c3a676299aae737d'
COUNTS={'nominal':601,'prefix101':101,'prefix201':201,'empty':1,'frozen':2}
def adapted():
 p=H.parent/'producer.py'
 if hashlib.sha256(p.read_bytes()).hexdigest()!=ORIGINAL_SHA:raise ValueError('frozen-original-producer')
 spec=importlib.util.spec_from_file_location('_private_exact_longer_producer',p);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
 before=dict(vars(m));m.COUNTS=dict(COUNTS)
 if any(vars(m)[key]is not value for key,value in before.items()if key!='COUNTS')or set(vars(m))!=set(before):raise ValueError('count-only-module-delta')
 return m,before
def main(rate,kind,planfile):
 if rate!='source20Hz'or kind not in COUNTS:raise ValueError('fixed-source20Hz-case')
 m,_=adapted();m.produce(rate,kind,planfile)
if __name__=='__main__':main(*sys.argv[1:])
