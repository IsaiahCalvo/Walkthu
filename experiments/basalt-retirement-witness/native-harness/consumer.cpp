// SPDX-License-Identifier: MIT
// Genuine native batch ABI consumer. No fake kernel, calibration or pairing.
#include "batch.h"
#include "model_store.hpp"
#include "observer_api.h"
#include "io.h"
#include <iostream>
#include <limits>
using J=nlohmann::json;
namespace {
int64_t sourceNs(const J& value){wb::need(value.is_string(),"native-case-exact-ns-string");const auto s=value.get<std::string>();wb::need(!s.empty()&&s.size()<=19&&(s.size()==1||s[0]!='0'),"native-case-canonical-ns");int64_t n=0;for(char c:s){wb::need(c>='0'&&c<='9'&&n<=(INT64_MAX-(c-'0'))/10,"native-case-ns-range");n=n*10+c-'0';}return n;}
uint32_t integer(const J& v,uint32_t cap){wb::need(v.is_number_integer()&&v>=0&&v<=cap,"native-case-nonboolean-bounded-integer");return v.get<uint32_t>();}
std::vector<wb_imu> paired(const J& rows){
 wb::need(rows.is_array()&&rows.size()<=WB_MAX_IMU,"native-explicit-paired-grid-bound");std::vector<wb_imu> result;
 for(const auto& row:rows){wb::need(row.is_array()&&row.size()==7,"native-explicit-paired-grid-row");wb_imu v{};v.source_ns=sourceNs(row[0]);for(int i=0;i<6;++i){wb::need(row[i+1].is_number()&&!row[i+1].is_boolean(),"native-paired-numeric-only");double x=row[i+1].get<double>();wb::need(std::isfinite(x),"native-paired-finite-only");if(i<3)v.accel[i]=x;else v.gyro[i-3]=x;}result.push_back(v);}return result;
}
struct CopiedReply{J parsed;std::string bytes;int abiCode,replyCode;};
CopiedReply copyActual(const wb_reply& r,int code){wb::need(r.bytes&&r.length>0&&r.length<=WB_MAX_REPLY,"native-actual-reply-bounded");const std::string bytes(r.bytes,r.length);const auto parsed=J::parse(bytes);return {parsed,bytes,code,r.code};}
void verifyFreeze(const J& freeze){
 wb::need(freeze.is_object()&&freeze.size()==14&&freeze.at("protocol")=="walkthu-retirement-native-input-freeze/v1"&&
   freeze.at("status")=="input-bytes-frozen-no-kernel-execution"&&freeze.at("files").is_array()&&freeze.at("files").size()<=606&&
   freeze.at("frames").is_number_integer()&&freeze.at("frames")>=1&&freeze.at("frames")<=601&&
   freeze.at("paired_grid_records").is_number_integer()&&freeze.at("paired_grid_records")>=0&&
   freeze.at("configured_maximum_index").is_number_integer()&&
   (freeze.at("configured_maximum_index")==7||freeze.at("configured_maximum_index")==15)&&
   freeze.at("kernel_executed")==false&&freeze.at("GT_used")==false&&freeze.at("physical_accuracy").is_null(),"native-independent-exact-input-freeze");
 for(const auto& pin:freeze.at("files"))retirement_io::frozenFile(pin,16*1024*1024);
}
} // namespace
int main(int argc,char** argv){
 uint64_t owner=0,calls=0,emitted=0,submitted=0;bool closed=false,closeAttempted=false;
 std::string output,step="arguments";J receipt{{"protocol","walkthu-native-retirement-harness-receipt/v1"},{"status","failed-or-incomplete"},{"kernel_disposal_confirmed",false},{"GT_read",false},{"Android_executed",false},{"native_qualified",false},{"physical_accuracy",nullptr},{"provider_recovery_authorized",false}};
 try{
  wb::need(argc==7,"usage-input-freeze-freezeSHA-expectedELFSHA-privateParent-freshOutput-expectedFrames");
  retirement_io::freshDirectory(argv[5]);output=argv[5];step="verify-input";
  const auto freezeBytes=wb::regularFile(argv[1],2*1024*1024);wb::need(retirement_io::sha(freezeBytes)==argv[2],"native-input-freeze-exact-byte-hash");
  const auto freeze=J::parse(freezeBytes);verifyFreeze(freeze);const auto caseBytes=retirement_io::frozenFile(freeze.at("case"),16*1024*1024);const auto fixture=J::parse(caseBytes);
  wb::need(fixture.is_object()&&fixture.size()==4&&fixture.at("schema")=="walkthu-native-core-case/v1","native-exact-case-schema");
  const auto& frames=fixture.at("frames");wb::need(frames.is_array()&&!frames.empty()&&frames.size()<=601&&frames.size()==freeze.at("frames"),"native-all-frozen-frames-1-to601");
  const auto expected=sourceNs(J(std::string(argv[6])));wb::need(uint64_t(expected)==frames.size(),"native-prospective-planned-frame-denominator");
  const auto& model=fixture.at("model");wb::need(model.is_object()&&model.size()==3,"native-model-triplet");
  std::set<std::string> declared,wanted;for(const auto& pin:freeze.at("files"))wb::need(declared.insert(pin.dump()).second,"native-freeze-unique-file-pin");
  wanted.insert(freeze.at("case").dump());for(const auto& entry:model.items())wanted.insert(entry.value().dump());wanted.insert(fixture.at("derivation").at("evidence").dump());
  for(const auto& f:frames)wanted.insert(f.at("gray").dump());wb::need(declared==wanted,"native-freeze-complete-reference-closure");

  const auto cal=retirement_io::frozenFile(model.at("calibration"),65536),cfg=retirement_io::frozenFile(model.at("config"),65536),declaration=retirement_io::frozenFile(model.at("declaration"),8192);
  const auto configured=J::parse(cfg).at("value0").at("config.vio_max_iterations");wb::need(configured.is_number_integer()&&configured==freeze.at("configured_maximum_index"),"native-frozen-maximum-matches-actual-config");
  const auto d=J::parse(declaration);const auto clock=d.at("source_clock").get<std::string>(),clockEpoch=d.at("clock_epoch").get<std::string>(),frameEpoch=d.at("frame_epoch").get<std::string>();const wb_scope scope{clock.data(),clock.size(),clockEpoch.data(),clockEpoch.size(),frameEpoch.data(),frameEpoch.size()};
  retirement_io::ExclusiveStream journal(output+"/journal.jsonl"),abi(output+"/actual-abi.jsonl");
  auto log=[&](const char* action,const CopiedReply& reply){abi.stream()<<J{{"action",action},{"abi_code",reply.abiCode},{"reply_code",reply.replyCode},{"response",reply.parsed}}.dump()<<'\n'<<std::flush;wb::need(bool(abi.stream()),"native-actual-response-archive-write");wb::need(reply.abiCode==0&&reply.replyCode==0,"native-real-ABI-call-failure");};
  auto observe=[&](const CopiedReply& reply,int64_t target,bool& frameEmitted){
    if(reply.parsed.at("status")=="emitted"){
      wb::need(!frameEmitted&&sourceNs(reply.parsed.at("diagnostic_output").at("target_ns"))==target,"native-one-current-target-emission");
      // This returns only after drain+write+flush. No next ABI/kernel call is made on false.
      step="record";retirement_native::recordActualEmission(owner,retirement_io::sha(reply.bytes));frameEmitted=true;++emitted;
    }
  };
  wb_reply raw{};step="create";
  int code=wb_create(argv[4],reinterpret_cast<const uint8_t*>(cal.data()),cal.size(),reinterpret_cast<const uint8_t*>(cfg.data()),cfg.size(),declaration.data(),declaration.size(),&owner,&raw);++calls;auto created=copyActual(raw,code);log("create",created);
  step="creation";code=wb_creation(owner,&raw);++calls;const auto actualCreation=copyActual(raw,code);log("creation",actualCreation);
  wb::need(actualCreation.bytes==created.bytes,"native-copied-creation-stable-before-first-frame");retirement_io::writeFresh(output+"/creation.json",actualCreation.bytes);
  receipt["input_freeze_sha256"]=argv[2];receipt["input_case_sha256"]=freeze.at("case").at("sha256");receipt["actual_loaded_ELF_sha256"]=argv[3];receipt["creation_sha256"]=retirement_io::sha(actualCreation.bytes);receipt["planned_frames"]=expected;
  step="bind";retirement_native::bindAfterActualCreation(owner,argv[3],receipt.at("creation_sha256").get<std::string>(),argv[2],journal.stream(),128*1024*1024);
  for(size_t ordinal=0;ordinal<frames.size();++ordinal){
    const auto& f=frames[ordinal];wb::need(f.is_object()&&f.size()==10&&integer(f.at("ordinal"),600)==ordinal&&f.at("source_valid").is_boolean(),"native-full-chronological-frame-no-selection");
    const auto gray=retirement_io::frozenFile(f.at("gray"),4*WB_MAX_GRAY),capture=f.at("capture_id").get<std::string>();const auto target=sourceNs(f.at("source_ns"));
    wb_frame frame{WB_BATCH_ABI,integer(f.at("width"),320),integer(f.at("height"),240),integer(f.at("row_stride"),16384),target,ordinal,reinterpret_cast<const uint8_t*>(gray.data()),gray.size(),capture.data(),capture.size(),f.at("source_valid").get<bool>()?1u:0u,scope};
    auto grid=paired(f.at("paired_grid"));step="submit";code=wb_submit(owner,&frame,grid.data(),grid.size(),&raw);++calls;auto returned=copyActual(raw,code);log("submit",returned);++submitted;bool frameEmitted=false;observe(returned,target,frameEmitted);
    wb::need(f.at("pump_batches").is_array()&&f.at("pump_batches").size()<=4,"native-only-declared-bounded-pump-inputs");
    for(const auto& rows:f.at("pump_batches")){grid=paired(rows);step="pump";code=wb_pump(owner,&scope,grid.data(),grid.size(),&raw);++calls;returned=copyActual(raw,code);log("pump",returned);observe(returned,target,frameEmitted);}
    wb::need(frameEmitted&&emitted==ordinal+1,"native-frame-witness-must-be-written-before-next-frame");
  }
  step="close";closeAttempted=true;code=wb_close(owner,&raw);++calls;const auto actualClose=copyActual(raw,code);log("close",actualClose);
  wb::need(actualClose.parsed.at("status")=="destroyed","native-actual-destroy-return-required");closed=true;
  step="seal";const auto final=retirement_native::sealAfterActualClose(owner,retirement_io::sha(actualClose.bytes),frames.size());retirement_io::writeFresh(output+"/final-witness.json",final.dump()+"\n");
  step="postcheck";journal.close();abi.close();verifyFreeze(freeze);
  wb::need(retirement_io::sha(wb::regularFile(argv[1],2*1024*1024))==argv[2]&&wb::selfElfDigest()==argv[3],"native-postclose-freeze-and-ELF-identity");
  receipt["status"]="completed-causal-observation-only";receipt["kernel_disposal_confirmed"]=true;receipt["actual_continuity_retirement_complete"]=final.at("actual_continuity_retirement_complete");receipt["ledger"]=final.at("witness").at("lifetime");
 }catch(const std::exception& e){
  (void)e;receipt["status"]="failed-or-incomplete";receipt["error"]="native-harness-failed";receipt["failure_step"]=step;
  if(owner&&!closed&&!closeAttempted){closeAttempted=true;wb_reply reply{};const int code=wb_close(owner,&reply);++calls;if(code==0&&reply.code==0&&reply.bytes){try{closed=J::parse(std::string(reply.bytes,reply.length)).at("status")=="destroyed";}catch(...){}}}
  receipt["kernel_disposal_confirmed"]=closed;
  if(!output.empty()){try{retirement_io::writeFresh(output+"/failure-witness.json",retirement_native::snapshotForFailure().dump()+"\n");}catch(...){}}
 }
 receipt["actual_ABI_calls"]=calls;receipt["submitted_frames"]=submitted;receipt["emitted_and_journaled_frames"]=emitted;receipt["actual_close_attempted"]=closeAttempted;
 const bool passed=receipt.at("status")=="completed-causal-observation-only"&&closed;
 try{
  wb::need(!output.empty(),"native-terminal-output-required");
  J files=J::object();for(const auto* name:{"creation.json","journal.jsonl","actual-abi.jsonl","final-witness.json","failure-witness.json"}){const std::string path=output+"/"+name;if(std::filesystem::exists(path))files[name]=retirement_io::filePin(path,128*1024*1024);}
  receipt["outputs"]=files;retirement_io::writeFresh(output+"/receipt.json",receipt.dump(2)+"\n");const auto receiptPin=retirement_io::filePin(output+"/receipt.json",2*1024*1024);
  J terminal{{"protocol","walkthu-native-retirement-harness-terminal/v1"},{"status",passed?"passed-observation-only":"failed"},{"receipt_sha256",receiptPin.at("sha256")},{"kernel_disposal_confirmed",closed},{"outer_exit0_required",true},{"outer_owned_cleanup_required",true},{"physical_accuracy",nullptr}};
  retirement_io::writeFresh(output+"/terminal.json",terminal.dump(2)+"\n");const auto terminalPin=retirement_io::filePin(output+"/terminal.json",65536);
  wb::need(retirement_io::filePin(output+"/receipt.json",2*1024*1024).at("sha256")==receiptPin.at("sha256"),"native-postwrite-receipt-hash-stable");
  for(const auto& entry:files.items()){const auto actual=retirement_io::filePin(entry.value().at("path").get<std::string>(),128*1024*1024);wb::need(actual==entry.value(),"native-postterminal-output-hashes-stable");}
  std::cout<<J{{"protocol",terminal.at("protocol")},{"status",terminal.at("status")},{"receipt_sha256",receiptPin.at("sha256")},{"terminal_sha256",terminalPin.at("sha256")},{"kernel_disposal_confirmed",closed}}.dump()<<'\n'<<std::flush;
  wb::need(bool(std::cout),"native-terminal-stdout-flush");return passed?0:1;
 }catch(...){return 1;}
}
