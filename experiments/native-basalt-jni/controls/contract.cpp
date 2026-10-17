// SPDX-License-Identifier: MIT
// Authored boundary fixtures. No fake Android/estimator/pose implementation.
#include "contract.hpp"
#include "sha256.hpp"
#include "reply_buffer.hpp"
#include <functional>
#include <iostream>
#include <limits>
#include <vector>
#include <sys/wait.h>
int main(){
 unsigned passed=0;auto check=[&](const char* name,std::function<void()> fn){try{fn();std::cout<<"ok "<<++passed<<" - "<<name<<'\n';}catch(const std::exception& e){std::cerr<<"FAIL "<<name<<": "<<e.what()<<'\n';throw;}};
 auto rejects=[](auto fn){bool caught=false;try{fn();}catch(const std::exception&){caught=true;}wb::need(caught,"expected-contract-rejection");};
 check("SHA256 empty",[]{wb::need(wb::sha256(nullptr,0)=="e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855","empty-vector");});
 check("SHA256 abc",[]{auto p=reinterpret_cast<const uint8_t*>("abc");wb::need(wb::sha256(p,3)=="ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad","abc-vector");});
 check("SHA256 multiblock",[]{std::string p(1000,'a');wb::need(wb::sha256(reinterpret_cast<const uint8_t*>(p.data()),p.size())=="41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3","multiblock-vector");});
 check("foreign-thread response cannot invalidate borrowed bytes",[]{
  const std::string original(8192,'a');const auto borrowed=wb::publishReply(original,0);
  bool otherValid=false;std::thread other([&]{const std::string failure(16384,'b');
   const auto reply=wb::publishReply(failure,-1);otherValid=reply.code==-1&&std::string(reply.bytes,reply.length)==failure;
  });other.join();
  wb::need(otherValid&&borrowed.code==0&&std::string(borrowed.bytes,borrowed.length)==original,"cross-thread-reply-lifetime");
  const auto replacement=wb::publishReply("next-same-thread",-1);
  wb::need(replacement.code==-1&&std::string(replacement.bytes,replacement.length)=="next-same-thread","same-thread-next-response");
 });
 wb::Contract c;c.claim();std::vector<uint8_t> pixels(160*120);wb_frame frame{WB_BATCH_ABI,160,120,160,9007199254740993LL,0,pixels.data(),pixels.size(),"authored-capture",16,1};
 wb_imu im{9007199254740993LL,{0,0,9.81},{0,0,0}};
 wb_scope scope{"authored-native-ns",18,"epoch-1",7,"frame-1",7};
 check("exact declared scope",[&]{wb::checkScope(scope,"authored-native-ns","epoch-1","frame-1");});
 check("foreign clock",[&]{rejects([&]{wb::checkScope(scope,"other","epoch-1","frame-1");});});
 check("foreign clock epoch",[&]{rejects([&]{wb::checkScope(scope,"authored-native-ns","epoch-2","frame-1");});});
 check("foreign frame epoch",[&]{rejects([&]{wb::checkScope(scope,"authored-native-ns","epoch-1","frame-2");});});
 check("exact int64 above Double domain",[&]{c.owner(1);c.batch(&im,1);c.frame(frame,160,120);wb::need(im.source_ns==9007199254740993LL,"lost-source-bits");});
 check("maximum int64 retained",[&]{auto t=im;t.source_ns=INT64_MAX;c.batch(&t,1);});
 check("foreign handle",[&]{rejects([&]{c.owner(2);});});
 check("second create requires process",[&]{rejects([&]{c.claim();});});
 check("null nonempty IMU",[&]{rejects([&]{c.batch(nullptr,1);});});
 check("empty IMU pump allowed",[&]{c.batch(nullptr,0);});
 check("oversize batch",[&]{rejects([&]{c.batch(&im,129);});});
 check("rollback IMU",[&]{auto t=im;t.source_ns=-1;rejects([&]{c.batch(&t,1);});});
 check("duplicate IMU",[&]{wb_imu t[2]={im,im};rejects([&]{c.batch(t,2);});});
 check("nonfinite acceleration",[&]{auto t=im;t.accel[1]=std::numeric_limits<double>::infinity();rejects([&]{c.batch(&t,1);});});
 check("nonfinite gyro",[&]{auto t=im;t.gyro[0]=std::numeric_limits<double>::quiet_NaN();rejects([&]{c.batch(&t,1);});});
 check("declared model mismatch",[&]{rejects([&]{c.frame(frame,240,240);});});
 check("truncated gray",[&]{auto f=frame;f.gray_capacity--;rejects([&]{c.frame(f,160,120);});});
 check("stride under width",[&]{auto f=frame;f.row_stride=159;rejects([&]{c.frame(f,160,120);});});
 check("padded stride exact extent",[&]{auto f=frame;std::vector<uint8_t> p(120*164);f.gray=p.data();f.gray_capacity=p.size();f.row_stride=164;c.frame(f,160,120);});
 check("negative frame time",[&]{auto f=frame;f.source_ns=-1;rejects([&]{c.frame(f,160,120);});});
 check("ordinal must be current",[&]{auto f=frame;f.ordinal=1;rejects([&]{c.frame(f,160,120);});});
 check("unknown source-valid enum",[&]{auto f=frame;f.source_valid=2;rejects([&]{c.frame(f,160,120);});});
 check("embedded capture control",[&]{auto f=frame;f.capture_id="a\0b";f.capture_id_bytes=3;rejects([&]{c.frame(f,160,120);});});
 check("foreign worker thread",[&]{bool denied=false;std::thread t([&]{try{c.owner(1);}catch(...){denied=true;}});t.join();wb::need(denied,"thread-owner");});
 check("forked process cannot borrow owner",[&]{auto child=fork();wb::need(child>=0,"fork-control");if(child==0){try{c.owner(1);_exit(2);}catch(...){_exit(0);}}int status=0;wb::need(waitpid(child,&status,0)==child&&WIFEXITED(status)&&WEXITSTATUS(status)==0,"process-owner");});
 check("committed source timestamps cannot be replayed",[&]{auto other=c;other.last_imu=im.source_ns;other.last_frame=frame.source_ns;other.frames=1;rejects([&]{other.batch(&im,1);});auto f=frame;f.ordinal=1;rejects([&]{other.frame(f,160,120);});});
 check("poison cannot recover",[&]{c.poison();rejects([&]{c.owner(1);});rejects([&]{c.claim();});});
 check("precreate codec failure seals process",[&]{wb::Contract owner;owner.poison();rejects([&]{owner.claim();});});
 check("missing reply poisons fresh and active C boundary owners",[&]{wb::Contract fresh;wb::need(!wb::replyAvailable(fresh,nullptr),"null-reply");rejects([&]{fresh.claim();});wb::Contract active;active.claim();wb::need(!wb::replyAvailable(active,nullptr),"null-reply-active");rejects([&]{active.owner(1);});});
 check("zero-handle codec failure always reaches poisoning handler",[&]{for(bool active:{false,true}){wb::Contract owner;if(active)owner.claim();unsigned calls=0;wb::codecFailure(0,[&](uint64_t handle,wb_reply*){wb::need(handle==0,"original-zero-handle");++calls;owner.poison();return -1;});wb::need(calls==1,"failure-handler-called-for-zero");rejects([&]{if(active)owner.owner(1);else owner.claim();});}});
 std::cout<<"authored_contract_checks="<<passed<<" estimator_executed=false native_qualified=false\n";
}
