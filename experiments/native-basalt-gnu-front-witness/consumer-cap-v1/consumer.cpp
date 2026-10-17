// SPDX-License-Identifier: MIT
// Real core consumer, not an estimator replacement. Inputs must be independently
// frozen public/authored fixtures; this program never invents pairing or a model.
#include "model_store.hpp"
#include <iostream>
#include <limits>
#include <unistd.h>
#include <cerrno>
using J=nlohmann::json;
static int protocolFd=-1;
static void protocol(const J& value){auto body=value.dump()+"\n";size_t at=0;while(at<body.size()){auto n=write(protocolFd,body.data()+at,body.size()-at);if(n<0&&errno==EINTR)continue;wb::need(n>0,"v2-protocol-write");at+=size_t(n);}}

static int64_t ns(const J& v){
 wb::need(v.is_string(),"canonical-source-ns-string");auto s=v.get<std::string>();
 wb::need(!s.empty()&&s.size()<=19&&(s.size()==1||s[0]!='0'),"canonical-source-ns");int64_t n=0;
 for(char c:s){wb::need(c>='0'&&c<='9'&&n<=(INT64_MAX-(c-'0'))/10,"exact-source-ns-range");n=n*10+c-'0';}return n;
}
static uint32_t integer(const J& v,uint32_t cap){
 wb::need(v.is_number_integer()&&!v.is_number_float()&&v>=0&&v<=cap,"bounded-integer");return v.get<uint32_t>();
}
static std::string file(const J& pin,size_t cap){
 wb::need(pin.is_object()&&pin.size()==3&&pin.contains("path")&&pin.contains("sha256")&&pin.contains("bytes"),"exact-input-file-pin");
 const auto p=pin.at("path").get<std::string>();wb::need(!p.empty()&&p[0]=='/',"absolute-frozen-input");
 const auto bytes=wb::regularFile(p.c_str(),cap);
 wb::need(pin.at("bytes").is_number_unsigned()||pin.at("bytes").is_number_integer(),"integer-file-bytes");
 wb::need(pin.at("bytes")==bytes.size()&&pin.at("sha256")==wb::sha256(reinterpret_cast<const uint8_t*>(bytes.data()),bytes.size()),"actual-input-digest-and-length");return bytes;
}
static std::vector<wb_imu> grid(const J& v){
 wb::need(v.is_array()&&v.size()<=WB_MAX_IMU,"bounded-explicit-paired-grid");std::vector<wb_imu> out;
 for(const auto& r:v){wb::need(r.is_array()&&r.size()==7,"paired-grid-record-shape");wb_imu im{};im.source_ns=ns(r[0]);
  for(int k=0;k<6;++k){wb::need(r[k+1].is_number()&&!r[k+1].is_boolean(),"numeric-paired-vector");const double x=r[k+1].get<double>();wb::need(std::isfinite(x),"finite-paired-vector");if(k<3)im.accel[k]=x;else im.gyro[k-3]=x;}out.push_back(im);
 }return out;
}
static void emit(const char* action,int code,const wb_reply& r){
 wb::need(r.bytes&&r.length>0&&r.length<=WB_MAX_REPLY,"actual-bounded-core-response");
 // Copy before the next ABI call on this thread. No Android/native/pose claim.
 auto reply=J::parse(std::string(r.bytes,r.length));
 protocol(J{{"protocol","walkthu-gnu-native-frontend-v2-consumer/v1"},{"action",action},{"abi_code",code},{"response",reply},{"Android_executed",false},{"native_qualified",false}});
 wb::need(code==0&&r.code==0,"actual-core-call-failed");
}
int main(int argc,char** argv){
 uint64_t owner=0;
 try{
  wb::need(argc==4,"usage-case-json-case-sha256-owned-private-parent");
  protocolFd=dup(STDOUT_FILENO);wb::need(protocolFd>=0&&dup2(STDERR_FILENO,STDOUT_FILENO)>=0,"v2-separate-protocol-and-original-diagnostics");
  auto bytes=wb::regularFile(argv[1],4*1024*1024);
  wb::need(wb::sha256(reinterpret_cast<const uint8_t*>(bytes.data()),bytes.size())==argv[2],"reviewed-case-byte-digest");
  auto fixture=J::parse(bytes);
  wb::need(fixture.is_object()&&fixture.size()==4&&fixture.at("schema")=="walkthu-native-core-case/v1","exact-case-schema");
  auto provenance=fixture.at("derivation");wb::need(provenance.is_object()&&provenance.size()==4,"explicit-input-derivation");
  for(const char* key:{"source_kind","clock_basis","raw_to_grid_identity"}){const auto s=provenance.at(key).get<std::string>();wb::label(s.data(),s.size());}
  // A bounded immutable derivation document is mandatory, but not itself proof
  // the dataset has a physically qualified clock/model. The future runner binds it.
  file(provenance.at("evidence"),1024*1024);
  const auto& model=fixture.at("model");wb::need(model.is_object()&&model.size()==3,"model-file-triplet");
  auto cal=file(model.at("calibration"),65536),cfg=file(model.at("config"),65536),decl=file(model.at("declaration"),8192);
  auto metadata=J::parse(decl);const auto sc=metadata.at("source_clock").get<std::string>(),ce=metadata.at("clock_epoch").get<std::string>(),fe=metadata.at("frame_epoch").get<std::string>();
  wb_scope scope{sc.data(),sc.size(),ce.data(),ce.size(),fe.data(),fe.size()};
  const auto& frames=fixture.at("frames");wb::need(frames.is_array()&&!frames.empty()&&frames.size()<=601,"fixed-bounded-case-frames");
  protocol(J{{"protocol","walkthu-gnu-native-frontend-v2-consumer/v1"},{"input_derivation",provenance},{"input_case_sha256",argv[2]},{"expected_frames",frames.size()},{"physical_accuracy",nullptr},{"camera_imu_mapping_qualification",nullptr}});
  wb_reply reply{};int code=wb_create(argv[3],reinterpret_cast<const uint8_t*>(cal.data()),cal.size(),reinterpret_cast<const uint8_t*>(cfg.data()),cfg.size(),decl.data(),decl.size(),&owner,&reply);emit("create",code,reply);
  code=wb_creation(owner,&reply);emit("creation",code,reply);
  size_t ordinal=0;
  for(const auto& f:frames){
   wb::need(f.is_object()&&f.size()==10,"exact-frame-input-fields");
   const auto gray=file(f.at("gray"),4*WB_MAX_GRAY);const auto capture=f.at("capture_id").get<std::string>();
   wb::need(f.at("source_valid").is_boolean(),"explicit-source-valid-boolean");
   wb::need(integer(f.at("ordinal"),600)==ordinal,"contiguous-fixed-case-ordinal");
   wb_frame frame{WB_BATCH_ABI,integer(f.at("width"),320),integer(f.at("height"),240),integer(f.at("row_stride"),16384),ns(f.at("source_ns")),ordinal,reinterpret_cast<const uint8_t*>(gray.data()),gray.size(),capture.data(),capture.size(),f.at("source_valid").get<bool>()?1u:0u,scope};
   auto paired=grid(f.at("paired_grid"));code=wb_submit(owner,&frame,paired.data(),paired.size(),&reply);emit("submit",code,reply);
   const auto& after=f.at("pump_batches");wb::need(after.is_array()&&after.size()<=4,"bounded-declared-pump-batches");
   for(const auto& g:after){auto batch=grid(g);code=wb_pump(owner,&scope,batch.data(),batch.size(),&reply);emit("pump",code,reply);}++ordinal;
  }
  code=wb_close(owner,&reply);emit("close",code,reply);
  protocol(J{{"protocol","walkthu-gnu-native-frontend-v2-consumer/v1"},{"status","completed-ABI-calls-only"},{"submitted_frames",ordinal},{"Android_executed",false},{"tracking_qualification",nullptr},{"native_qualified",false}});close(protocolFd);return 0;
 }catch(const std::exception& e){wb_reply ignored{};wb_reject(owner,&ignored);std::cerr<<J{{"protocol","walkthu-gnu-native-frontend-v2-consumer/v1"},{"status","failed"},{"reason",e.what()},{"native_qualified",false}}.dump()<<'\n';return 1;}
}
