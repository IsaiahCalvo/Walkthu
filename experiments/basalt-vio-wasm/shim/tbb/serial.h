// Original MIT serial scheduling adapters, not a TBB implementation or numerical estimator.
#pragma once
#include <cstddef>
#include <cstdio>
#include <cstdlib>
#include <deque>
#include <iterator>
#include <type_traits>
#include <unordered_map>
#include <utility>
namespace tbb {
[[noreturn]] inline void scheduling_failure(const char* reason) {
  std::fprintf(stderr, "WALKTHU_SERIAL_SCHEDULER_FAILURE:%s\n", reason); std::abort();
}
struct split {};
template<class T> class blocked_range {
  T first_, last_; std::size_t grain_;
 public:
  blocked_range(T first, T last, std::size_t grain = 1): first_(first),last_(last),grain_(grain) {
    if (!grain) scheduling_failure("zero-grain");
  }
  T begin() const { return first_; } T end() const { return last_; }
  std::size_t grainsize() const { return grain_; }
  bool empty() const { return first_ == last_; }
  std::size_t size() const {
    if constexpr (std::is_integral_v<T>) return std::size_t(last_ - first_);
    else return std::size_t(std::distance(first_,last_));
  }
  bool is_divisible() const { return size() > grain_; }
};
template<class Range, class Body> void parallel_for(const Range& range, const Body& body) { body(range); }
template<class Range, class Body> void parallel_reduce(const Range& range, Body& body) { body(range); }
template<class Range, class Value, class Body, class Join>
Value parallel_reduce(const Range& range, const Value& initial, const Body& body, const Join&) {
  return body(range,initial);
}
template<class Key,class Value,class Hash=std::hash<Key>,class Equal=std::equal_to<Key>,
         class Allocator=std::allocator<std::pair<const Key,Value>>>
using concurrent_unordered_map=std::unordered_map<Key,Value,Hash,Equal,Allocator>;
template<class T> class concurrent_bounded_queue {
  std::deque<T> values_; std::size_t capacity_=2048;
 public:
  void set_capacity(std::ptrdiff_t capacity) {
    if (capacity <= 0 || capacity > 2048 || std::size_t(capacity) < values_.size()) scheduling_failure("capacity");
    capacity_=std::size_t(capacity);
  }
  void push(const T& value) { if(values_.size()>=capacity_) scheduling_failure("overflow"); values_.push_back(value); }
  void push(T&& value) { if(values_.size()>=capacity_) scheduling_failure("overflow"); values_.push_back(std::move(value)); }
  template<class... Args> void emplace(Args&&... args) {
    if(values_.size()>=capacity_) scheduling_failure("overflow"); values_.emplace_back(std::forward<Args>(args)...);
  }
  void pop(T& value) { if(values_.empty()) scheduling_failure("underflow"); value=std::move(values_.front()); values_.pop_front(); }
  bool try_pop(T& value) { if(values_.empty())return false;pop(value);return true; }
  bool empty() const { return values_.empty(); }
  std::ptrdiff_t size() const { return std::ptrdiff_t(values_.size()); }
  void clear() { values_.clear(); }
};
class global_control {
 public:
  enum parameter { max_allowed_parallelism };
  global_control(parameter,std::size_t value) { if(value!=1)scheduling_failure("parallel-request"); }
};
}
