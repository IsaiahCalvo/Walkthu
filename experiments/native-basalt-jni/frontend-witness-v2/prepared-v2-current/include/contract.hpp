// SPDX-License-Identifier: MIT
#pragma once
#include "batch.h"
#include <cmath>
#include <cstring>
#include <stdexcept>
#include <string>
#include <thread>
#include <unistd.h>
namespace wb {
inline void need(bool v,const char* why){if(!v)throw std::runtime_error(why);}
inline std::string label(const char* p,size_t n){
 need(p&&n>0&&n<=256,"bounded-label");
 for(size_t i=0;i<n;++i)need(p[i]>=32&&p[i]<=126,"ascii-label");
 return std::string(p,n);
}
inline void checkScope(const wb_scope& s,const std::string& clock,const std::string& ce,const std::string& fe){
 need(label(s.source_clock,s.source_clock_bytes)==clock&&label(s.clock_epoch,s.clock_epoch_bytes)==ce&&label(s.frame_epoch,s.frame_epoch_bytes)==fe,"current-native-source-clock-frame-scope");
}
struct Contract {
 bool attempted=false,active=false,failed=false,closed=false;
 pid_t process=0; std::thread::id thread; uint64_t handle=0,frames=0;
 int64_t last_imu=-1,last_frame=-1;
 void claim(){
  need(!attempted&&!failed&&!closed,"fresh-private-process-required");attempted=true;
  process=getpid();thread=std::this_thread::get_id();handle=1;active=true;
 }
 void owner(uint64_t h)const{
  need(attempted&&active&&!failed&&!closed&&h==handle&&getpid()==process&&std::this_thread::get_id()==thread,"retired-or-foreign-owner");
 }
 void batch(const wb_imu* p,size_t n)const{
  need(n<=WB_MAX_IMU&&(n==0||p),"bounded-imu-batch");int64_t previous=last_imu;
  for(size_t i=0;i<n;++i){need(p[i].source_ns>=0&&p[i].source_ns>previous,"strict-paired-source-clock");
   for(double x:p[i].accel)need(std::isfinite(x),"finite-acceleration");
   for(double x:p[i].gyro)need(std::isfinite(x),"finite-angular-rate");previous=p[i].source_ns;
  }
 }
 void frame(const wb_frame& f,uint32_t width,uint32_t height)const{
  need(f.abi==WB_BATCH_ABI&&f.source_valid<=1,"frame-contract");
  need(f.source_ns>=0&&f.source_ns>last_frame&&f.ordinal==frames,"strict-frame-clock-and-ordinal");
  need(f.width==width&&f.height==height&&width>=64&&width<=320&&height>=64&&height<=240,"exact-model-dimensions");
  need(f.gray&&f.row_stride>=width&&f.row_stride<=16384,"gray-stride");
  const uint64_t end=uint64_t(height-1)*f.row_stride+width;
  need(end<=f.gray_capacity&&f.gray_capacity<=4*WB_MAX_GRAY,"gray-capacity");label(f.capture_id,f.capture_id_bytes);
 }
 void poison()noexcept{failed=true;active=false;}
};
inline bool replyAvailable(Contract& owner,wb_reply* reply)noexcept{
 if(reply)return true;owner.poison();return false;
}
// JNI codec failures are fatal even before a valid handle was decoded. Keep
// this shared path independent of the handle's truthiness.
template<class Reject>inline void codecFailure(uint64_t handle,Reject reject){
 wb_reply ignored{};reject(handle,&ignored);
}
}
