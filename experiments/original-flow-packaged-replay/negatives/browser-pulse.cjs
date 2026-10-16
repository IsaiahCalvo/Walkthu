// SPDX-License-Identifier: MIT
// Standalone function serialized by Playwright. Clock/start never reset across phases.
function installBrowserPulse(host=globalThis){
 let phase='cold-document',lastPhase=phase,stopped=false,clockFailed=false,overflow=0;
 const start=host.performance.now(),origin=host.performance.timeOrigin;
 const h={realm:'provided-public-page',timeOrigin:origin,startMs:start,lastMs:start,maximumGapMs:0,samples:0,maximumGap:null,phaseTransitions:[],phaseStats:{}};
 clockFailed=!Number.isFinite(start)||start<0||!Number.isFinite(origin);
 function sample(interval=true){const end=host.performance.now();if(!Number.isFinite(end)||end<h.lastMs){clockFailed=true;return;}
  const gap={beginMs:h.lastMs,endMs:end,gapMs:end-h.lastMs,phaseAtBegin:lastPhase,phaseAtEnd:phase};h.maximumGapMs=Math.max(h.maximumGapMs,gap.gapMs);if(!h.maximumGap||gap.gapMs>h.maximumGap.gapMs)h.maximumGap=gap;
  const bin=h.phaseStats[phase]??={intervals:0,maximumGapMs:0};bin.intervals++;bin.maximumGapMs=Math.max(bin.maximumGapMs,gap.gapMs);h.lastMs=end;lastPhase=phase;if(interval)h.samples++;
 }
 const timer=host.setInterval(sample,20); // Armed immediately after the actual start, before any await.
 host.__publicPhase=value=>{if(!stopped&&['cold-document','CAPABILITY','INIT','PROCESSING','DURABLE-DRAIN','READY','DISPOSE','RETIRED','FAULT'].includes(value)){if(value!==phase){if(h.phaseTransitions.length<128)h.phaseTransitions.push({atMs:host.performance.now(),from:phase,to:value});else overflow++;}phase=value;}else if(!stopped)throw Error('public-pulse-phase');};
 host.ReactNativeWebView={postMessage:text=>{const v=JSON.parse(text);if(v.kind==='native-worker-result/v1')host.__publicPhase(v.error?'FAULT':v.id===0?'READY':'DURABLE-DRAIN');else if(v.kind==='walkthu-provided-public-flow-durable/v1')host.__publicPhase('READY');else if(v.kind==='walkthu-provided-public-flow-retirement/v1')host.__publicPhase('RETIRED');return host.__nativeReceipt(text);}};
 host.__finishPulse=()=>{if(!stopped){host.clearInterval(timer);sample(false);stopped=true;}return{...h,clockFailed,overflow,stopped,maximumPhaseAttribution:'phase labels at interval endpoints only; crossing interval is not exclusive causal attribution'};};
 return host;
}
module.exports={installBrowserPulse};
