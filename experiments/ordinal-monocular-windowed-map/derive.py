"""MIT. Opt-in accepted-PnP history; original numerical geometry bodies remain exact."""
import hashlib,json,pathlib,posixpath,re,subprocess
HERE=pathlib.Path(__file__).resolve().parent;REF='41b2fdafe35390f5207e0542fb2627df4419e9a6'
def sha(b):return hashlib.sha256(b).hexdigest()
def read(p):return subprocess.check_output(['git','show',REF+':'+p],cwd=HERE)
def edits():
 return [
 ("protocol: 'walkthu-causal-streaming-camera-map/v1', maxAcceptedFrames: 4096,", "protocol: 'walkthu-causal-streaming-windowed-camera-map/v1', maxAcceptedFrames: 4096,\n  maxAcceptedPoseHistory: 8, earliestSurvivingObservation: true, maximumPendingBatches: 8,"),
 ("let landmarks = null, pending = null, previousAccepted = null, seed = null, scope = null;", "let landmarks = null, pending = null, acceptedHistory = [], seed = null, scope = null;"),
 ("pendingLandmarks: pending?.candidates.length ?? 0, insertedLandmarks: inserted,", "pendingLandmarks: pending?.reduce((n, batch) => n + batch.candidates.length, 0) ?? 0,\n    acceptedPoseHistory: acceptedHistory.length, insertedLandmarks: inserted,"),
 ('pending = null; previousAccepted = null;', 'pending = null; acceptedHistory = [];'),
 ("        if (pending !== null) {\n          verification = checkThirdViewCandidates(pending.ticket, { scope, readOrdinal: current.readOrdinal,\n            model, worldToCamera: pose, observations: current.features });\n          for (const candidate of verification.candidates) {", "        if (pending !== null) {\n          verification = { pendingCandidateCount: 0, unknown: {}, rejected: {} };\n          for (const batch of pending) {\n            const checked = checkThirdViewCandidates(batch.ticket, { scope, readOrdinal: current.readOrdinal,\n              model, worldToCamera: pose, observations: current.features });\n            verification.pendingCandidateCount += checked.pendingCandidateCount;\n            for (const category of ['unknown', 'rejected']) for (const [why, count] of Object.entries(checked[category]))\n              verification[category][why] = (verification[category][why] ?? 0) + count;\n          for (const candidate of checked.candidates) {"),
 ("            added++;\n          }\n        }", "            added++;\n          }\n          }\n        }"),
 ("        let nextPending = null;\n        if (previousAccepted !== null) {\n          const old = new Map(previousAccepted.frame.features.map(p => [p.id, p.point]));\n          const newPairs = current.features.filter(p => !nextLandmarks.has(p.id) && old.has(p.id))\n            .map(p => ({ id: p.id, past: old.get(p.id), current: p.point }));\n          nextPending = prepareThirdViewCandidates({ scope,\n            pastReadOrdinal: previousAccepted.frame.readOrdinal, birthReadOrdinal: current.readOrdinal,\n            pairs: newPairs, model, pastPose: previousAccepted.pose, birthPose: pose });\n        }\n        landmarks = nextLandmarks; pending = nextPending; inserted += added; pruned += removed;\n        previousAccepted = { frame: current, pose }; lastPose = pose; successfulPnP++;", "        const groups = new Map();\n        // Only independently accepted PnP frames enter history. Seed never enters this list.\n        for (const feature of current.features) {\n          if (nextLandmarks.has(feature.id)) continue;\n          for (const past of acceptedHistory) {\n            const observation = past.frame.features.find(p => p.id === feature.id);\n            if (!observation) continue;\n            if (!groups.has(past.frame.requestSequence)) groups.set(past.frame.requestSequence, { past, pairs: [] });\n            groups.get(past.frame.requestSequence).pairs.push({ id: feature.id, past: observation.point, current: feature.point });\n            break; // Deterministic earliest surviving observation, never a geometry-score search.\n          }\n        }\n        const nextPending = [];\n        const birthRejections = {};\n        for (const { past, pairs } of groups.values()) {\n          const batch = prepareThirdViewCandidates({ scope,\n            pastReadOrdinal: past.frame.readOrdinal, birthReadOrdinal: current.readOrdinal,\n            pairs, model, pastPose: past.pose, birthPose: pose });\n          nextPending.push(batch);\n          for (const [why, count] of Object.entries(batch.geometry.rejected)) birthRejections[why] = (birthRejections[why] ?? 0) + count;\n        }\n        const pendingCount = nextPending.reduce((n, batch) => n + batch.candidates.length, 0);\n        if (nextPending.length > 8 || pendingCount > 80) throw Error('windowed-pending-bound');\n        landmarks = nextLandmarks; pending = nextPending; inserted += added; pruned += removed;\n        acceptedHistory.push({ frame: current, pose });\n        if (acceptedHistory.length > 8) acceptedHistory.shift();\n        lastPose = pose; successfulPnP++;"),
 ("createdPending: pending?.candidates.length ?? 0, birthRejections: pending?.geometry.rejected ?? {},", "createdPending: pendingCount, birthRejections, pendingBatches: pending.length,\n            birthHistoryReadOrdinals: [...groups.values()].map(group => group.past.frame.readOrdinal),\n            acceptedHistoryReadOrdinals: acceptedHistory.map(value => value.frame.readOrdinal),"),
 ('export function createStreamingCameraTracker(options) { return createTracker(options); }', 'export function createWindowedCameraTracker(options) { return createTracker(options); }')]
