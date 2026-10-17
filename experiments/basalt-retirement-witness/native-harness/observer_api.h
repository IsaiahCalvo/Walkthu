// SPDX-License-Identifier: MIT
#pragma once
#include <cstdint>
#include <ostream>
#include <string>
#include <nlohmann/json.hpp>
namespace retirement_native {
// Research executable only. These functions are appended in the same TU as the
// actual prepared backend, never exposed by current JNI/application code.
void bindAfterActualCreation(uint64_t owner,const std::string& expectedElfSha256,
  const std::string& copiedCreationSha256,const std::string& frozenInputSha256,
  std::ostream& chronologicalJournal,uint64_t journalByteCap);
void recordActualEmission(uint64_t owner,const std::string& copiedResponseSha256);
nlohmann::json sealAfterActualClose(uint64_t owner,const std::string& copiedCloseSha256,
  uint64_t expectedFrames);
nlohmann::json snapshotForFailure();
}
