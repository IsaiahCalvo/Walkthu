// Original serial-capture ownership contract; no estimator or numerical code.
#pragma once
#include <cstddef>
#include <cstdint>
#include <limits>
#include <memory>
#include <stdexcept>
#include <thread>

namespace walkthu_innovation {
class SerialCaptureOwner {
public:
  using Engine = std::shared_ptr<const void>;
  struct Token {
    std::thread::id thread;
    std::uint64_t generation = 0;
    std::size_t query = 0;
    Engine engine;
  };
  SerialCaptureOwner() = default;
  SerialCaptureOwner(const SerialCaptureOwner &) = delete;
  SerialCaptureOwner &operator=(const SerialCaptureOwner &) = delete;
  void start_driver() {
    if (started_) throw std::runtime_error("Capture driver already registered");
    thread_ = std::this_thread::get_id(); started_ = true;
  }
  void register_engine(const Engine &engine) {
    require_thread();
    if (!engine || engine_ || active_) throw std::runtime_error("Exactly one actual capture engine required");
    engine_ = engine;
  }
  void begin_camera(std::size_t query) {
    require_thread();
    if (!engine_ || active_ || bindings_ || generation_ == std::numeric_limits<std::uint64_t>::max())
      throw std::runtime_error("Serial camera lifetime unavailable");
    ++generation_; query_ = query; active_ = true;
  }
  Token bind(const Engine &engine) {
    require_thread();
    if (!active_ || !engine_ || !engine || engine.get() != engine_.get())
      throw std::runtime_error("Updater belongs to a different camera/engine");
    ++bindings_;
    return {thread_, generation_, query_, engine_};
  }
  bool matches(const Token &token) const {
    return started_ && active_ && std::this_thread::get_id() == thread_ && token.thread == thread_ &&
           token.generation == generation_ && token.query == query_ && token.engine && engine_ &&
           token.engine.get() == engine_.get();
  }
  void release(const Token &token) {
    if (!matches(token) || !bindings_) throw std::runtime_error("Stale updater release");
    --bindings_;
  }
  void end_camera() {
    require_thread();
    if (!active_ || bindings_) throw std::runtime_error("Camera still has live updater scope");
    active_ = false;
  }
  void finish() const {
    require_thread();
    if (!engine_ || active_ || bindings_) throw std::runtime_error("Capture lifetime incomplete");
  }
private:
  void require_thread() const {
    if (!started_ || std::this_thread::get_id() != thread_)
      throw std::runtime_error("Unsupported asynchronous/cross-thread capture");
  }
  bool started_ = false, active_ = false;
  std::thread::id thread_;
  Engine engine_; // Strong ownership prevents address reuse within this capture.
  std::uint64_t generation_ = 0;
  std::size_t query_ = 0, bindings_ = 0;
};
}
