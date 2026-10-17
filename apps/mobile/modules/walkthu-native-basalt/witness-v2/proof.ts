// SPDX-License-Identifier: MIT
/// <reference path="../crypto-js-sha256.d.ts" />
import SHA256 from 'crypto-js/sha256';
import {copyOwned,object as rawObject,need,integer,clock,digest,strictJson,geometricUtf8Length,text} from '../../../../../packages/shared/src/indoor/basalt-geometric-quality-packet';
type JsonRecord=Record<string,unknown>;
const object=(value:unknown,fields?:string):JsonRecord=>rawObject(value,fields) as JsonRecord;
import type {BasaltGeometricCurrentInput} from '../../../../../experiments/basalt-native-quality/model-quality';
const canonical=(v:unknown):string|undefined=>JSON.stringify(v&&typeof v==='object'?(Array.isArray(v)?v.map((x:unknown)=>JSON.parse(canonical(x) as string) as unknown):Object.fromEntries(Object.keys(v).sort().map(k=>[k,JSON.parse(canonical((v as JsonRecord)[k]) as string) as unknown]))):v);
const same=(a:unknown,b:unknown,why:string)=>need(canonical(a)===canonical(b),why);
function freeze<T>(v:T):T{if(v&&typeof v==='object'){for(const x of Object.values(v))freeze(x);Object.freeze(v);}return v;}
function bytes(value:unknown,cap:number){need(typeof value==='string'&&value.length>0&&geometricUtf8Length(value)<=cap,'bounded-native-witness-UTF8');return value;}
const hash=(value:string)=>digest(SHA256(value).toString());
export type ExpectedFrame=Readonly<{context:unknown;registration:unknown;sourceNs:string;captureId:string;ordinal:number;width:number;height:number;sourceStride:number;ownedPackedGraySha256:string}>;
export type FrontendSnapshot=Readonly<{protocol:'walkthu-owned-native-frontend-snapshot/v2';bodySha256:string;context:JsonRecord;registration:JsonRecord;sourceNs:string;captureId:string;ordinal:number;cameraKeys:readonly(readonly number[])[]}>;
/** Caller must first admit the actual NativeBatchV2 JNI/artifact/source/Service
 * owner and bind ExpectedFrame before submit. This verifies the separate native
 * witness; it never creates native/physical authority from a supplied hash. */
