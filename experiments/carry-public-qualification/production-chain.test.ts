import {describe,it,expect} from "vitest";
import {IndoorTrackingEngine} from "../../packages/shared/src/indoor/engine";
import {IndoorTranslationDirection,type TranslationDirection} from "../../packages/shared/src/indoor/translation-direction";
import type {IndoorPose,IndoorTrackingEvent} from "../../packages/shared/src/indoor/types";
import {registeredMovementVector} from "../../apps/web/src/components/viewer/indoor-tracking/movement-estimate";
const base=1000000000000000000n;
function chain(theta=0,hand:IndoorPose["horizontalHandedness"]="right-handed-up"){
 const engine=new IndoorTrackingEngine("carry-chain",{allowConditionalProviders:true}),helper=new IndoorTranslationDirection();let seq=0,direction:TranslationDirection|null=null;
 const env=(t:number)=>({eventId:`carry:${++seq}`,receivedSessionMs:t,clock:{id:"authored-exact-ns",epoch:"clock-one",value:String(base+BigInt(t)*1000000n),unit:"ns"as const,semantics:"acquisition"as const,mappedSessionMs:t,mappingErrorMs:0}});
 const send=(e:IndoorTrackingEvent)=>{engine.accept(e);direction=helper.observe(e,e.receivedSessionMs);return direction;};
 const pose=(t:number,x:number,y:number,patch:Partial<IndoorPose>={},yaw=0)=>{const sign=hand==="left-handed-up"?-1:1,xx=Math.cos(theta)*x-Math.sin(theta)*y*sign,yy=Math.sin(theta)*x+Math.cos(theta)*y*sign;
  const e={...env(t),kind:"provider-pose"as const,pose:{providerId:"carry-source",frameId:"provider-world",frameEpoch:"world-one",horizontalHandedness:hand,xM:xx,yM:yy,upM:0,tracking:"tracking"as const,qualification:"conditional"as const,qualificationEvidenceId:null,reportedErrorM:null,nativeBuildId:null,providerVersion:"authored-port",correlationGroups:[],...patch,phoneYawRad:yaw}};send(e);return e;};
 const fix=(t:number,x:number,y:number)=>send({...env(t),kind:"confirm-location",physicalFloorId:"level-one",page:{documentId:"doc",assetId:"revision-one",pageIndex:2,xPct:x/800,yPct:y/400,width:800,height:400}});
 const vector=(t:number)=>registeredMovementVector(engine.snapshot(t),direction);
 pose(0,0,0);fix(0,200,200);pose(100,1,0);fix(100,240,230);
 return{engine,helper,pose,fix,send,env,vector,direction:()=>direction!};
}
const near=(v:{x:number;y:number}|null,x:number,y:number)=>{expect(v).not.toBeNull();expect(v!.x).toBeCloseTo(x,10);expect(v!.y).toBeCloseTo(y,10);};
describe("actual translation→engine registration→display chain, authored carry controls",()=>{
 for(const theta of[0,Math.PI/2,Math.PI,.413])for(const hand of["right-handed-up","left-handed-up"]as const){
  it(`is invariant to declared provider basis ${theta}/${hand}`,()=>{const c=chain(theta,hand);c.pose(200,2,0);c.pose(300,2,1);near(c.vector(300),.6,-.8);expect(c.direction().walkingHeadingRad).toBeNull();expect(c.direction().walkingState).toBe("unknown");});
 }
 it("does not turn stationary phone yaw into map movement",()=>{const c=chain();for(let i=2;i<=8;i++){c.pose(i*100,1,0,{},i*Math.PI/3);expect(c.vector(i*100)).toBeNull();expect(c.direction().walkingHeadingRad).toBeNull();}});
 it("independent yaw changes cannot rotate a real translation vector",()=>{const a=chain(),b=chain();for(const[t,x,y]of[[200,2,0],[300,2,1],[400,3,1]]){a.pose(t,x,y);b.pose(t,x,y,{},t*.07);expect(b.vector(t)).toEqual(a.vector(t));}});
 it("never converts a vertical-only carry into a horizontal arrow",()=>{const c=chain();c.pose(200,1,0,{upM:2});c.pose(300,1,0,{upM:5});expect(c.vector(300)).toBeNull();});
 it.each(["pause","stop"]as const)("%s retires the arrow before further samples",action=>{const c=chain();c.pose(200,2,0);c.pose(300,2,1);c.send({...c.env(350),kind:"tracking-control",action});expect(c.vector(350)).toBeNull();c.pose(400,3,1);expect(c.vector(400)).toBeNull();});
 it("loss/frame restart cannot retain an old registered arrow",()=>{for(const patch of[{tracking:"lost"as const},{frameEpoch:"new-world"},{physicalFloorId:"other-level"}]){const c=chain();c.pose(200,2,0);c.pose(300,2,1);c.pose(400,3,1,patch);expect(c.vector(400)).toBeNull();}});
 it("a new explicit physical fix resets the translation pair",()=>{const c=chain();c.pose(200,2,0);c.pose(300,2,1);c.fix(350,250,200);expect(c.vector(350)).toBeNull();});
 it("new asset revision withdraws the projection instead of moving the physical fix",()=>{const c=chain();c.pose(200,2,0);c.pose(300,2,1);const fix=c.engine.snapshot(300).lastConfirmedFix;c.send({...c.env(350),kind:"plan-asset-current",documentId:"doc",assetId:"revision-two"});expect(c.vector(350)).toBeNull();expect(c.engine.snapshot(350).lastConfirmedFix).toEqual(fix);});
 it("page/annotation coordinates cannot become provider translation",()=>{const c=chain();const before=c.engine.snapshot(100).lastConfirmedFix;const e={...c.env(150),kind:"annotation-coordinate",xM:500,yM:500,pageIndex:8}as unknown as IndoorTrackingEvent;c.helper.observe(e,150);expect(c.helper.observe(e,150).state).toBe("unknown");expect(c.engine.snapshot(150).lastConfirmedFix).toEqual(before);expect(c.vector(150)).toBeNull();});
 it("rejects rollback and requires a fresh clock epoch",()=>{const c=chain();const a=c.pose(200,2,0);c.pose(300,2,1);c.send({...a,eventId:"rollback",receivedSessionMs:400});expect(c.vector(400)).toBeNull();c.pose(450,3,1);expect(c.direction().state).toBe("unknown");});
 it("does not bridge source gaps into a displayed direction",()=>{const c=chain();c.pose(200,2,0);c.pose(1400,3,0);expect(c.vector(1400)).toBeNull();});
 it("preserves exact native clock endpoints rather than calling them receipt timing",()=>{const c=chain();c.pose(200,2,0);c.pose(300,2,1);expect(c.direction().clockIntervalMs).toBe(100);expect(c.direction().intervalBasis).toBe("acquisition");expect(c.direction().to?.clock.value).toBe(String(base+300000000n));expect(c.direction().acquisitionFreshness).toBe("unknown");});
 it("is prefix-identical when later motion/carry differs",()=>{const run=(future:boolean)=>{const c=chain(),prefix=[];for(const[t,x,y]of[[200,2,0],[300,2,1],[400,3,1]]){c.pose(t,x,y);prefix.push({direction:c.direction(),vector:c.vector(t)});}c.pose(500,future?20:3,future?-20:2,{},future?Math.PI:0);return prefix;};expect(run(true)).toEqual(run(false));});
});
