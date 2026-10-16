// Authored actual-C++ ownership regressions; uncompiled/unexecuted at freeze.
#include "capture_ownership.h"
#include <cassert>
#include <memory>
#include <stdexcept>
#include <thread>
#ifdef NDEBUG
#error "Authored ownership controls require enabled assertions"
#endif

using walkthu_innovation::SerialCaptureOwner;
template<class Action> bool rejected(Action action) {
  try { action(); } catch (const std::runtime_error &) { return true; }
  return false;
}
int main() {
  SerialCaptureOwner owner;
  auto engine = std::make_shared<int>(1);
  std::weak_ptr<int> lifetime = engine;
  owner.start_driver(); owner.register_engine(engine);
  engine.reset(); assert(!lifetime.expired()); // Owner alone retains the state.
  engine = lifetime.lock(); owner.begin_camera(0);
  auto first = owner.bind(engine);
  assert(owner.matches(first));
  assert(rejected([&] { owner.end_camera(); })); // Live updater prevents rollover.
  bool late_bind_rejected = false, wrong_thread_token_rejected = false;
  std::thread other([&] {
    late_bind_rejected = rejected([&] { owner.bind(engine); });
    wrong_thread_token_rejected = !owner.matches(first);
  });
  other.join();
  assert(late_bind_rejected && wrong_thread_token_rejected);
  assert(rejected([&] { owner.bind(std::make_shared<int>(2)); }));
  assert(rejected([&] { owner.register_engine(std::make_shared<int>(2)); }));
  owner.release(first); owner.end_camera(); owner.begin_camera(1);
  assert(!owner.matches(first)); // Old lifetime cannot bind the next query.
  assert(rejected([&] { owner.release(first); }));
  bool late_next_bind_rejected = false;
  std::thread late([&] { late_next_bind_rejected = rejected([&] { owner.bind(engine); }); });
  late.join(); assert(late_next_bind_rejected);
  auto second = owner.bind(engine);
  engine.reset(); assert(!lifetime.expired()); // Capture owns the original state.
  assert(owner.matches(second));
  owner.release(second); owner.end_camera(); owner.finish();
  assert(!owner.matches(second));
  assert(rejected([&] { owner.start_driver(); }));
  return 0;
}
