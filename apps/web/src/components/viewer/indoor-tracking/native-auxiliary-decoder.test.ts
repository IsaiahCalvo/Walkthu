// SPDX-License-Identifier: MIT
import {describe,it,expect,vi} from "vitest";
import {IndoorSessionJournal,IndoorTrackingEngine} from "@walkthrough/shared";
import {nativeAuxiliarySizedFixture} from "./native-auxiliary-fixture";
import {appendNativeAuxiliaryBatch,createNativeAuxiliaryDecoder} from "./native-auxiliary-decoder";
import {auxiliaryUtf8Bytes} from "./native-auxiliary-protocol";

describe("atomic auxiliary journal batch — authored maximum DTOs",()=>{
  it.each(["pressure32","mixed32","magnetic32"] as const)("retains one %s envelope and every real indexed decision within a linear byte bound",kind=>{
    const delivery=nativeAuxiliarySizedFixture(kind),decoded=createNativeAuxiliaryDecoder("r","web").accept(delivery,"n",5000)!;
    expect(decoded).not.toBeNull();expect(Object.isFrozen(decoded.derivedEvents)).toBe(true);
    const engine=new IndoorTrackingEngine("web"),reference=new IndoorTrackingEngine("web"),journal=new IndoorSessionJournal("web");
    const expected=decoded.derivedEvents.map(event=>reference.accept(event));
    const append=vi.fn((raw:unknown,decision:typeof expected[number])=>journal.append(raw,decision));
    appendNativeAuxiliaryBatch(decoded,event=>engine.accept(event),append);
    expect(append).toHaveBeenCalledTimes(1);
    const result=journal.export();expect(result.counts.attemptedEvents).toBe(1);expect(result.counts.serializationFailures).toBe(0);
    const raw=append.mock.calls[0][0] as {nativeAuxiliary:{nativeEnvelope:unknown};journalDecisionBasis:string;derivedDecisions:{index:number;eventId:string;event:unknown;decision:unknown}[]};
    expect(raw.nativeAuxiliary.nativeEnvelope).toEqual(delivery);expect(raw.journalDecisionBasis).toBe("first-derived-decision-only");
    expect(raw.derivedDecisions.map(row=>row.decision)).toEqual(expected);
    expect(raw.derivedDecisions.map(row=>row.index)).toEqual(expected.map((_,i)=>i));
    expect(raw.derivedDecisions.map(row=>row.eventId)).toEqual(decoded.derivedEvents.map(event=>event.eventId));
    expect(raw.derivedDecisions.map(row=>row.event)).toEqual(decoded.derivedEvents);
    expect(append.mock.calls[0][1]).toEqual(expected[0]);
    expect(result.counts.retainedBytes).toBeLessThan(auxiliaryUtf8Bytes(JSON.stringify(delivery))+decoded.derivedEvents.length*2048+2048);
    expect(JSON.stringify(raw).split('"nativeEnvelope":').length-1).toBe(1);
    expect(engine.snapshot(5000).pressureHint).toBeNull();expect(engine.snapshot(5000).localPose).toBeNull();
  });
  it("preserves an actual rejected decision alongside accepted raw observations without promoting unmapped pressure",()=>{
    const decoded=createNativeAuxiliaryDecoder("r","web").accept(nativeAuxiliarySizedFixture("pressure32"),"n",5000)!,engine=new IndoorTrackingEngine("web"),journal=new IndoorSessionJournal("web");
    engine.accept(decoded.derivedEvents[0]);
    appendNativeAuxiliaryBatch(decoded,event=>engine.accept(event),(raw,decision)=>journal.append(raw,decision));
    const raw=journal.export().records[0].rawEvent as {derivedDecisions:{decision:{accepted:boolean;reason:string}}[]};
    expect(raw.derivedDecisions).toHaveLength(32);expect(raw.derivedDecisions[0].decision).toMatchObject({accepted:false,reason:"duplicate-event"});
    expect(raw.derivedDecisions.slice(1).every(row=>row.decision.accepted)).toBe(true);expect(engine.snapshot(5000).pressureHint).toBeNull();expect(engine.snapshot(5000).localPose).toBeNull();
  });
  it("an append throw makes one whole-batch attempt with all decisions and no orphan children",()=>{
    const decoded=createNativeAuxiliaryDecoder("r","web").accept(nativeAuxiliarySizedFixture("pressure32"),"n",5000)!;
    const engine=new IndoorTrackingEngine("web"),accept=vi.fn((event:typeof decoded.derivedEvents[number])=>engine.accept(event)),append=vi.fn(()=>{throw Error("authored-quota");});
    expect(()=>appendNativeAuxiliaryBatch(decoded,accept,append)).toThrow("authored-quota");
    expect(accept).toHaveBeenCalledTimes(32);expect(append).toHaveBeenCalledTimes(1);
  });
  it("a core exception does not fabricate missing decisions or claim raw capture completion",()=>{
    const decoded=createNativeAuxiliaryDecoder("r","web").accept(nativeAuxiliarySizedFixture("pressure32"),"n",5000)!,engine=new IndoorTrackingEngine("web"),append=vi.fn();let n=0;
    expect(()=>appendNativeAuxiliaryBatch(decoded,event=>{if(++n===2)throw Error("authored-core-failure");return engine.accept(event);},append)).toThrow("authored-core-failure");
    expect(n).toBe(2);expect(append).not.toHaveBeenCalled();
  });
});
