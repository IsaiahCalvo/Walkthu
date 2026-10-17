// MIT. Optional scalar diagnostic extension; old support/output fields unchanged.
#pragma once
#include "residual_serializer.h"

// Generic context v1: no fixed public-data model macros.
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
                               const Context& context) noexcept {
  try {
    const auto snapshot=collector().take(engine,target);
    // Model identity is supplied by the already-owned engine context.
    auto value=encode(snapshot,sealed,context,callback_faults());
    // Old reactor limits the whole response to 1MiB. Keep this optional extension
    // below 256KiB, preserving old fields instead of causing a response-cap abort.
    // Scalar snapshot size is bounded already; this is a second transport bound.
    if(value.dump().size()>256*1024) { record_fault(); return nullptr; }
    return value;
  } catch(...) { record_fault(); return nullptr; }
}
} // namespace walkthu_geometric
