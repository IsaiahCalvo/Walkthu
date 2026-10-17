// SPDX-License-Identifier: MIT
// Real shared helper. Called after the genuine frontend and before backend enqueue.
#pragma once
#include "model_store.hpp"
#include <vector>
namespace wb2 {
using Json=nlohmann::json;
constexpr size_t max_witness_bytes=262144;
class OwnedFrame {
 std::string capture,clock,clockEpoch,frameEpoch;std::vector<uint8_t> pixels;
 public:
 wb_frame frame{};uint32_t sourceStride=0;
 explicit OwnedFrame(const wb_frame& f){
  frame=f;wb::need(f.abi==WB_BATCH_ABI&&f.width>=64&&f.width<=320&&f.height>=64&&f.height<=240&&uint64_t(f.width)*f.height<=WB_MAX_GRAY,"v2-declared-gray-dimensions");
  wb::need(f.gray&&f.row_stride>=f.width&&f.row_stride<=16384&&f.gray_capacity<=4*WB_MAX_GRAY&&uint64_t(f.height-1)*f.row_stride+f.width<=f.gray_capacity,"v2-bounded-gray-source");
  wb::need(f.source_ns>=0&&f.source_valid<=1,"v2-frame-clock-and-validity");
  capture=wb::label(f.capture_id,f.capture_id_bytes);clock=wb::label(f.scope.source_clock,f.scope.source_clock_bytes);clockEpoch=wb::label(f.scope.clock_epoch,f.scope.clock_epoch_bytes);frameEpoch=wb::label(f.scope.frame_epoch,f.scope.frame_epoch_bytes);
  sourceStride=f.row_stride;pixels.resize(size_t(f.width)*f.height);
  for(uint32_t y=0;y<f.height;y++)std::memcpy(pixels.data()+size_t(y)*f.width,f.gray+size_t(y)*f.row_stride,f.width);
  frame.gray=pixels.data();frame.gray_capacity=pixels.size();frame.row_stride=f.width;frame.capture_id=capture.data();frame.capture_id_bytes=capture.size();
  frame.scope={clock.data(),clock.size(),clockEpoch.data(),clockEpoch.size(),frameEpoch.data(),frameEpoch.size()};
 }
 OwnedFrame(const OwnedFrame&)=delete;OwnedFrame& operator=(const OwnedFrame&)=delete;
 std::string graySha256()const{return wb::sha256(pixels.data(),pixels.size());}
};
inline Json snapshot(const OwnedFrame& owned,const Json& frontend,const Json& context,const Json& registration){
 const auto& f=owned.frame;const Json front=Json::parse(frontend.dump());
 wb::need(front.at("status")=="processed"&&front.at("source_ns")==std::to_string(f.source_ns)&&front.at("capture_id")==std::string(f.capture_id,f.capture_id_bytes)&&front.at("ordinal")==f.ordinal,"v2-actual-frontend-frame-identity");
 for(const char* k:{"source_clock","clock_epoch","frame_epoch"})wb::need(front.at("scope").at(k)==context.at(k),"v2-actual-frontend-native-scope");
 wb::need(front.at("full_affine_state_retained")==true&&front.at("native_acquisition_qualified")==false,"v2-original-frontend-contract");
 const auto& affines=front.at("affines");wb::need(affines.is_array()&&affines.size()<=512,"v2-bounded-front-keyset");
 std::set<uint32_t> ids;Json keys=Json::array();
 for(const auto& row:affines){wb::need(row.is_array()&&row.size()==2&&row.at(0).is_number_integer()&&!row.at(0).is_boolean(),"v2-exact-key-affine-pair");
  auto id=row.at(0).get<int64_t>();wb::need(id>=0&&id<=2147483647&&ids.insert(uint32_t(id)).second,"v2-exact-unique-key-ID");
  wb::need(row.at(1).is_array()&&row.at(1).size()==6,"v2-full-affine-six-values");for(const auto& x:row.at(1))wb::need(x.is_number()&&!x.is_boolean()&&std::isfinite(x.get<double>()),"v2-finite-actual-affine");keys.push_back(id);
 }
 const auto affineBytes=affines.dump();const auto artifact=context.at("artifact_sha256");
 Json body{{"schema","walkthu-native-prebackend-frontend-witness/v2"},{"phase","after-frontend-before-backend-camera-enqueue"},{"native_context",context},{"registration",registration},
  {"source_ns",std::to_string(f.source_ns)},{"capture_id",std::string(f.capture_id,f.capture_id_bytes)},{"ordinal",f.ordinal},{"resolution",{f.width,f.height}},{"source_row_stride",owned.sourceStride},
  {"source_valid",f.source_valid==1},{"owned_gray_layout","packed-row-major-original-row-order"},{"owned_gray_bytes",uint64_t(f.width)*f.height},{"owned_gray_sha256",owned.graySha256()},
  {"affine_layout","Eigen-SE2-2x3-column-major; xy indices4,5"},{"affines_utf8",affineBytes},{"affines_sha256",wb::sha256(reinterpret_cast<const uint8_t*>(affineBytes.data()),affineBytes.size())},{"camera_keys",Json::array({keys})},
  {"frontend_and_backend_artifact_sha256",artifact},{"source_artifact_scope","same-loaded-ELF-file-image; exact-source-closure-in-separate-build-receipt"},{"native_qualified",false},{"physical_accuracy",nullptr}};
 const auto bytes=body.dump();wb::need(bytes.size()>0&&bytes.size()<=max_witness_bytes,"v2-bounded-immutable-witness");
 return Json{{"body_utf8",bytes},{"sha256",wb::sha256(reinterpret_cast<const uint8_t*>(bytes.data()),bytes.size())}};
}
inline std::string envelope(const std::string& backend,const Json& witness){
 const auto out=Json{{"protocol","walkthu-native-jni-batch/v2"},{"backend_reply",Json::parse(backend)},{"frontend_witness",witness}}.dump();
 wb::need(out.size()<=WB_MAX_REPLY,"v2-original-reply-bound");return out;
}
}
