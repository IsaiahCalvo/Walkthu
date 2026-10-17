// SPDX-License-Identifier: MIT
// Replaces only the WASI-owned /run context/file adapter. Numerical readers and
// their validation remain original; native model provenance is a new schema.
#pragma once
#include "model_store.hpp"
namespace walkthu_generic {
using Json=nlohmann::json;
inline Json load(Json (*)(const char*,size_t),const Json& scope){
 wb::need(bool(wb::models()),"owned-native-model-required");wb::models()->verify();
 for(const char* k:{"source_clock","clock_epoch","frame_epoch"})wb::need(scope.at(k)==wb::models()->scope.at(k),"native-model-source-scope");
 return wb::models()->context;
}
inline Json model(const Json& c){return Json{{"calibration_sha256",c.at("calibration_sha256")},{"config_sha256",c.at("config_sha256")},{"image_processing_identity",c.at("image_processing_identity")}};}
}
