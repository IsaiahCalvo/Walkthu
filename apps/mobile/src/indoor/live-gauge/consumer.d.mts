export type LiveGaugeOwner = Readonly<{
  ownerId:string; walkthroughId:string; navigationNonce:string;
  requestId:string; webSessionId:string; ownerEpoch:string;
}>;
type LivePixelGrid = {width:160;height:120} | {width:320;height:240};
export type DeclaredLiveCameraModel = Readonly<LivePixelGrid & {
  protocol:'walkthu-declared-ordinal-camera-model/v1'; id:string;
  K:readonly [number,number,number,number,number,number,number,number,number];
  axes:'software-image-x-right-y-down-z-forward';
  intrinsicsProvenance:'explicit-developer-intrinsics-not-measured';
  distortion:'declared-zero-unmeasured'; physicalCameraAxes:'unknown';
}>;
export type LiveGaugePagePoint = Readonly<{
  documentId:string; assetId:string; pageIndex:number;
  width:number; height:number; xPct:number; yPct:number;
}>;
export type LocalFeatureSource = Readonly<LivePixelGrid & {
  protocol:'walkthu-go-local-feature-source/v1'; epoch:string; imageFrameId:string;
  pixelTransformId:'normalized-texture-uv:160x120:readPixels-bottom-up-to-top-down'|'normalized-texture-uv:320x240:readPixels-bottom-up-to-top-down';
  captureClock:null; nativeFrameId:null; sourceQualified:false;
  availability:'construction-scope-not-camera-readiness';
  processingDeclaration:Readonly<{
    protocol:'walkthu-go-declared-processing-source/v1'; processingImplementationSha256:string;
    authority:'caller-declared-source-not-runtime-attestation';
  }>|null;
}>;
export type LocalFeaturePipeline = Readonly<{localFeatureSource:LocalFeatureSource}>;
export type CameraGauge = Readonly<{
  protocol:'walkthu-conditional-streaming-camera-pose/v1';
  frame:'owned-bootstrap-anchor-software-camera'; scale:'unit-baseline-gauge-not-metres';
  effectiveReadOrdinal:number; effectiveRequestId:string;
  currentFromAnchor:Readonly<{R:readonly number[];t:readonly number[]}>;
  worldFromCurrentCamera:readonly number[]; conditionalGeometryOnly:true;
  captureClock:null; nativeFrameId:null; physicalUp:null; walkingHeadingRad:null; metricScale:null;
}>;
export type LiveGaugeEvent = Readonly<{
  protocol:'walkthu-app-live-camera-gauge/v1'; owner:LiveGaugeOwner;
  state:'off'|'unavailable'|'waiting'|'tracking'|'retired'; reason:string; eventSequence:number;
  kind:'status'|'camera-gauge'|'action'|'withdrawn';
  currentSource:Readonly<Record<string,unknown>>|null;
  cameraGauge:CameraGauge|null;
  conditionalPlan:Readonly<Record<string,unknown>>|null;
  canConfirmCurrent:boolean; actionResult:Readonly<Record<string,unknown>>|null;
  chosenPhysicalLevel:Readonly<{id:string;basis:'explicit-user-physical-level';revision:number}>|null;
  registrationStatus:string; anchorCount:number;
  sourceQualified:false; calibrationQualified:false; hardwareQualified:false;
  captureClock:null; nativeFrameId:null; metricScale:null; positionM:null;
  physicalUp:null; physicalFloorId:null; walkingHeadingRad:null;
}>;
export type LiveGaugeSnapshot = Readonly<Omit<LiveGaugeEvent,'kind'> & {
  closed:boolean; attached:boolean; currentSource:null; cameraGauge:null;
  conditionalPlan:null; canConfirmCurrent:false; actionResult:null;
}>;
export type LiveGaugeConsumer = Readonly<{
  attachPipeline(pipeline:LocalFeaturePipeline):void;
  onLocalFeatures(read:unknown):void;
  setPhysicalLevel(level:string|null):void;
  confirmHere(fix:Readonly<{fixEventId:string;page:LiveGaugePagePoint}>):void;
  resetRegistration():void; close():void; snapshot():LiveGaugeSnapshot;
}>;
export declare const APP_LIVE_GAUGE_PROTOCOL:'walkthu-app-live-camera-gauge/v1';
export declare function createLiveGaugeConsumer(options:Readonly<{
  enabled:boolean; owner:LiveGaugeOwner; getCurrentOwner:()=>unknown;
  model:DeclaredLiveCameraModel|null; onChange:(event:LiveGaugeEvent)=>void;
}>):LiveGaugeConsumer;
