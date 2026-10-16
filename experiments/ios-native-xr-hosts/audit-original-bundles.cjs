/* Execute pinned upstream methods with authored matrices and a minimal DOM.
 * No device, native build, real camera, network, image, or measured trace is used.
 * Upstream source stays in an external cache; only an export hook is inserted.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const cache = process.argv[2];
if (!cache) throw new Error('Usage: node audit-original-bundles.cjs /absolute/external/cache');
const pins = [
  ['HelloXR', 'hello-polyfill.js', 'ef84b13b8c8245732668a89d0cff5014874b9a9baba1afcfc6eef243afde50c4'],
  ['iQ3Connect XR Viewer', 'iq3-webxr.js', '07aa6706fd597c91147fefd3e77676943563dc320536ee1536a75d00050e35ac'],
];
class Point {
  constructor(x=0,y=0,z=0,w=1) { Object.assign(this,{x,y,z,w}); }
  static fromPoint({x=0,y=0,z=0,w=1}) { return new Point(x,y,z,w); }
}
let checks=0;
const check = (value) => { assert.ok(value); checks++; };
const results=[];
for (const [host,file,sha256] of pins) {
  let source = fs.readFileSync(path.join(cache,file),'utf8');
  check(crypto.createHash('sha256').update(source).digest('hex')===sha256);
  const closure = source.lastIndexOf('})));');
  check(closure>0);
  source = source.slice(0,closure) + '\nglobalThis.auditExports={ARKitDevice,ARWatcher,XRFrame:XRFrame$1,XRSpace,XRReferenceSpace,XRRigidTransform:XRRigidTransform$1,PRIVATE$9,PRIVATE$15,create:create$5};\n' + source.slice(closure);
  const document={body:{style:{},children:[]},documentElement:{style:{}},getElementById:()=>null};
  const context={Event,EventTarget,console,document,navigator:{userAgent:'desktop-source-audit'},window:{getComputedStyle:node=>node.style},performance,DOMException,DOMPointReadOnly:Point,Float32Array,Float64Array,Uint8Array,setTimeout,clearTimeout};
  vm.runInNewContext(source,context,{timeout:1000});
  const e=context.auditExports;
  context.XRRigidTransform=e.XRRigidTransform;
  const device=Object.create(e.ARKitDevice.prototype);
  check(device.isSessionSupported('immersive-ar')===true);
  check(device.isFeatureSupported('local-floor')===true);
  check(device.isFeatureSupported('local')===true);
  check(device.isFeatureSupported('dom-overlay')===true);
  Object.assign(device,{_headModelMatrix:e.create(),_headModelMatrixInverse:e.create(),_deviceProjectionMatrix:e.create(),_baseFrameSet:true,_frameSession:{immersive:true}});
  const matrix=e.create(); matrix[12]=2;
  const initialNative=Float32Array.from(matrix);
  const wrapper={_cameraTransform:matrix,_projectionMatrix:e.create()};
  const watcher={_arKitDevice:device,_arKitWrapper:wrapper};
  const pose=()=>{
    const session={}; session[e.PRIVATE$15]={viewerSpace:new e.XRSpace('viewer'),viewSpaces:[]};
    const frame=new e.XRFrame(device,session,1);
    frame[e.PRIVATE$9].active=true; frame[e.PRIVATE$9].animationFrame=true;
    return frame.getViewerPose(new e.XRReferenceSpace('local',e.create()));
  };
  e.ARWatcher.prototype.handleARKitUpdate.call(watcher,{});
  const first=pose();
  check(Array.from(first.transform.inverse.matrix).every((v,i)=>Math.abs(v-initialNative[i])<1e-6));
  check(first.transform.position.x===-2); // Actual inverse, not camera world transform.
  // Same authored world location, a 90-degree yaw change only.
  matrix[0]=0; matrix[2]=-1; matrix[8]=1; matrix[10]=0;
  e.ARWatcher.prototype.handleARKitUpdate.call(watcher,{});
  const rotated=pose();
  check(Array.from(rotated.transform.inverse.matrix).every((v,i)=>Math.abs(v-matrix[i])<1e-6));
  check(Math.hypot(rotated.transform.position.x-first.transform.position.x,rotated.transform.position.z-first.transform.position.z)>2);
  check(first.emulatedPosition===false && rotated.emulatedPosition===false);
  check(pose().emulatedPosition===false); // Reused matrix still marked nonemulated.
  check(!('predictedDisplayTime' in new e.XRFrame(device,{},1)));
  // Run actual layer DOM mutation: body > app ancestor > viewer overlay.
  const ancestor={style:{display:'block'}};
  const overlay={contains:node=>node===overlay};
  const canvas={style:{},parentNode:null,nextSibling:null};
  const wrapperDiv={style:{},appendChild:()=>{}};
  const gl={canvas,clearColor:()=>{},clear:()=>{},viewport:()=>{}};
  device._sessions=new Map([[1,{immersive:true,baseLayer:null}]]);
  device._wrapperDiv=wrapperDiv; device._domOverlayRoot=overlay;
  document.body.children=[ancestor];
  e.ARKitDevice.prototype.onBaseLayerSet.call(device,1,{context:gl});
  check(ancestor.style.display==='none');
  // Positive containment control: a body overlay contains its immediate children.
  ancestor.style.display='block'; delete ancestor._displayChanged;
  device._sessions=new Map([[2,{immersive:true,baseLayer:null}]]);
  device._domOverlayRoot={contains:node=>node===ancestor};
  e.ARKitDevice.prototype.onBaseLayerSet.call(device,2,{context:gl});
  check(ancestor.style.display==='block');
  results.push({host,bundleHashVerified:true,originalMethodsExecuted:true,cameraWorldTransformInverted:true,stationaryYawChangesReportedPosition:true,localInverseRestoresAuthoredNativeMatrices:true,unchangedMatrixEmulatedFalse:true,nestedOverlayAncestorHidden:true,bodyOverlayControlVisible:true,hardwareQualified:false});
}
console.log(JSON.stringify({evidence:'original-upstream-method-execution-with-authored-inputs',checks,results},null,2));
