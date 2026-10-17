// SPDX-License-Identifier: MIT
#pragma once
#include "batch.h"
#include <string>
#include <utility>
namespace wb {
// Exported C ABI callers are not serialized by JNI's codec mutex. Each thread
// owns its response bytes, including failed foreign-owner calls. A response
// remains valid until the next response on this same thread or thread exit.
inline wb_reply publishReply(std::string bytes,int32_t code){
 static thread_local std::string storage;
 storage=std::move(bytes);
 return {storage.data(),storage.size(),code};
}
}
