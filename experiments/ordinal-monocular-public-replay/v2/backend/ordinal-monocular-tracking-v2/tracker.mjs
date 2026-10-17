/** Original MIT. Fixed-map ordinal camera geometry only; no public verified-seed setter. */
import {createOrdinalFrameOwner,freeze} from '../ordinal-monocular-vo/contract.mjs';
import {createOrdinalMonocularInitializer} from '../ordinal-monocular-vo-v2/initializer.mjs';
import {solveFixedMapPnP} from './pnp.mjs';
import {mat3,transpose,vec3} from './linalg12.mjs';
export const TRACKING_POLICY=freeze({protocol:'walkthu-ordinal-fixed-map-session/v2-rank-preflight',maxAcceptedFrames:128,maxReceivedCalls:1024,
  maximumRotationStepDegrees:10,automaticReseed:false,mapExtension:false,maxLandmarks:80});
function rotationStep(a,b) {
  const relative=mat3(a,transpose(b,3,3));
  return Math.acos(Math.max(-1,Math.min(1,(relative[0]+relative[4]+relative[8]-1)/2)))*180/Math.PI;
}
function worldFromCurrent(pose) {
  const R=transpose(pose.R,3,3),t=vec3(R,pose.t).map(x=>-x);
  return [R[0],R[1],R[2],t[0],R[3],R[4],R[5],t[1],R[6],R[7],R[8],t[2],0,0,0,1];
}
export function createFixedMapOrdinalTracker(options) {
  // Independent lifetime owner continues after bootstrap closes its own owner.
  const all=createOrdinalFrameOwner(options),bootstrap=createOrdinalMonocularInitializer(options);
  let phase='waiting',reason='waiting-for-owned-bootstrap',calls=0,accepted=0,pnpCalls=0,successfulPnP=0;
  let landmarks=null,seed=null,lastPose=null,sourceCurrent=null;
  const base=(currentAccepted=false)=>({protocol:TRACKING_POLICY.protocol,phase,reason,receivedCalls:calls,acceptedRequests:accepted,
    consumed:all.snapshot(),sourceCurrent:currentAccepted ? sourceCurrent : null,lastConsumedSource:sourceCurrent,
    seed,landmarks:landmarks?.size ?? 0,actualPnPCalls:pnpCalls,successfulPnPFrames:successfulPnP,
    pose:null,fixedMap:true,mapExtended:false,steadyTrackingQualified:false,captureClock:null,rawCaptureTimestampNs:null,
    nativeFrameId:null,metricPose:null,positionM:null,physicalUp:null,walkingHeadingRad:null,
    metricScale:null,planeRegistration:null,calibrationQualified:false,hardwareQualified:false,nativeQualified:false});
  const retire=(next,why)=>{phase=next;reason=why;all.close(why);bootstrap.close();};
  return Object.freeze({modelKey:all.modelKey,
    accept(raw) {
      if(calls>=TRACKING_POLICY.maxReceivedCalls) {retire('retired','received-call-budget');return freeze(base());}
      calls++;
      if(['lost','failed','retired'].includes(phase)) return freeze(base());
      let currentAccepted=false;
      try {
        if(accepted>=TRACKING_POLICY.maxAcceptedFrames) {retire('retired','fixed-map-frame-budget');return freeze(base());}
        const current=all.accept(raw);accepted++;currentAccepted=true;
        sourceCurrent=freeze({epoch:current.epoch,ownerEpoch:current.ownerEpoch,requestId:current.requestId,requestSequence:current.requestSequence,
          readOrdinal:current.readOrdinal,modelKey:current.modelKey,imageFrameId:current.imageFrameId,pixelTransformId:current.pixelTransformId,
          processingImplementationSha256:current.processingImplementationSha256,rawCaptureTimestampNs:null,nativeFrameId:null});
        if(landmarks===null) {
          const result=bootstrap.accept(current);reason=result.reason;
          if(result.phase==='failed'||result.phase==='retired') {retire(result.phase,reason);return freeze(base(true));}
          if(!result.proposal) return freeze(base(true));
          const proposal=result.proposal;
          if(proposal.modelKey!==all.modelKey || JSON.stringify(proposal.current)!==JSON.stringify(current) ||
             proposal.kind!=='arbitrary-scale-camera-two-view-seed/v1' || proposal.points.length<24 || proposal.points.length>80) throw Error('internal-owned-seed-conflict');
          const map=new Map();
          for(const p of proposal.points) {
            if(map.has(p.id)) throw Error('internal-duplicate-seed-id');
            map.set(p.id,freeze([...p.positionInAnchorCamera]));
          }
          landmarks=map;lastPose=freeze({R:[...proposal.currentFromAnchor.R],t:[...proposal.currentFromAnchor.t]});
          seed=freeze({protocol:'walkthu-internally-consumed-ordinal-seed/v1',source:'actual-owned-bootstrap-v2',
            anchorReadOrdinal:proposal.anchor.readOrdinal,currentReadOrdinal:proposal.current.readOrdinal,
            currentRequestId:proposal.current.requestId,modelKey:proposal.modelKey,landmarks:map.size,
            scale:'unit-baseline-gauge-not-metres',cameraFrame:'anchor-software-camera'});
          phase='provisional-seed';reason='seed-consumed-awaiting-new-current-PnP';
          return freeze(base(true)); // A seed is not a later-frame tracking result.
        }
        const pairs=current.features.filter(p=>landmarks.has(p.id)).map(p=>({id:p.id,world:landmarks.get(p.id),image:p.point}));
        pnpCalls++;
        const result=solveFixedMapPnP(pairs,all.model,current.readOrdinal+1);
        const counts={currentFeatures:current.features.length,mappedMatches:pairs.length,unmappedFeatures:current.features.length-pairs.length,
          fixedLandmarkDenominator:landmarks.size};
        if(!result.accepted) {retire('lost',result.reason);return freeze({...base(true),counts,checks:result.checks});}
        const step=rotationStep(result.currentFromAnchor.R,lastPose.R);
        if(step>TRACKING_POLICY.maximumRotationStepDegrees) {
          retire('lost','pnp-per-read-rotation-step');return freeze({...base(true),counts,checks:result.checks,rotationStepDegrees:step});
        }
        lastPose=freeze({R:[...result.currentFromAnchor.R],t:[...result.currentFromAnchor.t]});successfulPnP++;
        phase='tracking';reason=result.reason;
        return freeze({...base(true),counts,checks:result.checks,rotationStepDegrees:step,pose:{
          protocol:'walkthu-conditional-ordinal-camera-pose/v1',frame:'anchor-software-camera',
          scale:'unit-baseline-gauge-not-metres',effectiveReadOrdinal:current.readOrdinal,effectiveRequestId:current.requestId,
          currentFromAnchor:lastPose,worldFromCurrentCamera:worldFromCurrent(lastPose),conditionalGeometryOnly:true,
          captureClock:null,nativeFrameId:null,physicalUp:null,walkingHeadingRad:null,metricScale:null}});
      } catch(e) {
        retire('failed',e instanceof Error ? e.message.slice(0,200) : 'fixed-map-unreadable-current');return freeze(base(currentAccepted));
      }
    },
    close() {retire('retired','explicit-close');},
    snapshot() {return freeze(base());},
  });
}
