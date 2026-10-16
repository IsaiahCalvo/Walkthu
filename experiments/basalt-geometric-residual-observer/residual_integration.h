// MIT. Optional scalar diagnostic extension; old support/output fields unchanged.
#pragma once
#include "residual_serializer.h"

// A fresh artifact build may supply these only from its verified input manifest.
// Defaults deliberately leave calibration/config/processing bindings unknown.
#ifndef WALKTHU_GEOMETRIC_CALIBRATION_SHA256
#define WALKTHU_GEOMETRIC_CALIBRATION_SHA256 ""
#endif
#ifndef WALKTHU_GEOMETRIC_CONFIG_SHA256
#define WALKTHU_GEOMETRIC_CONFIG_SHA256 ""
#endif
#ifndef WALKTHU_GEOMETRIC_IMAGE_PROCESSING_IDENTITY
#define WALKTHU_GEOMETRIC_IMAGE_PROCESSING_IDENTITY ""
#endif

namespace walkthu_geometric {
inline void register_actual_engine(const void* engine) noexcept {
  try { if(!collector().start(engine)) record_fault(); }
  catch(...) { record_fault(); }
}
inline void retire_actual_engine(const void* engine) noexcept {
  try { if(!collector().retire(engine)) record_fault(); }
  catch(...) { record_fault(); }
}
inline Json optional_extension(const void* engine,int64_t target,const Json& sealed,
                               const std::string& frame_epoch,uint32_t handle) noexcept {
  try {
    const auto snapshot=collector().take(engine,target);
    Context context{WALKTHU_GEOMETRIC_CALIBRATION_SHA256,WALKTHU_GEOMETRIC_CONFIG_SHA256,
      frame_epoch+":"+std::to_string(handle),WALKTHU_GEOMETRIC_IMAGE_PROCESSING_IDENTITY};
    auto value=encode(snapshot,sealed,context,callback_faults());
    // Old reactor limits the whole response to 1MiB. Keep this optional extension
    // below 256KiB, preserving old fields instead of causing a response-cap abort.
    // Scalar snapshot size is bounded already; this is a second transport bound.
    if(value.dump().size()>256*1024) { record_fault(); return nullptr; }
    return value;
  } catch(...) { record_fault(); return nullptr; }
}
} // namespace walkthu_geometric