def main():
 queue=['experiments/ordinal-monocular-streaming-tracking/tracker.mjs'];runtime={}
 while queue:
  p=queue.pop()
  if p in runtime:continue
  body=read(p);runtime[p]=body
  for imp in re.findall(r'(?:from\s*|import\s*)[\'\"](\.[^\'\"]+)[\'\"]',body.decode()):queue.append(posixpath.normpath(posixpath.join(posixpath.dirname(p),imp)))
 proof=[]
 for path,body in sorted(runtime.items()):
  text=body.decode();changes=edits() if path.endswith('/ordinal-monocular-streaming-tracking/tracker.mjs') else []
  for before,after in changes:
   if text.count(before)!=1:raise ValueError('single-window-edit:'+before[:80])
   text=text.replace(before,after)
  reverse=text
  for before,after in reversed(changes):reverse=reverse.replace(after,before)
  if reverse.encode()!=body:raise ValueError('exact-window-inverse')
  dst=HERE/'backend'/path.removeprefix('experiments/');dst.parent.mkdir(parents=True,exist_ok=True);dst.write_text(text)
  proof.append({'path':str(dst.relative_to(HERE)),'original_path':path,'original_sha256':sha(body),'derived_sha256':sha(text.encode()),'edits':[{'before':a,'after':b}for a,b in changes],'reverse_exact':True})
 for p in ['experiments/ordinal-monocular-vo/vendor/JSFEAT-LICENSE','experiments/visual-features/vendor/JSFEAT-LICENSE','experiments/visual-features/vendor/OPENCV-LK-NOTICE.txt','experiments/visual-descriptor-recovery/vendor-orb/JSFEAT-LICENSE','experiments/visual-descriptor-recovery/vendor-orb/OPENCV-ORB-NOTICE.txt']:
  dst=HERE/'backend'/p.removeprefix('experiments/');dst.parent.mkdir(parents=True,exist_ok=True);dst.write_bytes(read(p))
 legacy=read('experiments/ordinal-monocular-streaming-tracking/tracker.test.mjs').decode();legacy=legacy.replace("import { createStreamingCameraTracker } from './tracker.mjs';", "import { createWindowedCameraTracker as createStreamingCameraTracker } from './backend/ordinal-monocular-streaming-tracking/tracker.mjs';")
 (HERE/'legacy.test.mjs').write_text(legacy)
 (HERE/'derivation.json').write_text(json.dumps({'schema':'walkthu-opt-in-windowed-map-derivation/v1','source_commit':REF,'runtime_files':len(runtime),'only_tracker_lifecycle_history_and_protocol_changed':True,'geometry_thresholds_changed':False,'entries':proof},indent=2)+'\n')
 print(json.dumps({'runtime_files':len(runtime),'source_only':True}))
if __name__=='__main__':main()
