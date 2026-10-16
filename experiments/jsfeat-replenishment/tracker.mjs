// MIT. Single experimental delta; canonical validation/flow remains unchanged.
import cv from '../visual-features/vendor/jsfeat-selected.cjs';
import {VisualFeatureTracker, VISUAL_FEATURE_CONFIG as c} from '../visual-features/tracker.js';

export function replenish(gray,width,height,retained){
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

export class ReplenishingFeatureTracker extends VisualFeatureTracker{
 accept(frame){
  const result=super.accept(frame);
  this.lastReplenishment={added:0,retained:result.tracks.length,deferredUntilFutureFlow:true};
  if(result.state==='tracked'){
   const retained=this.previous.points;
   const additions=replenish(this.previous.gray,frame.width,frame.height,retained);
   // Current output stays exactly the actual validated flow. New detections are
   // only future flow inputs; the unchanged adapter assigns IDs after validation.
   this.previous.points=[...retained,...additions];
   this.lastReplenishment.added=additions.length;
  }
  return result;
 }
}
