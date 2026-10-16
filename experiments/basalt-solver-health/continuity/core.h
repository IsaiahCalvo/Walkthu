// Original Walkthu code. MIT; see ../LICENSE.
#pragma once
#include <cstddef>
#include <cstdint>
#include <limits>
namespace walkthu_continuity {
struct Frame {
  int64_t target = -1;
  uint64_t sequence = 0;
  uint32_t backups = 0, accepted = 0, restored = 0, equal_restores = 0;
  size_t largest_snapshot = 0;
  bool complete = false, pending = false, ended = false;
};
class Engine {
 public:
  uint64_t generation = 0, source_generation = 0, initialization_count = 0, world_establishment_count = 0;
  bool broken = false, retired = false;
  int64_t last_target = -1;
  Frame frame;
  explicit Engine(uint64_t actual_generation) : generation(actual_generation) {
    if (!generation) broken = true;
  }
  void observe(uint64_t native_generation, int64_t target, int event, int iteration, bool complete,
             bool equal, size_t bytes) {
    if (retired || broken || !native_generation || native_generation > 64 || !complete) { broken = true; return; }
    if (event == 1 && !source_generation) source_generation = native_generation;
    if (source_generation != native_generation) { broken = true; return; }
    if (event == 1) {
      if (++initialization_count != 1 || world_establishment_count || frame.sequence) broken = true;
      return;
    }
    if (event == 2) {
      if (initialization_count != 1 || ++world_establishment_count != 1 || frame.sequence || target < 0) broken = true;
      return;
    }
    if (event == 3) {
      if (initialization_count != 1 || world_establishment_count != 1 ||
          target <= last_target || (frame.sequence && !frame.ended) ||
          frame.sequence == std::numeric_limits<uint64_t>::max()) { broken = true; return; }
      const uint64_t next = frame.sequence + 1;
      frame = Frame{}; frame.sequence = next; frame.target = target; frame.complete = true;
      return;
    }
    if (!frame.sequence || frame.ended || target != frame.target) { broken = true; return; }
    if (event == 7) {
      if (frame.pending) { frame.complete = false; broken = true; }
      frame.ended = true; last_target = target; return;
    }
    if (iteration < 0 || iteration >= 64 || bytes > 1024 * 1024) { broken = true; return; }
    frame.largest_snapshot = bytes > frame.largest_snapshot ? bytes : frame.largest_snapshot;
    frame.complete = frame.complete && complete;
    if (!complete) broken = true;
    if (event == 4) {
      if (!bytes || frame.pending || uint32_t(iteration) != frame.backups) { broken = true; return; }
      ++frame.backups; frame.pending = true; return;
    }
    if (!frame.pending || uint32_t(iteration) != frame.backups - 1) { broken = true; return; }
    if (event == 5) ++frame.accepted;
    else if (event == 6) {
      ++frame.restored; if (complete && equal) ++frame.equal_restores;
      else { frame.complete = false; broken = true; }
    } else { broken = true; return; }
    frame.pending = false;
  }
  bool certificate(int64_t target, bool attempted, uint32_t iterations,
                   uint32_t rejected) const {
    return !broken && !retired && generation && initialization_count == 1 &&
      world_establishment_count == 1 && frame.complete && frame.ended &&
      frame.target == target && !frame.pending &&
      frame.backups == frame.accepted + frame.restored &&
      frame.restored == frame.equal_restores &&
      (attempted ? iterations == frame.backups && rejected == frame.restored :
                   !iterations && !rejected && !frame.backups);
  }
  void retire() { retired = true; }
};
}  // namespace walkthu_continuity
