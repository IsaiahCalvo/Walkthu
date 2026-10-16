"""MIT. Authored complete reprojection template; no public input access."""
import json,sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'experiments/basalt-geometric-residual-observer/geometric-quality'))
from test_qualifier import example
p,c,_,_=example(ids=range(30))
Path(sys.argv[1]).write_text(json.dumps({'packet':p,'context':c,'badPost':example(ids=range(30),post=2)[0]['post']})+'\n')
