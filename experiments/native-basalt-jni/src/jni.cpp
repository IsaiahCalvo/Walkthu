// SPDX-License-Identifier: MIT
#include "batch.h"
#include "contract.hpp"
#include <jni.h>
#include "org_walkthu_nativebasalt_NativeBatch.h"
#include <mutex>
#include <vector>
#include <limits>
static_assert(sizeof(jlong)==sizeof(int64_t),"exact source timestamp width");
namespace {
std::mutex codecMutex;
std::vector<uint8_t> bytes(JNIEnv* e,jbyteArray a,size_t cap){
 wb::need(a,"byte-array-required");auto n=e->GetArrayLength(a);wb::need(n>0&&size_t(n)<=cap,"byte-array-cap");
 std::vector<uint8_t> out(n);e->GetByteArrayRegion(a,0,n,reinterpret_cast<jbyte*>(out.data()));wb::need(!e->ExceptionCheck(),"JNI-byte-copy");return out;
}
std::string string(JNIEnv* e,jstring s){
 wb::need(s,"JNI-string-required");auto n=e->GetStringUTFLength(s);wb::need(n>0&&n<=4096,"JNI-string-cap");
 auto p=e->GetStringUTFChars(s,nullptr);wb::need(p,"JNI-string-copy");std::string out(p,n);e->ReleaseStringUTFChars(s,p);return out;
}
std::vector<wb_imu> imu(JNIEnv* e,jlongArray ts,jdoubleArray values){
 wb::need(ts&&values,"paired-grid-arrays-required");auto n=e->GetArrayLength(ts);wb::need(n>=0&&n<=WB_MAX_IMU&&e->GetArrayLength(values)==n*6,"paired-grid-shape");
 std::vector<jlong> times(n);std::vector<jdouble> v(size_t(n)*6);std::vector<wb_imu> out(n);
 if(n){e->GetLongArrayRegion(ts,0,n,times.data());e->GetDoubleArrayRegion(values,0,n*6,v.data());}
 wb::need(!e->ExceptionCheck(),"JNI-paired-grid-copy");
 for(int i=0;i<n;++i){out[i].source_ns=times[i];for(int j=0;j<3;++j){out[i].accel[j]=v[i*6+j];out[i].gyro[j]=v[i*6+j+3];}}return out;
}
jbyteArray copyReply(JNIEnv* e,const wb_reply& r){
 wb::need(r.bytes&&r.length>0&&r.length<=WB_MAX_REPLY,"bounded-actual-native-reply");auto a=e->NewByteArray(jsize(r.length));wb::need(a&&!e->ExceptionCheck(),"JNI-reply-allocation");e->SetByteArrayRegion(a,0,jsize(r.length),reinterpret_cast<const jbyte*>(r.bytes));wb::need(!e->ExceptionCheck(),"JNI-reply-copy");return a;
}
void error(JNIEnv* e,const char* reason,uint64_t handle=0){
 if(handle){wb_reply r{};wb_reject(handle,&r);}
 if(!e->ExceptionCheck()){auto c=e->FindClass("java/lang/IllegalStateException");if(c)e->ThrowNew(c,reason);}
}
}
extern "C" JNIEXPORT jlong JNICALL Java_org_walkthu_nativebasalt_NativeBatch_create(JNIEnv* e,jclass,jstring parent,jbyteArray cal,jbyteArray cfg,jbyteArray meta){
 std::lock_guard<std::mutex> lock(codecMutex);
 try{auto p=string(e,parent);auto c=bytes(e,cal,65536);auto g=bytes(e,cfg,65536);auto m=bytes(e,meta,8192);uint64_t handle=0;wb_reply r{};
  wb::need(wb_create(p.c_str(),c.data(),c.size(),g.data(),g.size(),reinterpret_cast<const char*>(m.data()),m.size(),&handle,&r)==0&&handle>0,"actual-native-create-failed");return jlong(handle);
 }catch(const std::exception&){wb_reply r{};wb_reject(0,&r);error(e,"native-create-failed-new-process-required");return 0;}
 catch(...){wb_reply r{};wb_reject(0,&r);error(e,"unknown-native-create-failure");return 0;}
}
extern "C" JNIEXPORT jbyteArray JNICALL Java_org_walkthu_nativebasalt_NativeBatch_submit(JNIEnv* e,jclass,jlong h,jlong target,jlong ordinal,jint width,jint height,jint stride,jobject gray,jstring capture,jboolean valid,jstring sourceClock,jstring clockEpoch,jstring frameEpoch,jlongArray ts,jdoubleArray values){
 std::lock_guard<std::mutex> lock(codecMutex);
 try{wb::need(h>0&&ordinal>=0&&width>0&&height>0&&stride>0,"signed-JNI-frame-domain");auto id=string(e,capture);auto batch=imu(e,ts,values);wb::need(gray,"direct-gray-buffer-required");auto cap=e->GetDirectBufferCapacity(gray);auto p=e->GetDirectBufferAddress(gray);wb::need(cap>=0&&uint64_t(cap)<=4*WB_MAX_GRAY&&p,"owned-direct-gray-buffer");
  std::vector<uint8_t> owned(static_cast<uint8_t*>(p),static_cast<uint8_t*>(p)+size_t(cap));
  auto clock=string(e,sourceClock);auto ce=string(e,clockEpoch);auto fe=string(e,frameEpoch);wb_scope scope{clock.data(),clock.size(),ce.data(),ce.size(),fe.data(),fe.size()};
  wb_frame f{WB_BATCH_ABI,uint32_t(width),uint32_t(height),uint32_t(stride),int64_t(target),uint64_t(ordinal),owned.data(),owned.size(),id.data(),id.size(),valid==JNI_TRUE?1u:0u,scope};wb_reply r{};wb_submit(uint64_t(h),&f,batch.data(),batch.size(),&r);return copyReply(e,r);
 }catch(const std::exception&){error(e,"invalid-JNI-frame-batch",uint64_t(h));return nullptr;}catch(...){error(e,"unknown-JNI-frame-failure",uint64_t(h));return nullptr;}
}
extern "C" JNIEXPORT jbyteArray JNICALL Java_org_walkthu_nativebasalt_NativeBatch_pump(JNIEnv* e,jclass,jlong h,jstring sourceClock,jstring clockEpoch,jstring frameEpoch,jlongArray ts,jdoubleArray values){
 std::lock_guard<std::mutex> lock(codecMutex);try{wb::need(h>0,"positive-handle");auto b=imu(e,ts,values);auto clock=string(e,sourceClock);auto ce=string(e,clockEpoch);auto fe=string(e,frameEpoch);wb_scope scope{clock.data(),clock.size(),ce.data(),ce.size(),fe.data(),fe.size()};wb_reply r{};wb_pump(h,&scope,b.data(),b.size(),&r);return copyReply(e,r);}catch(...){error(e,"invalid-JNI-pump",uint64_t(h));return nullptr;}
}
extern "C" JNIEXPORT jbyteArray JNICALL Java_org_walkthu_nativebasalt_NativeBatch_close(JNIEnv* e,jclass,jlong h){
 std::lock_guard<std::mutex> lock(codecMutex);try{wb::need(h>0,"positive-handle");wb_reply r{};wb_close(h,&r);return copyReply(e,r);}catch(...){error(e,"invalid-JNI-close",uint64_t(h));return nullptr;}
}
extern "C" JNIEXPORT jbyteArray JNICALL Java_org_walkthu_nativebasalt_NativeBatch_creation(JNIEnv* e,jclass,jlong h){
 std::lock_guard<std::mutex> lock(codecMutex);try{wb::need(h>0,"positive-handle");wb_reply r{};wb_creation(h,&r);return copyReply(e,r);}catch(...){error(e,"invalid-JNI-creation-witness",uint64_t(h));return nullptr;}
}
