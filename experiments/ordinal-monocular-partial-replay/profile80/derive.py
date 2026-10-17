# SPDX-License-Identifier: MIT
"""Separately version quota80. Only explicit profile/config/relative imports change."""
from pathlib import Path
import json
H=Path(__file__).resolve().parent
BASE=H.parent
F=BASE.parent/'visual-features'
def replace(source,rules):
 for old,new in rules:
  assert old in source,old
  source=source.replace(old,new)
 return source
TRACKER_RULES=[("from './vendor/","from '../../visual-features/vendor/"),('PartialVisualFeatureTracker','Partial80VisualFeatureTracker'),('visual-feature-individual-frontend-v1','visual-feature-individual-frontend-quota80-v1'),('visual-feature-individual-support-v1','visual-feature-individual-support-quota80-v1'),('fields.futurePoolTarget.value !== 60','fields.futurePoolTarget.value !== 80'),('explicit-partial-future-pool-null-or60-required','explicit-partial-future-pool-null-or80-required'),('this.futurePoolTarget === 60','this.futurePoolTarget === 80'),('this.previous.points.length < 60','this.previous.points.length < 80'),('60 - retained.length','80 - retained.length')]
ADAPTER_RULES=[("from './partial-tracker.js'","from './tracker.js'"),('PartialFeatureObservationAdapter','Partial80FeatureObservationAdapter'),('visual-feature-individual-observations-v1','visual-feature-individual-observations-quota80-v1'),('[null, 60]','[null, 80]')]
PORT_RULES=[('walkthu-provided-public-individual-feature-read/320x240-v1','walkthu-provided-public-individual-feature-read/320x240-quota80-v1'),('visual-feature-individual-observations-v1','visual-feature-individual-observations-quota80-v1'),('visual-feature-individual-support-v1','visual-feature-individual-support-quota80-v1'),('[null, 60]','[null, 80]')]
BINDING_RULES=[('createPartialOrdinalInput','createPartial80OrdinalInput'),('public-room1-partial320-first201-','public-room1-partial80-320-first201-'),('walkthu-provided-public-individual-feature-read/320x240-v1','walkthu-provided-public-individual-feature-read/320x240-quota80-v1'),('visual-feature-individual-support-v1','visual-feature-individual-support-quota80-v1'),('p.futurePoolTarget!==60','p.futurePoolTarget!==80')]
DRIVER_RULES=[('walkthu-partial-pipeline-first201/v1','walkthu-partial80-pipeline-first201/v1'),('walkthu-partial-pipeline-first201-result/v1','walkthu-partial80-pipeline-first201-result/v1'),('PartialVisualFeatureTracker','Partial80VisualFeatureTracker'),('PartialFeatureObservationAdapter','Partial80FeatureObservationAdapter'),('futurePoolTarget: 60','futurePoolTarget: 80'),('createPartialOrdinalInput','createPartial80OrdinalInput'),('public-room1-partial320-first201-','public-room1-partial80-320-first201-')]
def make():
 return {'tracker.js':replace((F/'partial-tracker.js').read_text(),TRACKER_RULES),'feature-observations.js':replace((F/'partial-feature-observations.js').read_text(),ADAPTER_RULES),'local-feature-port.cjs':replace((BASE/'local-feature-port.cjs').read_text(),PORT_RULES),'geometry-binding.mjs':replace((BASE/'geometry-binding.mjs').read_text(),BINDING_RULES),'driver.mjs':replace((BASE/'driver.mjs').read_text(),DRIVER_RULES),'producer.py':(BASE/'producer.py').read_text(),'comparison.mjs':(BASE/'comparison.mjs').read_text()}
def verify():
 for name,body in make().items():assert(H/name).read_text()==body,('profile80-exact-derivation',name)
if __name__=='__main__':
 for name,body in make().items():
  with(H/name).open('x')as f:f.write(body)
 with(H/'derivation.json').open('x')as f:json.dump({'tracker':TRACKER_RULES,'adapter':ADAPTER_RULES,'port':PORT_RULES,'binding':BINDING_RULES,'driver':DRIVER_RULES,'mathematical_gates_changed':False,'producer_changed':False,'initial_seed_and_feature_cap':80},f,indent=2)
