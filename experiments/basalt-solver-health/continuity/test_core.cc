// Original Walkthu authored protocol controls. MIT; see ../LICENSE.
#include "core.h"
#include "snapshot.h"
#include <cassert>
#include <iostream>
using walkthu_continuity::Engine;
void emit(Engine& e, int64_t target, int event, int iteration, bool complete, bool equal, size_t bytes) { e.observe(e.generation*2, target, event, iteration, complete, equal, bytes); }
void initialize(Engine& e) { emit(e,-1,1,-1,true,true,0); emit(e,100,2,-1,true,true,0); }
void begin(Engine& e, int64_t target) { emit(e,target,3,-1,true,true,0); }
void trial(Engine& e, int64_t target, int i, bool accepted, bool equal=true) {
  emit(e,target,4,i,true,true,24);
  emit(e,target,accepted?5:6,i,true,equal,24);
}
int main() {
  unsigned checks = 0;
  auto check=[&](bool value){assert(value); ++checks;};
  Engine e(1); initialize(e); begin(e,100); emit(e,100,7,-1,true,true,0);
  check(e.certificate(100,false,0,0)); check(!e.certificate(100,true,1,0));
  begin(e,200); trial(e,200,0,true); trial(e,200,1,false); emit(e,200,7,-1,true,true,0);
  check(e.certificate(200,true,2,1)); check(!e.certificate(100,true,2,1));
  check(!e.certificate(200,true,2,0)); check(!e.certificate(200,true,3,1));
  Engine changed(2); initialize(changed); begin(changed,100); trial(changed,100,0,false,false); emit(changed,100,7,-1,true,true,0);
  check(!changed.certificate(100,true,1,1)); begin(changed,200); check(changed.broken);
  Engine reset(3); initialize(reset); emit(reset,-1,1,-1,true,true,0); check(reset.broken);
  Engine reworld(4); initialize(reworld); emit(reworld,200,2,-1,true,true,0); check(reworld.broken);
  Engine missing(5); initialize(missing); begin(missing,100); emit(missing,100,4,0,true,true,8); emit(missing,100,7,-1,true,true,0);
  check(!missing.certificate(100,true,1,1));
  Engine duplicate(6); initialize(duplicate); begin(duplicate,100); begin(duplicate,100); check(duplicate.broken);
  Engine stale(7); initialize(stale); begin(stale,100); trial(stale,99,0,false); check(stale.broken);
  Engine retired(8); initialize(retired); retired.retire(); begin(retired,100); check(retired.broken);
  Engine overflow(9); initialize(overflow); begin(overflow,100); emit(overflow,100,4,0,false,true,0); check(overflow.broken);
  Engine stale_epoch(12); initialize(stale_epoch); stale_epoch.observe(999,100,3,-1,true,true,0); check(stale_epoch.broken);
  for (int event : {1,2,3,7}) {
    Engine incomplete(uint64_t(20+event));
    if (event!=1) emit(incomplete,-1,1,-1,true,true,0);
    if (event==3 || event==7) emit(incomplete,100,2,-1,true,true,0);
    if (event==7) begin(incomplete,100);
    emit(incomplete,event==1?-1:100,event,-1,false,true,0); check(incomplete.broken);
  }
  Engine no_snapshot(30); initialize(no_snapshot); begin(no_snapshot,100);
  emit(no_snapshot,100,4,0,true,true,0); check(no_snapshot.broken);
  walkthu_continuity::Snapshot accepted_state, restored_state, old_frame;
  accepted_state.put(1.0); restored_state.put(1.0); old_frame.put(0.0);
  check(accepted_state.equals(restored_state)); check(!restored_state.equals(old_frame));
  Engine old(10), fresh(11); initialize(old); initialize(fresh); check(old.generation!=fresh.generation);
  walkthu_continuity::Snapshot a,b; a.put(0.0); b.put(-0.0); check(!a.equals(b));
  walkthu_continuity::Snapshot nan; nan.put(std::numeric_limits<double>::quiet_NaN()); check(!nan.complete);
  walkthu_continuity::Snapshot cap; for(size_t i=0;i<cap.cap/8+1;++i)cap.put(uint64_t(i)); check(!cap.complete); check(cap.bytes.size()<=cap.cap);
  std::cout << "{\"authored_protocol_assertions\":" << checks << ",\"hardware_qualified\":false}\n";
}
