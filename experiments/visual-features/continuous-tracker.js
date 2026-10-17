// MIT. Optional future-only continuity; pinned JSfeat/OpenCV notices remain in vendor/.
import cv from './vendor/jsfeat-selected.cjs';
import { VisualFeatureTracker, VISUAL_FEATURE_CONFIG as c } from './tracker.js';

/** Declare this processing identity separately from acquisition and image coordinates. */
export const CONTINUOUS_FEATURE_PROCESSING = Object.freeze({
  id: 'visual-feature-continuous-quota60-v1',
  qualification: 'software-processing-declaration-not-acquisition-attestation',
  minimumCurrentSupport: 30,
  futurePoolTarget: Math.floor(30 / c.minTrackRatio),
  initialSeedMaximum: c.maxFeatures,
  deferredUntilFutureFlow: true,
});

// Exact existing MIT replenish helper, with local imports for the current Metro root.
function replenish(gray,width,height,retained){
 if(retained.length>=c.maxFeatures)return [];
 // Same pinned detector/cache discipline and deterministic ordering as seeding.
 cv.cache.allocate(30,640*4);
 const image=new cv.matrix_t(width,height,cv.U8_t|cv.C1_t);image.data.set(gray);
 const corners=Array.from({length:width*height},()=>new cv.keypoint_t(0,0,0,0));
 cv.fast_corners.set_threshold(c.fastThreshold);
 const count=cv.fast_corners.detect(image,corners,c.border);
 const ranked=corners.slice(0,count).sort((a,b)=>b.score-a.score||a.y-b.y||a.x-b.x);
 const selected=[];
 for(const point of ranked){
  if([...retained,...selected].every(other=>Math.hypot(point.x-other.x,point.y-other.y)>=c.spacing))selected.push({x:point.x,y:point.y});
  if(retained.length+selected.length>=c.maxFeatures)break;
 }
 return selected;
}

/** Opt in by construction. Canonical validation, current tracks and unknown states stay intact. */
export class ContinuousVisualFeatureTracker extends VisualFeatureTracker {
  accept(frame) {
    const result = super.accept(frame);
    this.lastReplenishment = { added: 0, retained: result.tracks.length,
      futurePoolTarget: CONTINUOUS_FEATURE_PROCESSING.futurePoolTarget, deferredUntilFutureFlow: true };
    if (result.state === 'tracked') {
      const retained = this.previous.points;
      const vacancies = CONTINUOUS_FEATURE_PROCESSING.futurePoolTarget - retained.length;
      if (vacancies > 0) {
        const additions = replenish(this.previous.gray, frame.width, frame.height, retained).slice(0, vacancies);
        this.previous.points = [...retained, ...additions];
        this.lastReplenishment.added = additions.length;
      }
    }
    return result;
  }
  reset() {
    super.reset();
    this.lastReplenishment = { added: 0, retained: 0,
      futurePoolTarget: CONTINUOUS_FEATURE_PROCESSING.futurePoolTarget, deferredUntilFutureFlow: true };
  }
}
