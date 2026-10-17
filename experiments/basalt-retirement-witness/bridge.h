// SPDX-License-Identifier: MIT
#pragma once
#include "collector.h"
namespace walkthu_retirement {
// Native/research harness only. Caller must verify actual preframe creation,
// module and loaded model before binding. This function cannot attest those facts.
// Exactly one bind per fresh module; any pre-bind callback/fault prevents binding.
bool bindActualWitness(const Binding& binding);
bool copyCurrentWitness(const void* owner,uint64_t generation,Binding& binding,Frame& destination,Ledger& ledger,bool& broken,Fault& firstFault);
bool drainCompletedWitness(const void* owner,uint64_t generation,uint64_t expectedSequence,Binding& binding,Frame& destination,Ledger& ledger,bool& broken,Fault& firstFault);
bool faultActualWitness(const void* owner,uint64_t generation,Fault fault) noexcept;
bool retireActualWitness(const void* owner,uint64_t generation);
uint64_t unboundCallbackCount() noexcept;
}
