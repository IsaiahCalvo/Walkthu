/** Original MIT. Bounded causal preauthority only, with one genuine two-view proposal. */
import {ownStreamingResourcePolicy} from '../../apps/web/src/components/viewer/indoor-tracking/browser-gauge/kernel/ordinal-monocular-streaming-bootstrap/resource-policy.mjs';
import {createStreamingFrameOwner,freeze,STREAMING_OWNER_PROTOCOL} from '../../apps/web/src/components/viewer/indoor-tracking/browser-gauge/kernel/ordinal-monocular-streaming-bootstrap/frame-owner.mjs';
import {solveTwoView,POLICY as TWO_VIEW_POLICY} from '../../apps/web/src/components/viewer/indoor-tracking/browser-gauge/kernel/ordinal-monocular-vo-v2/initializer.mjs';

export const STREAMING_BOOTSTRAP_POLICY=freeze({
  protocol:'walkthu-ordinal-streaming-bootstrap-policy/oldest-middle-v1',ownerProtocol:STREAMING_OWNER_PROTOCOL,
  featureLineageContract:'monotonic-mint/v1',maxAcceptedFrames:4096,maxReceivedCalls:8192,
  anchorWindowAcceptedFrames:64,maxRetainedFrames:64,maxSolverCalls:4095,maxSolverCallsPerCurrent:1,
  anchorSelection:'alternating-oldest-middle-eligible-by-solver-attempt-parity/v1',
  geometryPolicy:TWO_VIEW_POLICY.protocol,automaticReseed:false,
});

function source(frame) {
  return freeze({epoch:frame.epoch,ownerEpoch:frame.ownerEpoch,requestId:frame.requestId,
    requestSequence:frame.requestSequence,readOrdinal:frame.readOrdinal,skippedReadAttempts:frame.skippedReadAttempts,
    imageFrameId:frame.imageFrameId,processingImplementationSha256:frame.processingImplementationSha256,
    pixelTransformId:frame.pixelTransformId,modelKey:frame.modelKey,width:frame.width,height:frame.height,axes:frame.axes,
    receipt:frame.receipt,captureClock:null,rawCaptureTimestampNs:null,nativeFrameId:null,sourceCameraOrdinal:null});
}

export function createStreamingMonocularBootstrap(options, resourcePolicy) {
  const resources=ownStreamingResourcePolicy(resourcePolicy);
  const owner=createStreamingFrameOwner(options,resources);
  let phase='waiting',reason='waiting-for-chronological-source',received=0,accepted=0,solverCalls=0,evicted=0;
  let window=[],lastConsumedSource=null,accepting=false;
  const terminal=()=>phase!=='waiting';
  const base=(current=null)=>({protocol:'walkthu-ordinal-streaming-bootstrap/v1',ownerProtocol:STREAMING_OWNER_PROTOCOL,
    featureLineageContract:'monotonic-mint/v1',phase,reason,receivedCalls:received,acceptedRequests:accepted,
    actualSolverCalls:solverCalls,retainedFrames:window.length,evictedAnchors:evicted,
    consumed:owner.snapshot(),sourceCurrent:current,lastConsumedSource,proposal:null,
    visualMapReady:false,actualSeedConsumptionVerified:false,steadyTrackingQualified:false,
    captureClock:null,rawCaptureTimestampNs:null,nativeFrameId:null,sourceCameraOrdinal:null,
    metricPose:null,positionM:null,metricScale:null,planeRegistration:null,physicalUp:null,walkingHeadingRad:null,
    calibrationQualified:false,nativeQualified:false,hardwareQualified:false});
  function retire(next,why) {if(terminal())return;phase=next;reason=why;window=[];owner.close(why);}
  return Object.freeze({model:owner.model,modelKey:owner.modelKey,
    accept(raw) {
      if(received<resources.maxReceivedCalls)received++;
      else if(!terminal())retire('retired','streaming-call-budget');
      if(accepting){retire('failed','streaming-reentrant-input');return freeze(base());}
      if(terminal())return freeze(base());
      accepting=true;
      let currentSource=null;
      try {
        if(accepted>=resources.maxAcceptedFrames){retire('retired','streaming-frame-budget');return freeze(base());}
        const current=owner.accept(raw);accepted++;currentSource=source(current);lastConsumedSource=currentSource;
        const before=window.length;
        window=window.filter(anchor=>current.requestSequence-anchor.requestSequence<STREAMING_BOOTSTRAP_POLICY.anchorWindowAcceptedFrames);
        evicted+=before-window.length;
        const byId=new Map(current.features.map(p=>[p.id,p.point]));
        let selected=null,pairs=null;
        const eligible=[];
        if(current.features.length>=TWO_VIEW_POLICY.minMatches)for(const anchor of window) {
          const common=anchor.features.filter(p=>byId.has(p.id)).map(p=>({id:p.id,a:p.point,b:byId.get(p.id)}));
          if(common.length>=TWO_VIEW_POLICY.minMatches)eligible.push({anchor,pairs:common});
        }
        if(eligible.length){const choice=solverCalls%2===0?0:Math.floor(eligible.length/2);({anchor:selected,pairs}=eligible[choice]);}
        let result=null;
        if(selected!==null) {
          if(solverCalls>=STREAMING_BOOTSTRAP_POLICY.maxSolverCalls){retire('retired','streaming-solver-budget');return freeze(base(currentSource));}
          solverCalls++;
          // Only actual historical/current source coordinates enter unchanged pure geometry.
          result=solveTwoView(pairs,owner.model,current.readOrdinal+1);
        }
        if(result?.accepted) {
          retire('completed','single-actual-two-view-proposal');
          return freeze({...base(currentSource),checks:result.checks,proposal:{
            kind:'arbitrary-scale-streaming-camera-two-view-seed/v1',ownerProtocol:STREAMING_OWNER_PROTOCOL,
            featureLineageContract:'monotonic-mint/v1',geometryPolicy:TWO_VIEW_POLICY.protocol,
            axes:owner.model.axes,scale:'unit-baseline-gauge-not-metres',modelKey:owner.modelKey,
            anchor:selected,current,...result,requiresActualVOSeedConsumption:true,geometricEvidenceOnly:true,
            metricScale:null,planeRegistration:null}});
        }
        if(current.features.length>=TWO_VIEW_POLICY.minMatches)window.push(current);
        if(window.length>STREAMING_BOOTSTRAP_POLICY.maxRetainedFrames)throw Error('streaming-anchor-bound');
        reason=result?.reason??(current.features.length<TWO_VIEW_POLICY.minMatches?'waiting-for-current-features':'waiting-for-common-chronological-anchor');
        return freeze({...base(currentSource),checks:result?.checks??null,
          attemptedPair:selected?{anchor:source(selected),current:currentSource,commonFeatures:pairs.length}:null});
      } catch(error) {
        retire('failed',error instanceof Error?error.message.slice(0,200):'streaming-unreadable-source-or-geometry');
        return freeze(base(currentSource));
      }finally{accepting=false;}
    },
    close(){if(!terminal())retire('retired','explicit-close');return freeze(base());},
    snapshot(){return freeze(base());},
  });
}
