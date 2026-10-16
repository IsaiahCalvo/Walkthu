// Original MIT scheduling controls, not an estimator substitute.
#include "shim/tbb/serial.h"
#include <string>
#define REQUIRE(value) do { if (!(value)) return 1; } while(false)
int main(int argc,char**argv) {
  tbb::concurrent_bounded_queue<int> q;q.set_capacity(2);
  if(argc>1 && std::string(argv[1])=="underflow"){int x;q.pop(x);return 8;}
  q.push(3);q.emplace(5);
  if(argc>1 && std::string(argv[1])=="overflow"){q.push(7);return 9;}
  int x;q.pop(x);REQUIRE(x==3);REQUIRE(q.try_pop(x)&&x==5);REQUIRE(!q.try_pop(x));
  int visits=0,sum=4;
  tbb::parallel_for(tbb::blocked_range<int>(2,7),[&](const auto&r){for(int i=r.begin();i<r.end();i++){sum+=i;visits++;}});
  REQUIRE(visits==5&&sum==24);
  int reduced=tbb::parallel_reduce(tbb::blocked_range<int>(2,7),4,[](const auto&r,int initial){for(int i=r.begin();i<r.end();i++)initial+=i;return initial;},std::plus<int>());
  REQUIRE(reduced==24);std::puts("{\"serial_queue_and_full_range_controls\":true}");
}
