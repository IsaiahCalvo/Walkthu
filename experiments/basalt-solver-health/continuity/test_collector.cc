// Original Walkthu authored collector controls. MIT; see ../LICENSE.
#include "continuity_collector.h"
#include <cassert>
#include <iostream>
using Json=nlohmann::json;
using walkthu_continuity::Collector;
int main() {
  unsigned checks=0;
  auto check=[&](bool x){assert(x);++checks;};
  int owner=0;
  const Json scope{{"source_clock","authored-clock"},{"clock_epoch","clock-1"},{"frame_epoch","world-1"}};
  const Json context{{"calibration_sha256",std::string(64,'a')},{"config_sha256",std::string(64,'b')},{"image_processing_identity","authored-test-only"}};
  Collector c;check(c.start(&owner));c.event(&owner,1,-1,1,-1,true,true,0);
  const auto registration=c.registration(&owner,7,8,1,scope,context);
  check(registration.at("complete")==true);check(registration.at("frame_sequence_at_registration")==0);
  check(registration.at("initialization_count")==1);check(registration.at("world_establishment_count")==0);
  check(registration.at("source_owned_engine_generation")=="1");
  c.event(&owner,1,100,2,-1,true,true,0);c.event(&owner,1,100,3,-1,true,true,0);c.event(&owner,1,100,7,-1,true,true,0);
  Json observer{{"metadata_complete",true},{"target_ns","100"},{"consumed_raw_imu_ns","101"},
    {"local_instance_epoch","7"},{"source_emission_revision",0},
    {"optimizer_begin",{{"attempted",false}}},{"optimizer_finish",nullptr}};
  Json geometry=context;geometry["diagnostic_owner_epoch"]="8";
  auto seal=c.seal(&owner,100,observer,1,scope,geometry);
  check(seal.at("complete")==true);check(seal.at("frame_sequence")=="1");
  check(seal.at("consumed_raw_imu_ns")=="101");check(seal.at("physical_same_world").is_null());
  check(seal.at("provider_recovery_authorized")==false);
  auto wrong=observer;wrong["local_instance_epoch"]="9";check(c.seal(&owner,100,wrong,1,scope,geometry).at("complete")==false);
  wrong=observer;wrong["metadata_complete"]=false;check(c.seal(&owner,100,wrong,1,scope,geometry).at("complete")==false);
  wrong=observer;wrong["source_emission_revision"]=1;check(c.seal(&owner,100,wrong,1,scope,geometry).at("complete")==false);
  auto wrongGeometry=geometry;wrongGeometry["config_sha256"]=std::string(64,'c');
  check(c.seal(&owner,100,observer,1,scope,wrongGeometry).at("complete")==false);
  check(c.seal(&owner,100,observer,2,scope,geometry).at("complete")==false);
  c.event(&owner,1,200,3,-1,true,true,0);
  for(int i=0;i<2;++i){c.event(&owner,1,200,4,i,true,true,64);c.event(&owner,1,200,i?6:5,i,true,true,64);}
  c.event(&owner,1,200,7,-1,true,true,0);
  observer["target_ns"]="200";observer["consumed_raw_imu_ns"]="201";
  observer["optimizer_begin"]={{"attempted",true}};
  observer["optimizer_finish"]={{"iterations",2},{"rejected_iterations",1}};
  seal=c.seal(&owner,200,observer,1,scope,geometry);
  check(seal.at("complete")==true);check(seal.at("backup_trials")==2);
  check(seal.at("accepted_trials")==1);check(seal.at("exact_public_state_equal_restores")==1);
  c.event(&owner,2,300,3,-1,true,true,0);
  check(c.seal(&owner,200,observer,1,scope,geometry).at("complete")==false);
  auto retired=c.retirement(&owner);check(retired.at("retired")==true);check(retired.at("complete")==false);
  check(retired.at("last_frame_sequence")=="2");check(c.seal(&owner,200,observer,1,scope,geometry).is_null());check(c.start(&owner));c.event(&owner,2,-1,1,-1,true,true,0);
  const auto next=c.registration(&owner,9,10,2,scope,context);
  check(next.at("complete")==true);check(next.at("engine_generation")!=registration.at("engine_generation"));
  check(next.at("source_owned_engine_generation")!=registration.at("source_owned_engine_generation"));
  c.event(&owner,1,100,2,-1,true,true,0); // Late callback from prior lifetime at reused address.
  check(c.registration(&owner,9,10,2,scope,context).is_null());
  Collector missing;check(missing.seal(&owner,100,observer,1,scope,geometry).is_null());
  missing.event(&owner,1,-1,1,-1,true,true,0);check(!missing.start(&owner));
  Collector clean;check(clean.start(&owner));clean.event(&owner,1,-1,1,-1,true,true,0);
  check(clean.registration(&owner,1,1,1,scope,context).at("complete")==true);
  check(clean.retirement(&owner).at("complete")==true);check(clean.retirement(&owner).is_null());
  Collector unknownModel;check(unknownModel.start(&owner));unknownModel.event(&owner,1,-1,1,-1,true,true,0);
  auto noModel=context;noModel["calibration_sha256"]="";
  check(unknownModel.registration(&owner,1,1,1,scope,noModel).at("complete")==false);
  std::cout<<"{\"authored_collector_assertions\":"<<checks<<",\"physical_qualified\":false}\n";
}
