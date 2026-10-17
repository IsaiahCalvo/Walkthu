// SPDX-License-Identifier: MIT
// Appended to the original wrapper TU: direct incremental IMU ingestion, with
// original camera/pump/observer functions and one bounded diagnostic per call.
#include "model_store.hpp"
#include "reply_buffer.hpp"
#include <exception>
#include <mutex>
namespace {
wb::Contract nativeOwner;
std::mutex nativeMutex;
std::string nativeCreation;
uint64_t nativeRequests=0;
Json callOwned(Json cmd){
 cmd["request_id"]=std::to_string(nativeRequests++);
 if(cmd.at("action")!="create"){cmd["handle"]=current->handle;for(const char* k:{"source_clock","clock_epoch","frame_epoch"})cmd[k]=current->scope.at(k);}
 auto bytes=cmd.dump();auto p=walkthu_alloc(bytes.size());std::memcpy(reinterpret_cast<void*>(p),bytes.data(),bytes.size());
 try{walkthu_call(p,bytes.size());walkthu_free(p);}catch(...){walkthu_free(p);throw;}
 return Json::parse(response);
}
void ingestTyped(const wb_imu* values,size_t count){
 nativeOwner.batch(values,count);
 for(size_t i=0;i<count;++i){auto data=std::make_shared<basalt::ImuData<double>>();data->t_ns=values[i].source_ns;
  for(int k=0;k<3;++k){data->accel[k]=values[i].accel[k];data->gyro[k]=values[i].gyro[k];}
  require(current->estimator->ingestIncrementalImu(data)==Estimator::InputStatus::Accepted,"typed-kernel-imu-rejected");current->ingested=data->t_ns;nativeOwner.last_imu=data->t_ns;
 }
}
template<class F>int boundedNative(wb_reply* out,F body)noexcept{
 std::lock_guard<std::mutex> lock(nativeMutex);
 if(!wb::replyAvailable(nativeOwner,out))return -1;
 std::string nativeReply;
 try{body();wb::need(response.size()<=WB_MAX_REPLY,"native-response-cap");nativeReply=response;out->code=0;}
 catch(const std::exception& e){nativeOwner.poison();nativeReply=Json{{"status","failed-reset-required"},{"reason",e.what()},{"native_qualified_position",false},{"metric_pose",nullptr}}.dump();out->code=-1;}
 catch(...){nativeOwner.poison();nativeReply="{\"status\":\"failed-reset-required\",\"reason\":\"unknown-native-exception\",\"native_qualified_position\":false,\"metric_pose\":null}";out->code=-1;}
 *out=wb::publishReply(std::move(nativeReply),out->code);return out->code;
}
}
// Frontend wrappers are in a separate TU; the original detector/math is shared.
extern nlohmann::json wb_front_create();
extern nlohmann::json wb_front_frame(const wb_frame&,const nlohmann::json&);
extern void wb_front_close();
extern "C" int32_t wb_create(const char* parent,const uint8_t* cal,size_t cn,const uint8_t* cfg,size_t gn,const char* metadata,size_t mn,uint64_t* handle,wb_reply* out){
 return boundedNative(out,[&]{wb::need(handle,"owned-handle-output");*handle=0;nativeOwner.claim();
  wb::models()=std::make_unique<wb::ModelStore>(parent,cal,cn,cfg,gn,metadata,mn);
  Json command=wb::models()->scope;command["action"]="create";command["mode"]="mono";command["qualification"]="unqualified-source";
  auto created=callOwned(command);require(created.at("status")=="created","native-create-not-fulfilled");
  auto front=wb_front_create();require(front.at("status")=="ready","native-frontend-not-ready");wb::models()->verify();
  created["native_frontend"]=front;created["native_runtime_contract"]="walkthu-native-jni-batch/v1";created["fresh_private_service_process_required"]=true;
  response=created.dump();nativeCreation=response;*handle=nativeOwner.handle;
 });
}
extern "C" int32_t wb_submit(uint64_t handle,const wb_frame* f,const wb_imu* values,size_t count,wb_reply* out){
 return boundedNative(out,[&]{nativeOwner.owner(handle);wb::need(f,"frame-required");wb::models()->verify();
  wb::models()->checkScope(f->scope);nativeOwner.frame(*f,current->calibration.resolution[0].x(),current->calibration.resolution[0].y());nativeOwner.batch(values,count);
  if(current->pending){reply("backpressure",4,Json{{"reason","one-pending-camera"}});return;}
  ingestTyped(values,count);auto front=wb_front_frame(*f,current->scope);Json points=Json::array();
  for(const auto& a:front.at("affines")){const auto& m=a.at(1);points.push_back(Json::array({a.at(0),m.at(4),m.at(5)}));}
  auto r=callOwned(Json{{"action","camera"},{"source_ns",std::to_string(f->source_ns)},{"capture_id",std::string(f->capture_id,f->capture_id_bytes)},{"source_valid",f->source_valid==1},{"observations",Json::array({points})}});
  require(r.at("status")=="accepted-camera","typed-camera-not-accepted");nativeOwner.last_frame=f->source_ns;++nativeOwner.frames;
  callOwned(Json{{"action","pump"}});wb::models()->verify();
 });
}
extern "C" int32_t wb_pump(uint64_t handle,const wb_scope* scope,const wb_imu* values,size_t count,wb_reply* out){
 return boundedNative(out,[&]{nativeOwner.owner(handle);wb::need(scope,"current-scope-required");wb::models()->checkScope(*scope);wb::models()->verify();ingestTyped(values,count);callOwned(Json{{"action","pump"}});wb::models()->verify();});
}
extern "C" int32_t wb_close(uint64_t handle,wb_reply* out){
 return boundedNative(out,[&]{nativeOwner.owner(handle);wb_front_close();if(!current->pending)callOwned(Json{{"action","finish"}});
  auto r=callOwned(Json{{"action","destroy"}});require(r.at("status")=="destroyed","native-destroy-not-fulfilled");
  nativeOwner.active=false;nativeOwner.closed=true;wb::models().reset();
 });
}
extern "C" int32_t wb_reject(uint64_t handle,wb_reply* out){
 return boundedNative(out,[&]{nativeOwner.owner(handle);throw std::runtime_error("invalid-JNI-batch-requires-new-process");});
}
extern "C" int32_t wb_creation(uint64_t handle,wb_reply* out){
 return boundedNative(out,[&]{nativeOwner.owner(handle);wb::need(nativeOwner.frames==0,"creation-witness-before-first-frame-only");response=nativeCreation;});
}