export function ownFrontendWitness(rawEnvelope:unknown,expected:ExpectedFrame):FrontendSnapshot{
 const envelope=object(copyOwned(rawEnvelope),'protocol backend_reply frontend_witness');need(envelope.protocol==='walkthu-native-jni-batch/v2','actual-batch-v2-envelope-required');
 const wrapper=object(envelope.frontend_witness,'body_utf8 sha256'),witnessBodyText=bytes(wrapper.body_utf8,262144);need(hash(witnessBodyText)===digest(wrapper.sha256),'exact-original-witness-byte-hash');
 const w=object(strictJson(witnessBodyText),'schema phase native_context registration source_ns capture_id ordinal resolution source_row_stride source_valid owned_gray_layout owned_gray_bytes owned_gray_sha256 affine_layout affines_utf8 affines_sha256 camera_keys frontend_and_backend_artifact_sha256 source_artifact_scope native_qualified physical_accuracy');
 need(w.schema==='walkthu-native-prebackend-frontend-witness/v2'&&w.phase==='after-frontend-before-backend-camera-enqueue','actual-prebackend-witness-phase');
 same(w.native_context,expected.context,'current-owned-native-model-context');same(w.registration,expected.registration,'actual-current-preframe-registration');const c=object(w.native_context),r=object(w.registration);
 need(c.schema==='walkthu-owned-native-model-context/v1'&&c.trust_boundary==='owned-native-process-verified-model-copies','actual-native-context-required');
 need(w.frontend_and_backend_artifact_sha256===digest(c.artifact_sha256)&&w.source_artifact_scope==='same-loaded-ELF-file-image; exact-source-closure-in-separate-build-receipt','same-actual-frontend-backend-ELF');
 need(w.source_ns===expected.sourceNs&&w.capture_id===expected.captureId&&integer(w.ordinal)===integer(expected.ordinal),'current-owned-input-source-capture-sequence');clock(w.source_ns);
 same(w.resolution,[expected.width,expected.height],'current-owned-frame-dimensions');need(integer(expected.width,320)>=64&&integer(expected.height,240)>=64&&integer(w.source_row_stride,16384)===expected.sourceStride&&expected.sourceStride>=expected.width,'bounded-current-gray-layout');
 need(w.source_valid===true&&w.owned_gray_layout==='packed-row-major-original-row-order'&&w.owned_gray_bytes===expected.width*expected.height&&w.owned_gray_sha256===digest(expected.ownedPackedGraySha256),'actual-owned-gray-before-frontend');
 need(w.native_qualified===false&&w.physical_accuracy===null&&c.native_qualified===false&&c.physical_accuracy===null&&c.camera_imu_mapping_qualification===null,'no-native-or-physical-authority');
 const affineText=bytes(w.affines_utf8,131072);need(hash(affineText)===digest(w.affines_sha256)&&w.affine_layout==='Eigen-SE2-2x3-column-major; xy indices4,5','actual-full-affine-byte-witness');
 const affines=strictJson(affineText);need(Array.isArray(affines)&&affines.length<=512,'bounded-actual-affine-array');const ids:number[]=[],seen=new Set<number>();
 for(const value of affines){need(Array.isArray(value)&&value.length===2&&Array.isArray(value[1])&&value[1].length===6&&value[1].every((x:unknown)=>typeof x==='number'&&Number.isFinite(x)),'actual-finite-six-value-affine');const id=integer(value[0],2147483647);need(!seen.has(id),'actual-unique-frontend-ID');seen.add(id);ids.push(id);}
 same(w.camera_keys,[ids],'current-keys-exactly-actual-frontend-affines');need(r.complete===true,'actual-registration-required');
 return freeze({protocol:'walkthu-owned-native-frontend-snapshot/v2' as const,bodySha256:digest(wrapper.sha256),context:c,registration:r,sourceNs:text(w.source_ns),captureId:text(w.capture_id),ordinal:integer(w.ordinal),cameraKeys:copyOwned(w.camera_keys) as readonly(readonly number[])[]});
}
/** Call only after the real fulfilled pump reply/consumed-grid owner checks.
 * A different pump witness, even with identical keys, is not the same snapshot. */
export function currentInputFromPump(snapshot:FrontendSnapshot,rawEnvelope:unknown,expected:ExpectedFrame):BasaltGeometricCurrentInput{
 const current=ownFrontendWitness(rawEnvelope,expected);need(current.bodySha256===snapshot.bodySha256,'pump-must-retain-original-submit-witness');
 const d=object(object(object(copyOwned(rawEnvelope)).backend_reply).diagnostic_output),continuity=object(d.solver_continuity);same(d.native_context,snapshot.context,'actual-pump-model-owner');same(continuity.registration,snapshot.registration,'actual-pump-registration');
 need(d.target_ns===snapshot.sourceNs&&d.capture_id===snapshot.captureId&&clock(d.consumed_imu_ns)>clock(snapshot.sourceNs)&&clock(d.consumed_imu_ns)<=clock(snapshot.sourceNs)+BigInt('10000000'),'actual-pump-target-and-later-consumption');
 const c=snapshot.context;
 for(const k of ['source_clock','clock_epoch','frame_epoch'])need(d[k]===c[k],'actual-pump-source-scope');
 need(continuity.complete===true&&clock(continuity.frame_sequence)===BigInt(snapshot.ordinal+1),'actual-pump-sequence');
 return freeze({owner_token:text(c.owner_token),target_ns:snapshot.sourceNs,capture_id:snapshot.captureId,capture_sequence:snapshot.ordinal,consumed_raw_imu_ns:text(d.consumed_imu_ns),source_clock:text(c.source_clock),clock_epoch:text(c.clock_epoch),frame_epoch:text(c.frame_epoch),camera_keys:snapshot.cameraKeys});
}
