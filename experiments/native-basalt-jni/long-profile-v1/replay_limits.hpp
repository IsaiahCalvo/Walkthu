// SPDX-License-Identifier: MIT
#pragma once
#include <cstddef>
#include <cstdint>
#include <stdexcept>
namespace wb_replay {
constexpr size_t frames=601, raw_signal_capacity=128, paired_capacity=64, camera_capacity=1;
constexpr int64_t camera_ns=250000000, rpc_ns=900000000;
inline void need(bool yes,const char* why){if(!yes)throw std::runtime_error(why);}
inline int64_t age(int64_t host,int64_t start,int64_t source,int64_t origin){
 need(host>=start&&source>=origin,"software-replay-clock-order");
 const auto relative=source-origin;need(host-start>=relative,"source-not-yet-software-available");return host-start-relative;
}
inline void rawCapacity(size_t pairs){need(pairs<=paired_capacity&&pairs*2<=raw_signal_capacity,"raw128-derived64-capacity");}
inline void cameraAge(int64_t elapsed){need(elapsed>=0&&elapsed<=camera_ns,"software-camera250-expired");}
inline void rpc(int64_t elapsed){need(elapsed>=0&&elapsed<=rpc_ns,"native-rpc900-expired");}
}
