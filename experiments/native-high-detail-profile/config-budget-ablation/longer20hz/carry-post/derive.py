"""MIT. Source-only observer hooks; original event/fix/engine equations reverse exactly."""
from pathlib import Path
import json,hashlib,re,os
H=Path(__file__).resolve().parent
OLD=H.parent/'v2-post/snapshot/experiments/basalt-accepted-budget-policy/v2'
ROOT=Path('/workspace/scratch/indoor-runtime')
def pin(p):p=Path(p);return {'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
def generate(source,target,changes):
 original=source.read_text();text=original;applied=[]
 def change(a,b):
  nonlocal text
  if text.count(a)!=1:raise ValueError('one-exact-source-occurrence:'+a)
  text=text.replace(a,b);applied.append([a,b])
 for match in list(re.finditer(r"from\s*['\"](\.[^'\"]+)['\"]",original)):
  old=match.group(1);new=os.path.relpath((source.parent/old).resolve(),H)
  if not new.startswith('.'):new='./'+new
  change(match.group(0),match.group(0).replace(old,new))
 for a,b in changes:change(a,b)
 reverse=text
 for a,b in reversed(applied):
  if reverse.count(b)!=1:raise ValueError('one-reverse-source-occurrence')
  reverse=reverse.replace(b,a)
 if reverse!=original:raise ValueError('exact-source-reversal')
 target.write_text(text);return {'original':pin(source),'derived':pin(target),'replacements':applied,'exactReverseReconstruction':True}
fixed=generate(OLD/'usability.ts',H/'fixed.ts',[
 ("export function engineSession() {","export function engineSession(onEvent?: import('./observer').CarryHooks['onEvent']) {"),
 ("    return engine.snapshot(at);","    onEvent?.(event as import('/workspace/scratch/indoor-runtime/packages/shared/src/indoor/types').IndoorTrackingEvent, at);\n    return engine.snapshot(at);"),
 ("export function evaluateSchedule(samples: readonly Sample[], schedule: readonly number[]) {","export function evaluateSchedule(samples: readonly Sample[], schedule: readonly number[], hooks: import('./observer').CarryHooks = {}) {"),
 ("  const s = engineSession(), records:","  const s = engineSession(hooks.onEvent), records:"),
 ("    records.push({ index: sample.index, providerState:","    hooks.onQuery?.(sample.index, snapshot, at);\n    records.push({ index: sample.index, providerState:"),
])
ready=generate(OLD/'readiness/evaluator.ts',H/'readiness.ts',[
 ("export function evaluate(samples:readonly Sample[],options:Options){","export function evaluate(samples:readonly Sample[],options:Options,hooks:import('./observer').CarryHooks={}){"),
 ("const d=engine.accept({eventId:","const event={eventId:"),
 ("...body}as IndoorTrackingEvent);assert(d.accepted,d.reason);};","...body}as IndoorTrackingEvent;const d=engine.accept(event);assert(d.accepted,d.reason);hooks.onEvent?.(event,at);};"),
 ("  records.push({index:s.index,sourceStatus:","  hooks.onQuery?.(s.index,snapshot,queryAt);\n  records.push({index:s.index,sourceStatus:"),
])
movement=generate(ROOT/'apps/web/src/components/viewer/indoor-tracking/movement-estimate.ts',H/'movement-estimate.ts',[
 ('import type { IndoorTrackingSnapshot, TranslationDirection } from "@walkthrough/shared";', 'import type { IndoorTrackingSnapshot } from "/workspace/scratch/indoor-runtime/packages/shared/src/indoor/types";\nimport type { TranslationDirection } from "/workspace/scratch/indoor-runtime/packages/shared/src/indoor/translation-direction";'),
])
old_engine=OLD.parent/'engine'
engine=[]
for n in ['engine.ts','types.ts','registration.ts']:
 a=pin(old_engine/n);b=pin(ROOT/'packages/shared/src/indoor'/n)
 if a['sha256']!=b['sha256']:raise ValueError('actual-production-engine-differs-from-sealed-context:'+n)
 engine.append({'sealed':a,'actual':b,'byteIdentical':True})
(H/'derivation.json').write_text(json.dumps({'schema':'carry-post-observer-only-source-derivation/v1','files':[fixed,ready,movement],'productionEngineIdentity':engine,'noEvaluatorOrThresholdEquationChanges':True,'noRowReadOrExecution':True},indent=2)+'\n')
print(json.dumps({'sourceOnlyGenerated':3,'exactReversal':True,'rowsRead':False,'execution':False}))
