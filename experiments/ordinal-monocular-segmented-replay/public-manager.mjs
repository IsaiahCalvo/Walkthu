/** MIT. Explicit fresh camera maps after geometric loss; no gauge registration. */
import {createStreamingFrameOwner, owned, freeze} from './canonical-backend/ordinal-monocular-streaming-bootstrap/frame-owner.mjs';
import {createStreamingCameraTracker} from './canonical-backend/ordinal-monocular-streaming-tracking/tracker.mjs';
import {createWindowedCameraTracker} from '../ordinal-monocular-windowed-map/public/backend/ordinal-monocular-streaming-tracking/tracker.mjs';

const OPTION_KEYS=['epoch','ownerEpoch','imageFrameId','processingImplementationSha256','pixelTransformId','model','featureLineageContract'];
export const SEGMENTED_REPLAY_POLICY=Object.freeze({protocol:'walkthu-explicit-segmented-camera-replay/v1',maximumSourceReads:601,
 maximumSegments:601,restartOn:'next-source-read-after-consumed-geometric-lost',retryCurrentRead:false,
 sourceOwnerPersistsAcrossMaps:true,automaticGaugeRegistration:false,physicalLocationQualified:false});
export function createSegmentedReplay(options,profile='windowed') {
 if(!['adjacent','windowed'].includes(profile))throw Error('explicit-replay-profile');
 const supplied=owned(options,OPTION_KEYS),sourceOwner=createStreamingFrameOwner(supplied);
 const safe=freeze({...supplied,model:sourceOwner.model});
 const factory=profile==='adjacent'?createStreamingCameraTracker:createWindowedCameraTracker;
 let tracker=null,generation=-1,sequence=0,lastBoundOrdinal=null,reads=0,closed=false,accepting=false,pendingReset=false;
 let previousLoss=null,segment=null,reason='waiting-for-first-source-read';
 function halt(why){closed=true;reason=why;sourceOwner.close(why);if(tracker)tracker.close();pendingReset=false;}
 const status=()=>freeze({protocol:SEGMENTED_REPLAY_POLICY.protocol,profile,closed,reason,sourceReads:reads,
  segments:generation+1,pendingReset,segment,source:sourceOwner.snapshot(),cameraPose:null,positionM:null,metricScale:null,
  physicalUp:null,walkingHeadingRad:null,floor:null,buildingRegistration:null,segmentRegistration:null});
 return Object.freeze({model:sourceOwner.model,modelKey:sourceOwner.modelKey,
  accept(raw){
   if(closed)return freeze({...status(),state:'retired',originalInput:null,boundInput:null,trackerOutput:null,cameraPose:null});
   if(accepting){halt('segmented-reentrant-input');return freeze({...status(),state:'failed',originalInput:null,boundInput:null,trackerOutput:null,cameraPose:null});}
   accepting=true;
   try{
    if(reads>=SEGMENTED_REPLAY_POLICY.maximumSourceReads)throw Error('segmented-source-read-budget');
    // This owner sees every source read, including loss gaps. Resets never forgive ID/clock faults.
    const originalInput=sourceOwner.accept(raw);reads++;
    if(!tracker||pendingReset){
     if(tracker)tracker.close();
     generation++;if(generation>=SEGMENTED_REPLAY_POLICY.maximumSegments)throw Error('segmented-map-budget');
     const ownerEpoch=generation===0?safe.ownerEpoch:safe.ownerEpoch+':mapsegment:'+generation;
     const mapOptions={...safe,ownerEpoch};
     tracker=factory(mapOptions);sequence=0;lastBoundOrdinal=null;pendingReset=false;
     segment=freeze({generation,ownerEpoch,sourceEpoch:safe.epoch,imageFrameId:safe.imageFrameId,
      startOriginalReadOrdinal:originalInput.readOrdinal,previousLossOriginalReadOrdinal:previousLoss,
      gaugeId:ownerEpoch+':unregistered-camera-gauge',registrationToPrevious:'unknown',buildingRegistration:'unknown'});
    }
    sequence++;
    const boundInput=generation===0?originalInput:freeze({...originalInput,ownerEpoch:segment.ownerEpoch,
     requestId:segment.ownerEpoch+':request:'+sequence,requestSequence:sequence,
     skippedReadAttempts:originalInput.readOrdinal-(lastBoundOrdinal??-1)-1});
    lastBoundOrdinal=originalInput.readOrdinal;
    const trackerOutput=tracker.accept(boundInput);
    if(closed)throw Error('segmented-owner-withdrawn-during-accept');
    if(['failed','retired'].includes(trackerOutput.phase))throw Error('segmented-map-source-failure:'+trackerOutput.reason);
    if(trackerOutput.phase==='lost'){
     previousLoss=originalInput.readOrdinal;pendingReset=true;tracker.close();
    }
    reason=trackerOutput.phase==='lost'?'map-lost-next-read-starts-unregistered-map':trackerOutput.reason;
    const cameraPose=trackerOutput.pose===null?null:freeze({gaugeId:segment.gaugeId,registrationToPrevious:'unknown',
     buildingRegistration:'unknown',effectiveOriginalReadOrdinal:originalInput.readOrdinal,pose:trackerOutput.pose});
    return freeze({...status(),state:trackerOutput.phase,originalInput,boundInput,trackerOutput,cameraPose});
   }catch(error){halt(error instanceof Error?error.message.slice(0,200):'segmented-unreadable-source');
    return freeze({...status(),state:'failed',originalInput:null,boundInput:null,trackerOutput:null,cameraPose:null});
   }finally{accepting=false;}
  },snapshot:status,close(){halt('explicit-segmented-close');return status();},
 });
}
