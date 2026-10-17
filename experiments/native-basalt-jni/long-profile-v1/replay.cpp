// SPDX-License-Identifier: MIT
// New GNU replay driver only. Original numerical/ABI implementation is linked,
// never copied or replaced. Reuse original bounded immutable-file/grid readers.
#define main wb_historical_file_consumer_main
#include "../full-build/host_consumer.cpp"
#undef main
#include "replay_limits.hpp"
#include <algorithm>
#include <cerrno>
#include <unistd.h>
#include <chrono>
#include <condition_variable>
#include <deque>
#include <mutex>
#include <thread>
using Clock=std::chrono::steady_clock;
static int64_t nowNs(){return std::chrono::duration_cast<std::chrono::nanoseconds>(Clock::now().time_since_epoch()).count();}
static int wire=-1;
static void writeWire(const J& value){
 std::string text=value.dump()+"\n";size_t at=0;
 while(at<text.size()){auto n=write(wire,text.data()+at,text.size()-at);if(n<0&&errno==EINTR)continue;wb::need(n>0,"protocol-write-failed");at+=size_t(n);}
}
struct ReplayFrame{std::string gray,capture;int64_t source;std::vector<wb_imu> past,future;};
struct Callback{size_t index;int64_t receipt;};
struct ReplayQueue{
 std::mutex mutex;std::condition_variable wake;std::deque<Callback> raw,camera;bool stop=false,done=false;std::string failure;
 size_t rawHigh=0,cameraHigh=0;std::vector<int64_t> rawReceipt,cameraReceipt;int64_t maxRawDeliveryGap=0;
 void fail(const char* reason){if(failure.empty())failure=reason;stop=true;wake.notify_all();}
};
static int64_t response(const char* action,int code,const wb_reply& reply,size_t index,int64_t began){
 wb::need(reply.bytes&&reply.length&&reply.length<=WB_MAX_REPLY,"bounded-actual-native-reply");
 auto value=J::parse(std::string(reply.bytes,reply.length));
 writeWire(J{{"protocol","walkthu-gnu-source-paced-core/v1"},{"action",action},{"abi_code",code},{"response",value},{"Android_executed",false},{"native_qualified",false}});
 const auto end=nowNs();writeWire(J{{"protocol","walkthu-gnu-replay-timing/v1"},{"kind","actual-CABI-call"},{"action",action},{"frame_index",index},{"began_steady_ns",std::to_string(began)},{"finished_steady_ns",std::to_string(end)},{"duration_ns",std::to_string(end-began)},{"time_basis","GNU-host-steady-software-replay-only"}});
 if(std::string(action)=="create")wb::need(end-began<=5000000000LL,"native-initialize5000-expired");else wb_replay::rpc(end-began);wb::need(code==0&&reply.code==0,"actual-native-call-failed");return end;
}
int main(int argc,char** argv){
 uint64_t owner=0;ReplayQueue queue;std::thread producer;bool created=false;size_t admitted=0,pumped=0;int protocolFd=-1;
 try{
  wb::need(argc==4,"usage-case-casehash-private-model-parent");
  protocolFd=dup(STDOUT_FILENO);wb::need(protocolFd>=0&&dup2(STDERR_FILENO,STDOUT_FILENO)>=0,"isolate-protocol-from-original-diagnostics");wire=protocolFd;
  auto body=wb::regularFile(argv[1],4*1024*1024);wb::need(wb::sha256(reinterpret_cast<const uint8_t*>(body.data()),body.size())==argv[2],"frozen-case-bytes");
  auto fixture=J::parse(body);wb::need(fixture.is_object()&&fixture.size()==4&&fixture.at("schema")=="walkthu-native-core-case/v1","exact-case-schema");
  const auto& sourceFrames=fixture.at("frames");wb::need(sourceFrames.is_array()&&sourceFrames.size()==wb_replay::frames,"fixed-first601-inputs");
  auto provenance=fixture.at("derivation");file(provenance.at("evidence"),2*1024*1024);
  const auto& model=fixture.at("model");auto cal=file(model.at("calibration"),65536),cfg=file(model.at("config"),65536),decl=file(model.at("declaration"),8192);
  const auto metadata=J::parse(decl);auto sc=metadata.at("source_clock").get<std::string>(),ce=metadata.at("clock_epoch").get<std::string>(),fe=metadata.at("frame_epoch").get<std::string>();wb_scope scope{sc.data(),sc.size(),ce.data(),ce.size(),fe.data(),fe.size()};
  std::vector<ReplayFrame> frames;frames.reserve(wb_replay::frames);std::vector<wb_imu> raw;raw.reserve(wb_replay::frames*16);
  int64_t priorTarget=-1,priorRaw=-1;
  for(size_t index=0;index<sourceFrames.size();++index){
   const auto& f=sourceFrames[index];wb::need(f.is_object()&&f.size()==10&&integer(f.at("ordinal"),600)==index&&f.at("source_valid")==true,"exact-source-frame-shape-ordinal");
   wb::need(integer(f.at("width"),320)==320&&integer(f.at("height"),240)==240&&integer(f.at("row_stride"),320)==320,"unchanged-measured320-profile");
   ReplayFrame x;x.gray=file(f.at("gray"),WB_MAX_GRAY);wb::need(x.gray.size()==76800,"exact-owned-gray-extent");x.capture=f.at("capture_id").get<std::string>();x.source=ns(f.at("source_ns"));wb::label(x.capture.data(),x.capture.size());
   wb::need(x.source>priorTarget&&(priorTarget<0||x.source-priorTarget<=250000000),"unchanged-camera-source-gap250");priorTarget=x.source;
   x.past=grid(f.at("paired_grid"));const auto& batches=f.at("pump_batches");wb::need(batches.is_array()&&batches.size()==1,"exact-first-later-pump");x.future=grid(batches[0]);wb::need(x.future.size()==1&&x.future[0].source_ns>x.source,"one-actual-first-later-source-row");
   wb_replay::rawCapacity(x.past.size()+x.future.size());
   for(const auto& v:x.past){wb::need(v.source_ns<=x.source,"past-only-frame-grid");wb::need(v.source_ns>priorRaw&&(priorRaw<0||v.source_ns-priorRaw<=20000000),"raw-source-order-and-gap20");priorRaw=v.source_ns;raw.push_back(v);}
   wb::need(x.future[0].source_ns>priorRaw&&(priorRaw<0||x.future[0].source_ns-priorRaw<=20000000),"first-later-source-order-and-gap20");priorRaw=x.future[0].source_ns;raw.push_back(x.future[0]);frames.push_back(std::move(x));
  }
  wb::need(!raw.empty(),"real-source-records-required");const auto origin=std::min(frames.front().source,raw.front().source_ns);
  writeWire(J{{"protocol","walkthu-gnu-source-paced-core/v1"},{"input_derivation",provenance},{"input_case_sha256",argv[2]},{"expected_frames",frames.size()},{"physical_accuracy",nullptr},{"camera_imu_mapping_qualification",nullptr}});
  wb_reply reply{};auto began=nowNs();int code=wb_create(argv[3],reinterpret_cast<const uint8_t*>(cal.data()),cal.size(),reinterpret_cast<const uint8_t*>(cfg.data()),cfg.size(),decl.data(),decl.size(),&owner,&reply);created=code==0;response("create",code,reply,0,began);
  began=nowNs();code=wb_creation(owner,&reply);response("creation",code,reply,0,began);
  const auto start=nowNs()+20000000;queue.rawReceipt.resize(raw.size());queue.cameraReceipt.resize(frames.size());
  producer=std::thread([&]{try{
   size_t ri=0,ci=0;int64_t priorReceipt=-1;
   while(ri<raw.size()||ci<frames.size()){
    const bool imu=ri<raw.size()&&(ci==frames.size()||raw[ri].source_ns<=frames[ci].source);const auto source=imu?raw[ri].source_ns:frames[ci].source;
    const auto due=Clock::time_point(std::chrono::nanoseconds(start+source-origin));std::unique_lock<std::mutex> lock(queue.mutex);
    if(queue.wake.wait_until(lock,due,[&]{return queue.stop;}))return;
    const auto receipt=nowNs();
    if(imu){
     if(queue.raw.size()>=wb_replay::paired_capacity){queue.fail("raw128-derived64-mailbox-overflow");return;}
     queue.raw.push_back({ri,receipt});queue.rawReceipt[ri++]=receipt;queue.rawHigh=std::max(queue.rawHigh,queue.raw.size());
     if(priorReceipt>=0)queue.maxRawDeliveryGap=std::max(queue.maxRawDeliveryGap,receipt-priorReceipt);priorReceipt=receipt;
    }else{
     if(queue.camera.size()>=wb_replay::camera_capacity){queue.fail("strict-fixed-cohort-camera-mailbox-overflow");return;}
     queue.camera.push_back({ci,receipt});queue.cameraReceipt[ci++]=receipt;queue.cameraHigh=std::max(queue.cameraHigh,queue.camera.size());
    }
    queue.wake.notify_all();
   }
   std::lock_guard<std::mutex> lock(queue.mutex);queue.done=true;queue.wake.notify_all();
  }catch(...){std::lock_guard<std::mutex> lock(queue.mutex);queue.fail("software-source-producer-exception");}});
  size_t consumed=0;
  for(size_t i=0;i<frames.size();++i){
   auto& f=frames[i];std::vector<wb_imu> batch;int64_t frameReceipt=0;
   {
    std::unique_lock<std::mutex> lock(queue.mutex);queue.wake.wait(lock,[&]{return !queue.failure.empty()||!queue.camera.empty()||queue.done;});wb::need(queue.failure.empty(),queue.failure.c_str());wb::need(!queue.camera.empty()&&queue.camera.front().index==i,"exact-scheduled-camera-identity");frameReceipt=queue.camera.front().receipt;queue.camera.pop_front();
    for(const auto& expected:f.past){wb::need(!queue.raw.empty()&&queue.raw.front().index==consumed&&raw[consumed].source_ns==expected.source_ns,"only-actually-delivered-past-grid");batch.push_back(raw[consumed++]);queue.raw.pop_front();}
   }
   const auto admittedAt=nowNs();wb_replay::cameraAge(wb_replay::age(admittedAt,start,f.source,origin));
   wb_frame frame{WB_BATCH_ABI,320,240,320,f.source,i,reinterpret_cast<const uint8_t*>(f.gray.data()),f.gray.size(),f.capture.data(),f.capture.size(),1,scope};
   began=nowNs();code=wb_submit(owner,&frame,batch.data(),batch.size(),&reply);const auto submitEnd=response("submit",code,reply,i,began);const auto submitWork=submitEnd-began;++admitted;int64_t firstLaterReceipt=0;
   {
    std::unique_lock<std::mutex> lock(queue.mutex);queue.wake.wait_until(lock,Clock::time_point(std::chrono::nanoseconds(admittedAt+100000000)),[&]{return !queue.failure.empty()||!queue.raw.empty()||queue.done;});wb::need(queue.failure.empty(),queue.failure.c_str());wb::need(!queue.raw.empty()&&queue.raw.front().index==consumed&&raw[consumed].source_ns==f.future[0].source_ns,"only-actually-delivered-first-later-grid");firstLaterReceipt=queue.raw.front().receipt;wb::need(firstLaterReceipt<=admittedAt+100000000,"first-later-source-wait100");batch.assign(1,raw[consumed++]);queue.raw.pop_front();
   }
   began=nowNs();code=wb_pump(owner,&scope,batch.data(),batch.size(),&reply);const auto pumpEnd=response("pump",code,reply,i,began);const auto nativeWork=submitWork+pumpEnd-began;wb_replay::rpc(nativeWork);wb::need(pumpEnd-admittedAt<=1000000000,"frame-transaction1000-expired");++pumped;
   writeWire(J{{"protocol","walkthu-gnu-replay-timing/v1"},{"kind","frame-transaction"},{"frame_index",i},{"began_steady_ns",std::to_string(admittedAt)},{"finished_steady_ns",std::to_string(pumpEnd)},{"native_work_ns",std::to_string(nativeWork)},{"first_later_receipt_steady_ns",std::to_string(firstLaterReceipt)}});
   writeWire(J{{"protocol","walkthu-gnu-replay-timing/v1"},{"kind","camera-admission"},{"frame_index",i},{"callback_steady_ns",std::to_string(frameReceipt)},{"admission_steady_ns",std::to_string(admittedAt)},{"software_source_age_ns",std::to_string(wb_replay::age(admittedAt,start,f.source,origin))}});
  }
  {std::lock_guard<std::mutex> lock(queue.mutex);wb::need(queue.failure.empty()&&queue.raw.empty()&&queue.camera.empty()&&consumed==raw.size(),"exact-fixed-cohort-no-silent-drops");queue.stop=true;queue.wake.notify_all();}
  producer.join();began=nowNs();code=wb_close(owner,&reply);response("close",code,reply,frames.size(),began);created=false;
  for(size_t i=0;i<raw.size();++i)writeWire(J{{"protocol","walkthu-gnu-replay-timing/v1"},{"kind","actual-author-paired-row-callback"},{"source_ns",std::to_string(raw[i].source_ns)},{"receipt_steady_ns",std::to_string(queue.rawReceipt[i])},{"raw_signal_records",2},{"ordinal",i}});
  writeWire(J{{"protocol","walkthu-gnu-replay-timing/v1"},{"kind","whole-replay-summary"},{"source_kind","measured-public-preprocessed-gray-and-author-paired-CSV"},{"time_mapping","authored-software-relative-schedule-not-physical-clock-mapping"},{"raw_pair_high_water",queue.rawHigh},{"raw_signal_high_water",queue.rawHigh*2},{"camera_mailbox_high_water",queue.cameraHigh},{"max_observed_paired_callback_gap_ns",std::to_string(queue.maxRawDeliveryGap)},{"replay_start_steady_ns",std::to_string(start)},{"source_origin_ns",std::to_string(origin)},{"scheduled_frames",frames.size()},{"submitted_frames",admitted},{"pump_emissions_requested",pumped},{"raw_rows",raw.size()},{"hardware_capture_and_preprocessing_costs_excluded",true},{"Android_executed",false},{"physical_accuracy",nullptr}});
  writeWire(J{{"protocol","walkthu-gnu-source-paced-core/v1"},{"status","completed-ABI-calls-only"},{"submitted_frames",admitted},{"Android_executed",false},{"tracking_qualification",nullptr},{"native_qualified",false}});close(protocolFd);return 0;
 }catch(const std::exception& e){
  {std::lock_guard<std::mutex> lock(queue.mutex);queue.stop=true;queue.wake.notify_all();}if(producer.joinable())producer.join();
  if(created){wb_reply ignored{};wb_reject(owner,&ignored);}
  if(protocolFd>=0){try{writeWire(J{{"protocol","walkthu-gnu-replay-timing/v1"},{"kind","failed-sticky-no-reentry"},{"reason",e.what()},{"submitted_frames",admitted},{"pumps",pumped},{"native_qualified",false}});}catch(...){}close(protocolFd);}return 1;
 }
}
