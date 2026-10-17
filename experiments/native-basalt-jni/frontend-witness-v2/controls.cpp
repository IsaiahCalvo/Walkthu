// SPDX-License-Identifier: MIT
// AUTHORED helper ownership/bounds checks. No estimator, fake kernel or Android.
#include "witness.hpp"
#include <functional>
#include <iostream>
#include <limits>
using J=nlohmann::json;
struct Fixture{
 std::vector<uint8_t> pixels=std::vector<uint8_t>(4096,7);
 wb_frame frame{WB_BATCH_ABI,64,64,64,1000,0,pixels.data(),pixels.size(),"capture",7,1,{"clock",5,"epoch",5,"world",5}};
 J front{{"status","processed"},{"source_ns","1000"},{"ordinal",0},{"capture_id","capture"},{"scope",{{"source_clock","clock"},{"clock_epoch","epoch"},{"frame_epoch","world"}}},{"full_affine_state_retained",true},{"native_acquisition_qualified",false},{"affines",J::array({J::array({0,J::array({1.,0.,0.,1.,2.,3.})})})}};
 J context{{"source_clock","clock"},{"clock_epoch","epoch"},{"frame_epoch","world"},{"artifact_sha256",std::string(64,'a')}};
 J registration{{"complete",true}};
 J witness(){wb2::OwnedFrame own(frame);return wb2::snapshot(own,front,context,registration);}
};
static void reject(std::function<void()> body){bool failed=false;try{body();}catch(const std::exception&){failed=true;}wb::need(failed,"authored-invalid-input-was-accepted");}
int main(){size_t count=0;auto check=[&](const char* name,std::function<void()> f){f();count++;std::cout<<"ok "<<name<<'\n';};
 check("ID-zero-preserved",[]{Fixture f;auto w=J::parse(f.witness().at("body_utf8").get<std::string>());wb::need(w.at("camera_keys")==J::array({J::array({0})}),"zero-ID");});
 check("owned-gray-survives-source-mutation",[]{Fixture f;wb2::OwnedFrame own(f.frame);auto before=own.graySha256();f.pixels[0]=99;wb::need(own.graySha256()==before,"owned-gray-mutated");});
 check("owned-affines-survive-front-mutation",[]{Fixture f;auto w=f.witness();auto before=w.dump();f.front["affines"][0][1][4]=99;wb::need(w.dump()==before,"owned-affines-mutated");});
 check("witness-hash-is-exact-body-UTF8",[]{Fixture f;auto w=f.witness();auto body=w.at("body_utf8").get<std::string>();wb::need(w.at("sha256")==wb::sha256(reinterpret_cast<const uint8_t*>(body.data()),body.size()),"body-digest");});
 check("affine-hash-is-exact-original-bytes",[]{Fixture f;auto b=J::parse(f.witness().at("body_utf8").get<std::string>());auto a=b.at("affines_utf8").get<std::string>();wb::need(b.at("affines_sha256")==wb::sha256(reinterpret_cast<const uint8_t*>(a.data()),a.size()),"affine-digest");});
 check("full-six-affine-values-retained",[]{Fixture f;auto b=J::parse(f.witness().at("body_utf8").get<std::string>());wb::need(J::parse(b.at("affines_utf8").get<std::string>())==f.front.at("affines"),"six-affine-values");});
 check("wrong-target-rejected",[]{Fixture f;f.front["source_ns"]="1001";reject([&]{f.witness();});});
 check("wrong-capture-rejected",[]{Fixture f;f.front["capture_id"]="foreign";reject([&]{f.witness();});});
 check("wrong-ordinal-rejected",[]{Fixture f;f.front["ordinal"]=1;reject([&]{f.witness();});});
 check("foreign-source-clock-rejected",[]{Fixture f;f.front["scope"]["source_clock"]="foreign";reject([&]{f.witness();});});
 check("not-full-affine-state-rejected",[]{Fixture f;f.front["full_affine_state_retained"]=false;reject([&]{f.witness();});});
 check("duplicate-key-rejected",[]{Fixture f;f.front["affines"].push_back(f.front["affines"][0]);reject([&]{f.witness();});});
 check("negative-ID-rejected",[]{Fixture f;f.front["affines"][0][0]=-1;reject([&]{f.witness();});});
 check("overflow-ID-rejected",[]{Fixture f;f.front["affines"][0][0]=2147483648LL;reject([&]{f.witness();});});
 check("nonfinite-affine-rejected",[]{Fixture f;f.front["affines"][0][1][0]=std::numeric_limits<double>::infinity();reject([&]{f.witness();});});
 check("missing-affine-value-rejected",[]{Fixture f;f.front["affines"][0][1].erase(5);reject([&]{f.witness();});});
 check("513-key-overflow-rejected",[]{Fixture f;f.front["affines"]=J::array();for(int i=0;i<513;i++)f.front["affines"].push_back(J::array({i,J::array({1,0,0,1,0,0})}));reject([&]{f.witness();});});
 check("short-row-stride-rejected-before-read",[]{Fixture f;f.frame.row_stride=63;reject([&]{f.witness();});});
 check("null-gray-rejected-before-read",[]{Fixture f;f.frame.gray=nullptr;reject([&]{f.witness();});});
 check("short-gray-capacity-rejected-before-read",[]{Fixture f;f.frame.gray_capacity=4095;reject([&]{f.witness();});});
 check("out-of-profile-dimensions-rejected",[]{Fixture f;f.frame.width=321;reject([&]{f.witness();});});
 check("non-ASCII-input-label-rejected",[]{Fixture f;f.frame.capture_id="bad\n";f.frame.capture_id_bytes=4;reject([&]{f.witness();});});
 check("backend-reply-preserved-separately",[]{Fixture f;auto w=f.witness();auto e=J::parse(wb2::envelope("{\"status\":\"waiting-imu\"}",w));wb::need(e.at("backend_reply")==J{{"status","waiting-imu"}}&&e.at("frontend_witness")==w,"separate-actual-backend-reply");});
 check("metadata-copy-survives-caller-frame-mutation",[]{Fixture f;wb2::OwnedFrame own(f.frame);f.frame.source_ns=2000;f.frame.ordinal=2;auto w=J::parse(wb2::snapshot(own,f.front,f.context,f.registration).at("body_utf8").get<std::string>());wb::need(w.at("source_ns")=="1000"&&w.at("ordinal")==0,"owned-input-metadata");});
 check("padded-gray-stride-is-explicitly-packed",[]{Fixture f;std::vector<uint8_t> padded(65*64,19);for(size_t y=0;y<64;y++)for(size_t x=0;x<64;x++)padded[y*65+x]=7;f.frame.gray=padded.data();f.frame.row_stride=65;f.frame.gray_capacity=padded.size();auto b=J::parse(f.witness().at("body_utf8").get<std::string>());wb::need(b.at("source_row_stride")==65&&b.at("owned_gray_sha256")==wb::sha256(f.pixels.data(),f.pixels.size()),"packed-row-identity");});
 std::cout<<"authored_contract_checks="<<count<<" estimator_executed=false native_qualified=false\n";return count==25?0:1;
}
