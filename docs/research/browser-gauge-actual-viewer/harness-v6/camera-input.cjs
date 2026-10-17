/* Authored camera input only. The product camera/frontend/controller/Worker and
 * numerical kernel run unchanged. No feature IDs, poses or Worker replies enter
 * from this harness. Canvas capture is explicitly not hardware qualification. */
(() => {
  'use strict';
  const protocol='walkthu-browser-camera-gauge-worker/v1';
  const qa=window.__browserGaugeQA={rows:[],workers:[],streams:[],violations:[],frames:0,drawMs:[],ticks:[],phase:'initial',overflow:false};
  const record=row=>{if(qa.rows.length<4096)qa.rows.push({at:performance.now(),...row});else qa.overflow=true;};
  let armedFix=null;
  qa.armFix=(x,y)=>new Promise(resolve=>{if(armedFix)throw Error('one authored DOM fix at a time');const timeout=setTimeout(()=>{if(armedFix){armedFix=null;resolve({dispatched:false,reason:'no-genuine-current-worker-pose-within3s'});}},3000);armedFix={x,y,resolve,timeout};});
  const NativeWorker=window.Worker;
  window.Worker=new Proxy(NativeWorker,{construct(target,args){
    const worker=Reflect.construct(target,args,target),entry={index:qa.workers.length,url:String(args[0]),options:args[1]??null,terminated:false,gauge:false};
    qa.workers.push(entry);
    const post=worker.postMessage,terminate=worker.terminate;
    worker.postMessage=function(...actual){
      const m=actual[0];
      if(m?.protocol===protocol){
        entry.gauge=true;
        if(m.op==='frame'&&('data'in m.frame||m.observations.metricPose!==null))qa.violations.push('pixels-or-pose-crossed-parent-boundary');
        record({direction:'request',worker:entry.index,id:m.id,op:m.op,owner:m.owner,source:m.source??null,
          sourceRef:m.currentSource??null,proof:m.parentReceiptProof??null,level:m.level??null,
          frame:m.frame??null,featureCount:m.observations?.observations?.length??null,featureState:m.observations?.state??null});
      }
      return Reflect.apply(post,worker,actual);
    };
    worker.terminate=function(...actual){entry.terminated=true;record({direction:'terminate',worker:entry.index,gauge:entry.gauge});return Reflect.apply(terminate,worker,actual);};
    worker.addEventListener('message',event=>{
      const m=event.data;if(m?.protocol!==protocol)return;
      record({direction:'response',worker:entry.index,id:m.id,kind:m.kind,reason:m.reason,owner:m.owner,
        canConfirmCurrent:m.canConfirmCurrent,currentSource:m.currentSource,planState:m.planState,tracking:m.tracking,
        conditionalPlan:m.conditionalPlan,metricScale:m.metricScale,positionM:m.positionM,physicalUp:m.physicalUp,
        walkingHeadingRad:m.walkingHeadingRad,calibrationQualified:m.calibrationQualified,hardwareQualified:m.hardwareQualified,
        sourceQualified:m.sourceQualified,provenance:m.provenance??null});
      if('pose'in m||'confirmation'in m||m.metricScale!==null||m.positionM!==null||m.physicalUp!==null||m.walkingHeadingRad!==null||m.calibrationQualified!==false||m.hardwareQualified!==false||m.sourceQualified!==false)qa.violations.push('worker-emitted-forbidden-authority');
      if(armedFix&&m.canConfirmCurrent===true&&m.currentSource&&performance.now()-m.currentSource.receiptPerformanceMs<=1000){
        const held=armedFix;
        // Actual DOM event after all genuine Worker response handlers, with no
        // application state, pose, private ticket or protocol mutation.
        queueMicrotask(()=>{if(armedFix!==held)return;const picker=document.querySelector('[data-testid="physical-location-picker"]');if(!picker)return;
          armedFix=null;clearTimeout(held.timeout);const at=performance.now();
          picker.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:held.x,clientY:held.y}));
          const observation={dispatched:true,dispatch:'actual-DOM-click-after-genuine-Worker-current-response',at,sourceReceipt:m.currentSource.receiptPerformanceMs,observedAgeMs:at-m.currentSource.receiptPerformanceMs,worker:entry.index};
          record({direction:'authored-fix-DOM-dispatch',...observation});held.resolve(observation);
        });
      }
    });
    worker.addEventListener('error',e=>record({direction:'worker-error',worker:entry.index,message:String(e.message).slice(0,1000)}));
    return worker;
  }});
  const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;
  const ctx=canvas.getContext('2d',{alpha:false});
  const textures=[];let seed=712367;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  for(let i=0;i<60;i++){
    const c=document.createElement('canvas');c.width=c.height=16;const g=c.getContext('2d',{alpha:false});
    g.fillStyle='#101010';g.fillRect(0,0,16,16);
    for(let y=0;y<4;y++)for(let x=0;x<4;x++){g.fillStyle=random()>.5?'#f8f8f8':'#181818';g.fillRect(x*4,y*4,4,4);}
    textures.push(c);
  }
  let position=[0,0,0],angle=0,motion=null,running=true;
  function project(X){const c=Math.cos(angle),s=Math.sin(angle),q=[c*X[0]+s*X[2]+position[0],X[1]+position[1],-s*X[0]+c*X[2]+position[2]];return[640*q[0]/q[2]+319.5,640*q[1]/q[2]+239.5];}
  function triangle(image,uv,p){
    const [a,b,c]=uv,[A,B,C]=p,den=(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]);
    const ax=((B[0]-A[0])*(c[1]-a[1])-(C[0]-A[0])*(b[1]-a[1]))/den;
    const bx=((C[0]-A[0])*(b[0]-a[0])-(B[0]-A[0])*(c[0]-a[0]))/den;
    const ay=((B[1]-A[1])*(c[1]-a[1])-(C[1]-A[1])*(b[1]-a[1]))/den;
    const by=((C[1]-A[1])*(b[0]-a[0])-(B[1]-A[1])*(c[0]-a[0]))/den;
    ctx.save();ctx.beginPath();ctx.moveTo(...A);ctx.lineTo(...B);ctx.lineTo(...C);ctx.closePath();ctx.clip();
    ctx.transform(ax,ay,bx,by,A[0]-ax*a[0]-bx*a[1],A[1]-ay*a[0]-by*a[1]);ctx.drawImage(image,0,0);ctx.restore();
  }
  function render(){
    if(!running)return;const before=performance.now();
    if(motion){const u=Math.min(1,(before-motion.start)/motion.duration);position=motion.from.map((v,i)=>v+(motion.to[i]-v)*u);angle=motion.fromAngle+(motion.toAngle-motion.fromAngle)*u;if(u===1){const done=motion.done;motion=null;done();}}
    ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#808080';ctx.fillRect(0,0,640,480);ctx.imageSmoothingEnabled=false;
    for(let row=0;row<6;row++)for(let col=0;col<10;col++){
      const X=(col-4.5)*.4,Y=(row-2.5)*.4,Z=5+((col*7+row*3)%11)*.32,d=.14;
      const p=[project([X-d,Y-d,Z]),project([X+d,Y-d,Z]),project([X+d,Y+d,Z]),project([X-d,Y+d,Z])];
      const texture=textures[row*10+col];triangle(texture,[[0,0],[16,0],[0,16]],[p[0],p[1],p[3]]);triangle(texture,[[16,0],[16,16],[0,16]],[p[1],p[2],p[3]]);
    }
    qa.frames++;if(qa.drawMs.length<1024)qa.drawMs.push(performance.now()-before);
  }
  render();const timer=setInterval(render,1000/12),tick=setInterval(()=>{if(qa.ticks.length<4096)qa.ticks.push(performance.now());else qa.overflow=true;},50);
  qa.move=(to,toAngle=.035,duration=1500,phase='move')=>new Promise(done=>{if(motion)throw Error('one authored movement at a time');qa.phase=phase;motion={from:position.slice(),fromAngle:angle,to:to.slice(),toAngle,duration,start:performance.now(),done};});
  qa.sourceEnded=()=>{for(const s of qa.streams)for(const track of s.getVideoTracks()){track.stop();track.dispatchEvent(new Event('ended'));}record({direction:'authored-source-ended'});};
  qa.close=()=>{running=false;clearInterval(timer);clearInterval(tick);for(const s of qa.streams)for(const track of s.getTracks())track.stop();};
  const media=navigator.mediaDevices;
  if(!media)throw Error('secure-context mediaDevices required for authored camera test');
  Object.defineProperty(media,'getUserMedia',{configurable:true,value:async constraints=>{
    const stream=canvas.captureStream(12);qa.streams.push(stream);record({direction:'authored-camera-open',constraints,source:'CanvasCaptureMediaStreamTrack',hardwareQualified:false});return stream;
  }});
})();
