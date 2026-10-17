// SPDX-License-Identifier: MIT
// Independent original-Basalt SE2 profile. No JSFeat quality or device-clock claim.
import {createHash} from 'node:crypto';
const hash=b=>createHash('sha256').update(b).digest('hex');
export const FRONTEND_POLICY=Object.freeze({protocol:'walkthu-basalt-se2-to-ordinal/v1',
 moduleSha256:'fd7751a110df17204dc2b1e346b93679c679a2f0770aa9417bf12df2d1f74bd9',
 nativeNumericalParity:'failed-original-criteria',nativeAcquisitionQualified:false,
 correspondences:'original-normalized-patch-SE2-forward-backward',newDetections:'held-until-next-successful-flow',
 geometryFeatureCap:80,overflow:'unavailable-no-truncation',repeatedPixels:'terminal-unknown-no-freshness-authority',
 minCohortRetention:null,perTrackErrorReported:false,metricScale:null});
export function createBasaltFeatureOwner({session,scope,width=320,height=240}){
 if(!session||typeof session.call!=='function'||width!==320||height!==240||!scope||Object.keys(scope).sort().join()!=='clock_epoch,frame_epoch,source_clock')throw Error('explicit-frontend-owner');
 const held=Object.freeze({...scope});let ordinal=0,lastNs=-1n,lastHash=null,rawIds=new Set(),high=-1,retired=false;
 return Object.freeze({
  accept({sourceNs,readOrdinal,pixels}){
   if(retired)throw Error('fresh-basalt-owner-required');
   try{
    if(readOrdinal!==ordinal||!(pixels instanceof Uint8Array)||pixels.length!==width*height||typeof sourceNs!=='string'||!/^(0|[1-9][0-9]{0,18})$/.test(sourceNs)||BigInt(sourceNs)>9223372036854775807n||BigInt(sourceNs)<=lastNs)throw Error('exact-source-frame-clock');
    const pixelsSha256=hash(pixels),base={protocol:FRONTEND_POLICY.protocol,readOrdinal,sourceNs,scope:held,pixelsSha256,policy:FRONTEND_POLICY};
    if(pixelsSha256===lastHash){retired=true;return Object.freeze({...base,state:'unknown',reason:'repeated-pixels-capture-freshness-unknown',features:Object.freeze([]),raw:null,rawFrontendExecuted:false});}
    const raw=session.call({action:'frame',source_ns:sourceNs,ordinal,width,height,bytes:pixels.length,capture_id:'provided-read-'+readOrdinal,...held},pixels);
    if(raw.source_ns!==sourceNs||raw.ordinal!==ordinal||raw.full_affine_state_retained!==true||raw.native_acquisition_qualified!==false||!Array.isArray(raw.affines)||raw.affines.length>512)throw Error('actual-frontend-return-contract');
    const current=new Set(),continued=[];let currentHigh=high;
    for(const [id,a]of raw.affines){
     if(!Number.isSafeInteger(id)||id<0||id>2147483647||current.has(id)||!Array.isArray(a)||a.length!==6||a.some(x=>!Number.isFinite(x))||a[4]<0||a[4]>=width||a[5]<0||a[5]>=height)throw Error('raw-affine-ID-contract');
     if(!rawIds.has(id)&&id<=high)throw Error('raw-ID-resurrection-or-late-mint');
     current.add(id);currentHigh=Math.max(currentHigh,id);
     if(rawIds.has(id))continued.push(Object.freeze({id,point:Object.freeze([a[4],a[5]])}));
    }
    let state=ordinal===0?(current.size?'seeded':'unknown'):'observed',reason=ordinal===0?(current.size?'raw-detections-awaiting-next-flow':'no-raw-detections'):'original-SE2-continued-correspondences';
    if(!continued.length&&ordinal>0){state='unknown';reason='no-continued-SE2-correspondences';}
    if(continued.length>80){state='unknown';reason='geometry-cap-exceeded-no-truncation';retired=true;}
    const features=Object.freeze(retired?[]:continued);
    const result=Object.freeze({...base,state,reason,features,raw,rawFrontendExecuted:true,counts:Object.freeze({rawCurrent:current.size,continued:continued.length,newDetections:current.size-continued.length,rawPrevious:rawIds.size})});
    rawIds=current;high=currentHigh;lastNs=BigInt(sourceNs);lastHash=pixelsSha256;ordinal++;return result;
   }catch(error){retired=true;throw error;}
  },close(){retired=true;},snapshot(){return Object.freeze({ordinal,retired,rawCurrent:rawIds.size,highWater:high,sourceClockQualified:false});}
 });
}
