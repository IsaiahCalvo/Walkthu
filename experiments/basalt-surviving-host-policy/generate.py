"""Original MIT. Reversible versioned forks only; never writes existing policy sources."""
from pathlib import Path
import difflib,hashlib,json
HERE=Path(__file__).resolve().parent
BASE=Path('/workspace/scratch/indoor-basalt-geometric-residual-observer')
GEO=BASE/'packages/shared/src/indoor/basalt-geometric-quality.ts'
POLICY=BASE/'experiments/basalt-certified-continuity/policy.ts'
EXPECTED_GEO='fa4878cae69a7e6787f69b19ac6eaae9796fcd461d47de11856486174aabd8bb'
EXPECTED_POLICY='9ac03c89aba289d326fe6a0251831b556a366326053ac9fe192fdd2cb8ee4aad'
def geo_changes():
 return [
  ("from './basalt-provider-state'","from '"+str(BASE/'packages/shared/src/indoor/basalt-provider-state')+"'",1),
  ("from './basalt-geometric-quality-packet'","from '"+str(BASE/'packages/shared/src/indoor/basalt-geometric-quality-packet')+"'",2),
  ('post-full-huber-8-host-3-transitions-v1','post-surviving-host-full-huber-8-host-3-transitions-v2',1),
  ('walkthu-basalt-geometric-quality-v1','walkthu-basalt-surviving-host-quality-v2',2),
  ("      phases[name] = older; counts[name] =",'''      if (policy !== strict) {
        need(!p.keys.some((k: JsonRecord) => ['invalid-key','invalid-host','invalid-calibration','invalid-projection','missing-state','nonfinite-state','nonfinite-residual'].includes(k.status)), 'surviving-policy-domain-or-nonfinite-fault');
        if (name === 'post') {
          const previous = new Map<string, JsonRecord>(packet.pre.keys.map((k: JsonRecord) => [k.camera + ':' + k.id, k]));
          for (const key of p.keys) {
            const pre = previous.get(key.camera + ':' + key.id)!;
            if (pre.associated && key.associated) need(pre.host_source_ns === key.host_source_ns && pre.host_camera === key.host_camera, 'host-lineage-changed-inside-target');
          }
        }
      }
      phases[name] = older; counts[name] =''',1),
  ("    if (phases.pre.size !== phases.post.size || [...phases.pre.keys()].some(k => !phases.post.has(k)))", "    if (policy === strict && (phases.pre.size !== phases.post.size || [...phases.pre.keys()].some(k => !phases.post.has(k))))",1),
  ("    const compatible = new Set<string>(); let excluded = 0;",'''    const removed = [...phases.pre.keys()].filter(k => !phases.post.has(k));
    const gained = [...phases.post.keys()].filter(k => !phases.pre.has(k));
    coverage!.survivingHostAccounting = { policy: support, immutableIncomingKeyAccounting: true,
      preOlderKeys: phases.pre.size, postOlderKeys: phases.post.size,
      survivingOlderKeys: phases.post.size - gained.length,
      removedOlderUnverifiedKeys: removed.length, gainedOlderUnverifiedKeys: gained.length,
      removedResidualsImputed: false, addedAssociationsAdmitted: false };
    const compatible = new Set<string>(); let excluded = 0;''',1),
  ("      const pre = phases.pre.get(id)!;", "      const pre = phases.pre.get(id);\n      if (!pre) { excluded++; continue; }",1),
 ]
def policy_changes():
 return [
  ("from './positive-source'","from '"+str(BASE/'experiments/basalt-certified-continuity/positive-source')+"'",1),
  ("from '../../packages/shared/src/indoor/basalt-geometric-quality'","from './geometric-quality'",1),
  ("from './certificate'","from '"+str(BASE/'experiments/basalt-certified-continuity/certificate')+"'",1),
  ("from '../../packages/shared/src/indoor/basalt-geometric-quality-packet'","from '"+str(BASE/'packages/shared/src/indoor/basalt-geometric-quality-packet')+"'",1),
  ('source-certified-trial-continuity-v1','source-certified-surviving-host-continuity-v2',1),
  ('walkthu-basalt-certified-continuity-consumer-v1','walkthu-basalt-surviving-host-continuity-consumer-v2',1),
 ]
def derive(path,expected,target,changes):
 original=path.read_text();assert hashlib.sha256(original.encode()).hexdigest()==expected
 text=original
 for a,b,n in changes:assert text.count(a)==n,(a,text.count(a),n);text=text.replace(a,b)
 reverse=text
 for a,b,n in reversed(changes):assert reverse.count(b)==n;reverse=reverse.replace(b,a)
 assert reverse==original and path.read_text()==original
 (HERE/target).write_text(text);patch=''.join(difflib.unified_diff(original.splitlines(True),text.splitlines(True),fromfile=str(path),tofile=target,n=0));(HERE/(target+'.patch')).write_text(patch)
 return {'original_path':str(path),'original_sha256':expected,'derived_sha256':hashlib.sha256(text.encode()).hexdigest(),'patch_sha256':hashlib.sha256(patch.encode()).hexdigest(),'reverse_restores_all_original_bytes':True,'old_source_written':False,'replacement_rules':len(changes)}
if __name__=='__main__':
 proof={'schema':'walkthu-surviving-host-reversible-source-v1','geometric':derive(GEO,EXPECTED_GEO,'geometric-quality.ts',geo_changes()),'consumer':derive(POLICY,EXPECTED_POLICY,'policy.ts',policy_changes()),'thresholds_unchanged':{'postMaxPx':1,'continuousIdentities':8,'transitions':3,'positiveVisualCurrent':30,'positiveVisualPersistent':30,'positiveArea':.05,'maximumSourceGapNs':'1000000000'},'oldVerdictsRevived':False};(HERE/'derivation.json').write_text(json.dumps(proof,indent=2)+'\n')
