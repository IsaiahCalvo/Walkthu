export type NativeProfile = Readonly<{
 protocol:'native-worker-vio-profile/v1'; declarationId:string;sessionEpoch:string;worldEpoch:string;
 resolution:readonly[number,number];scope:Readonly<{source_clock:string;clock_epoch:string;frame_epoch:string}>;
 cameraScope:Readonly<{sessionEpoch:string;cameraBindingEpoch:string;opticalFrameId:string;opticalEpoch:string}>;
 cameraRestartKey:string; files:Readonly<Record<'calibration.json'|'config.json',string>>;
 registration:Readonly<{epoch:string;accelerometerId:string;gyroscopeId:string}>;
 interpolation:Readonly<{kind:string;maxSourceGapNs:string;maxFirstLaterLagNs:string}>;
 declaration:Readonly<Record<string,unknown>>;cameraPrior:unknown;
 qualification:'unqualified-source';nativeQualified:false;metricPose:null;graphHealth:null;continuityQualified:null;
}>;
export function createNativeProfile(cameraPrior:unknown,declaration:unknown,configText:string):NativeProfile;
