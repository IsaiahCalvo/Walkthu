// SPDX-License-Identifier: MIT
// NDK compile-only coverage of the real context adapter, not a fake kernel link.
#include "native_context_adapter.h"
static_assert(sizeof(int64_t)==8,"exact source clock");
