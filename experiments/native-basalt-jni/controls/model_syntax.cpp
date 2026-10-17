// SPDX-License-Identifier: MIT
// NDK compile-only coverage of the real context adapter, not a fake kernel link.
#include "native_context_adapter.h"
#include "reply_buffer.hpp"
static_assert(sizeof(int64_t)==8,"exact source clock");
// Force actual TLS response allocation/publication code emission in both NDK
// compile-only objects. This is not linked to an estimator or called here.
wb_reply wb_compile_only_reply(const char* bytes,size_t length,int32_t code){
 return wb::publishReply(std::string(bytes,length),code);
}
