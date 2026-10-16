// Original Walkthu code, MIT. Model identity supplied by the trusted owned loader.
#pragma once
#include <cstdio>
#include <set>
#include <stdexcept>
#include <string>
#include <nlohmann/json.hpp>
#ifdef WALKTHU_NATIVE_HARNESS
#error Generic context v1 is a WASI-files-only experiment, not a native path adapter.
#endif
namespace walkthu_generic {
using Json = nlohmann::json;
inline void need(bool value) { if (!value) throw std::runtime_error("generic-owned-context-invalid"); }
inline bool label(const Json& v) { return v.is_string() && !v.get<std::string>().empty() && v.get<std::string>().size()<=256; }
inline bool digest(const Json& v) {
  if (!v.is_string()) return false;
  const auto s=v.get<std::string>();
  return s.size()==64 && s.find_first_not_of("0123456789abcdef")==std::string::npos;
}
inline Json load(Json (*parse)(const char*,size_t), const Json& scope) {
  // This is an identity manifest, NOT independently hashed filesystem evidence.
  // The verified host owns an immutable WASI filesystem and the instance.
  auto* file=std::fopen("/run/generic-context.json","rb"); need(file!=nullptr);
  char bytes[8193]; const size_t size=std::fread(bytes,1,sizeof(bytes),file);
  const bool good=!std::ferror(file); std::fclose(file);
  need(good && size>0 && size<=8192);
  auto value=parse(bytes,size);
  const std::set<std::string> keys={"schema","trust_boundary","calibration_sha256","config_sha256",
    "image_processing_identity","profile_restart_key","module_instance_token","owner_binding",
    "loader_generation","module_sha256","host_sha256","processing_implementation_sha256","source_clock","clock_epoch","frame_epoch",
    "physical_accuracy","native_qualified"};
  need(value.is_object() && value.size()==keys.size());
  for(auto item=value.begin();item!=value.end();++item) need(keys.count(item.key())==1);
  need(value.at("schema")=="basalt-owned-model-context-v1" &&
    value.at("trust_boundary")=="owned-worker-verified-immutable-wasi-files" &&
    value.at("physical_accuracy").is_null() && value.at("native_qualified")==false);
  for(const char* key:{"calibration_sha256","config_sha256","module_sha256","host_sha256","processing_implementation_sha256"}) need(digest(value.at(key)));
  for(const char* key:{"image_processing_identity","profile_restart_key","module_instance_token","owner_binding","loader_generation"}) need(label(value.at(key)));
  const auto generation=value.at("loader_generation").get<std::string>();
  need(generation.size()<=16 && generation[0]!='0' && generation.find_first_not_of("0123456789")==std::string::npos);
  for(const char* key:{"source_clock","clock_epoch","frame_epoch"}) need(label(value.at(key)) && value.at(key)==scope.at(key));
  return value;
}
inline Json model(const Json& context) {
  return Json{{"calibration_sha256",context.at("calibration_sha256")},
    {"config_sha256",context.at("config_sha256")},
    {"image_processing_identity",context.at("image_processing_identity")}};
}
} // namespace walkthu_generic
