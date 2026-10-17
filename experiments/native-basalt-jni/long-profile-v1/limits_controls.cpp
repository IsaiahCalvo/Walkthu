// SPDX-License-Identifier: MIT
// Authored capacity/timing boundary controls only; no estimator/fake kernel.
#include "replay_limits.hpp"
#include <functional>
#include <iostream>
int main(){int count=0;auto reject=[&](std::function<void()> f){bool threw=false;try{f();}catch(const std::exception&){threw=true;}if(!threw)throw std::runtime_error("bad-input-accepted");++count;};
 wb_replay::rawCapacity(64);++count;reject([]{wb_replay::rawCapacity(65);});
 wb_replay::cameraAge(250000000);++count;reject([]{wb_replay::cameraAge(250000001);});reject([]{wb_replay::cameraAge(-1);});
 wb_replay::rpc(900000000);++count;reject([]{wb_replay::rpc(900000001);});reject([]{wb_replay::rpc(-1);});
 if(wb_replay::age(150,100,70,20)!=0)throw std::runtime_error("exact-relative-age");++count;
 reject([]{wb_replay::age(149,100,70,20);});reject([]{wb_replay::age(99,100,20,20);});reject([]{wb_replay::age(150,100,19,20);});
 std::cout<<"authored_limit_controls="<<count<<"\n";return count==12?0:1;}
