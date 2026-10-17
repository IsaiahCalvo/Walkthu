// SPDX-License-Identifier: MIT
// Compile-only real helper use for each NDK ABI; no estimator or fake kernel.
#include "witness.hpp"
#include "reply_buffer.hpp"
extern "C" size_t wb2_compile_actual_witness_helper(const wb_frame* f,const char* frontend,const char* context,const char* registration){
 wb2::OwnedFrame owned(*f);auto witness=wb2::snapshot(owned,nlohmann::json::parse(frontend),nlohmann::json::parse(context),nlohmann::json::parse(registration));
 auto reply=wb2::envelope("{\"status\":\"compile-only-no-kernel\"}",witness);auto ownedReply=wb::publishReply(std::move(reply),0);return ownedReply.length;
}
