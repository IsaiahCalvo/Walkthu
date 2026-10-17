// SPDX-License-Identifier: MIT
#include "serialize.h"
#include <iostream>
#include <limits>
#include <stdexcept>
using namespace walkthu_retirement;
static void need(bool ok){if(!ok)throw std::runtime_error("authored serializer control");}
int main(){
  Number missing;auto j=numberJson(missing);need(j["available"]==false&&j["value"].is_null()&&j["finite"].is_null());
  Number nan{true,false,std::numeric_limits<double>::quiet_NaN()};j=numberJson(nan);need(j["available"]==true&&j["finite"]==false&&j["value"].is_null()&&j["nonfinite"]=="nan");
  Number inf{true,false,std::numeric_limits<double>::infinity()};need(numberJson(inf)["nonfinite"]=="positive-infinity");
  Values bad;bad.reasonPresent=true;bad.reasonBytes=9999;need(valuesJson(bad)["source_reason"].is_null());
  int owner;Binding b{&owner,1,1,1,1,7,std::string(64,'a'),std::string(64,'b'),std::string(64,'c'),std::string(64,'d'),std::string(64,'e'),"authored-processing-v1","authored-clock","clock-one","frame-one"};
  Collector c(b);j=serialize(c);need(j["complete"]==false&&j["gradient"].is_null()&&j["conditioning"].is_null()&&j["undamped_rank"].is_null()&&j["eligibility_decision"].is_null()&&j["provider_recovery_authorized"]==false);
  need(j["graph_identity"].is_null()&&j["marginal_prior_identity"].is_null());
  need(j["lifetime"]["frames_drained"]=="0"&&j["chronological_drain_complete"]==false&&j["drain_confirmed"]==false);
  std::cout<<"7 authored serializer checks passed\n";
}
