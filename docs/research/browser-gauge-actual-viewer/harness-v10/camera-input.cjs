/* Authored camera input only. The product camera/frontend/controller/Worker and
 * numerical kernel run unchanged. No feature IDs, poses or Worker replies enter
 * from this harness. Canvas capture is explicitly not hardware qualification. */
(() => {
  'use strict';
  const protocol='walkthu-browser-camera-gauge-worker/v1';
  const qa=window.__browserGaugeQA={rows:[],workers:[],streams:[],violations:[],frames:0,drawMs:[],motionFrames:[],ticks:[],phase:'initial',overflow:false};
  const record=row=>{if(qa.rows.length<4096)qa.rows.push({at:performance.now(),authoredPhase:qa.phase,authoredRenderOrdinal:qa.frames,...row});else qa.overflow=true;};
  qa.recordHarness=row=>record(row);
  qa.inputLedger=window.__h10InputLedger.createInputLedger({maxMessages:4096,maxBytes:32*1024*1024});
  let armedFix=null;
  qa.armFix=(x,y,options={})=>new Promise(resolve=>{if(armedFix)throw Error('one authored DOM fix at a time');record({direction:'authored-fix-arm',moving:options.moving===true,timeoutMs:3000});const timeout=setTimeout(()=>{if(armedFix){record({direction:'authored-fix-timeout',moving:options.moving===true});armedFix=null;resolve({dispatched:false,reason:'no-genuine-current-worker-pose-within3s'});}},3000);armedFix={x,y,moving:options.moving===true,resolve,timeout};});
  const NativeWorker=window.Worker;
  window.Worker=new Proxy(NativeWorker,{construct(target,args){
    const worker=Reflect.construct(target,args,target),entry={index:qa.workers.length,url:String(args[0]),options:args[1]??null,terminated:false,gauge:false};
    qa.workers.push(entry);
    const post=worker.postMessage,terminate=worker.terminate;
    worker.postMessage=function(...actual){
      const m=actual[0],route=window.__h10InputLedger.routeOwnProtocol(m,protocol);
      if(route==='gauge'){
        entry.gauge=true;
        return window.__h10InputLedger.forwardWithLedger(post,worker,actual,qa.inputLedger,entry.index,()=>{
          // Read summary fields only after the declared owned-data graph passed
          // descriptor preflight. Unsupported getters are never read here.
          if(m.op==='frame'&&('data'in m.frame||m.observations.metricPose!==null))qa.violations.push('pixels-or-pose-crossed-parent-boundary');
          record({direction:'request',worker:entry.index,id:m.id,op:m.op,owner:m.owner,source:m.source??null,
            sourceRef:m.currentSource??null,proof:m.parentReceiptProof??null,level:m.level??null,
            frame:m.frame??null,featureCount:m.observations?.observations?.length??null,featureState:m.observations?.state??null});
        });
      }
      if(route==='unsupported')qa.inputLedger.unsupportedInput();
      return Reflect.apply(post,worker,actual);
    };
    worker.terminate=function(...actual){entry.terminated=true;record({direction:'terminate',worker:entry.index,gauge:entry.gauge});return Reflect.apply(terminate,worker,actual);};
    worker.addEventListener('message',event=>{
      const m=event.data;if(m?.protocol!==protocol)return;
      record({direction:'response',worker:entry.index,id:m.id,kind:m.kind,reason:m.reason,owner:m.owner,
        canConfirmCurrent:m.canConfirmCurrent,currentSource:m.currentSource,planState:m.planState,tracking:m.tracking,
        conditionalPlan:m.conditionalPlan,metricScale:m.metricScale,positionM:m.positionM,physicalUp:m.physicalUp,
        walkingHeadingRad:m.walkingHeadingRad,calibrationQualified:m.calibrationQualified,hardwareQualified:m.hardwareQualified,
        sourceQualified:m.sourceQualified,provenance:m.provenance??null,diagnostics:m.diagnostics??null,requestSequenceDomains:m.requestSequenceDomains??null,numericalMap:m.numericalMap??null,selectedPhysicalLevel:m.selectedPhysicalLevel??null});
      if('pose'in m||'confirmation'in m||m.metricScale!==null||m.positionM!==null||m.physicalUp!==null||m.walkingHeadingRad!==null||m.calibrationQualified!==false||m.hardwareQualified!==false||m.sourceQualified!==false)qa.violations.push('worker-emitted-forbidden-authority');
      if(armedFix&&m.canConfirmCurrent===true&&window.__h10Map.qualifiedMapReply(m)&&m.currentSource&&performance.now()-m.currentSource.receiptPerformanceMs<=1000){
        const held=armedFix;
        // Chromium runs microtasks between native message listeners. A new task
        // lets the controller consume this response before the authored click;
        // the original arm timeout and source-age limit still apply.
        setTimeout(()=>{if(armedFix!==held||performance.now()-m.currentSource.receiptPerformanceMs>1000)return;const picker=document.querySelector('[data-testid="physical-location-picker"]');if(!picker)return;
          armedFix=null;clearTimeout(held.timeout);const at=performance.now();
          let clientX=held.x,clientY=held.y,authoredUserFix=null;
          if(held.moving){
            if(!continuous||!qa.continuousMotionActive){held.resolve({dispatched:false,reason:'authored-motion-ended-before-dispatch'});return;}
            const page=document.querySelector('[data-page-key="fixture-pdf:0"]'),r=page?.getBoundingClientRect();
            const w=Number(page?.dataset.pageSourceWidth),h=Number(page?.dataset.pageSourceHeight);
            if(!(r&&w>0&&h>0&&r.width>0&&r.height>0)){held.resolve({dispatched:false,reason:'authored-canonical-page-unavailable'});return;}
            // This fixed fixture formula authors only the user's page click.
            // It never reads/tunes an estimator pose, ticket, feature or response.
            const authoredAt=performance.now(),authoredState=authoredStateAt(authoredAt);if(!authoredState){held.resolve({dispatched:false,reason:'authored-motion-ended-before-dispatch'});return;}const scale=Math.min(w,h)*.25,authored=authoredState.position;
            clientX=r.x+r.width*(.5-scale*authored[0]/w);clientY=r.y+r.height*(.5-scale*authored[1]/h);
            authoredUserFix={authoredPosition:authored,clientX,clientY,canonicalWidth:w,canonicalHeight:h,authoredPhase:authoredState.phase,authoredAt,renderOrdinal:qa.frames};
          }
          const page=document.querySelector('[data-page-key="fixture-pdf:0"]'),view=document.querySelector('[data-testid="viewer-viewport"]');
          const rect=node=>{if(!node)return null;const r=node.getBoundingClientRect();return{left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height};};
          const snapshot={point:{x:clientX,y:clientY},pageRect:rect(page),viewportRect:rect(view),windowRect:{left:0,top:0,right:innerWidth,bottom:innerHeight},sourceWidth:Number(page?.dataset.pageSourceWidth),sourceHeight:Number(page?.dataset.pageSourceHeight),expectedSheet:1,
           activePageNumbers:[...document.querySelectorAll('button[aria-label="Edit page number"]')].filter(node=>{const r=node.getBoundingClientRect();return r.width>0&&r.height>0&&r.right>0&&r.bottom>0&&r.left<innerWidth&&r.top<innerHeight;}).map(node=>node.textContent.trim()),hitIsPicker:document.elementFromPoint(clientX,clientY)===picker};
          const gate=window.__h10ClassifyPoint(snapshot,true);record({direction:'authored-fix-pointer-check',snapshot,gate});
          if(!gate.ready){held.resolve({dispatched:false,reason:'authored-pointer-fixture-refused:'+gate.reason});return;}
          picker.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX,clientY}));
          const observation={numericalMap:m.numericalMap??null,dispatched:true,dispatch:'actual-DOM-click-after-genuine-Worker-current-response',at,sourceReceipt:m.currentSource.receiptPerformanceMs,observedAgeMs:at-m.currentSource.receiptPerformanceMs,worker:entry.index,authoredUserFix};
          record({direction:'authored-fix-DOM-dispatch',...observation});held.resolve(observation);
        },0);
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
  let position=[0,0,0],angle=0,motion=null,continuous=null,running=true;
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
  function authoredStateAt(at){
    if(!continuous)return null;const elapsed=at-continuous.start;let offset=0;
    for(const segment of continuous.segments){if(elapsed<offset+segment.duration){const u=Math.max(0,Math.min(1,(elapsed-offset)/segment.duration));return{position:segment.from.map((v,i)=>v+(segment.to[i]-v)*u),angle:segment.fromAngle+(segment.toAngle-segment.fromAngle)*u,phase:segment.name,stageElapsedMs:elapsed-offset};}offset+=segment.duration;}
    return null;
  }
  function render(){
    if(!running)return;const before=performance.now();
    if(continuous){const state=authoredStateAt(before);if(state){position=state.position;angle=state.angle;qa.phase=state.phase;qa.stageElapsedMs=state.stageElapsedMs;qa.continuousMotionActive=true;}else{qa.phase='continuous-path-finished';qa.continuousMotionActive=false;continuous=null;}}
    if(motion){const u=Math.min(1,(before-motion.start)/motion.duration);position=motion.from.map((v,i)=>v+(motion.to[i]-v)*u);angle=motion.fromAngle+(motion.toAngle-motion.fromAngle)*u;if(u===1){const done=motion.done;motion=null;done();}}
    ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#808080';ctx.fillRect(0,0,640,480);ctx.imageSmoothingEnabled=false;
    for(let row=0;row<6;row++)for(let col=0;col<10;col++){
      const X=(col-4.5)*.4,Y=(row-2.5)*.4,Z=5+((col*7+row*3)%11)*.32,d=.14;
      const p=[project([X-d,Y-d,Z]),project([X+d,Y-d,Z]),project([X+d,Y+d,Z]),project([X-d,Y+d,Z])];
      const texture=textures[row*10+col];triangle(texture,[[0,0],[16,0],[0,16]],[p[0],p[1],p[3]]);triangle(texture,[[16,0],[16,16],[0,16]],[p[1],p[2],p[3]]);
    }
    qa.frames++;if(qa.motionFrames.length<2048)qa.motionFrames.push({at:performance.now(),renderOrdinal:qa.frames,phase:qa.phase,continuouslyCommanded:qa.continuousMotionActive===true,stageElapsedMs:qa.stageElapsedMs??null});else qa.overflow=true;if(qa.drawMs.length<1024)qa.drawMs.push(performance.now()-before);
  }
  render();const timer=setInterval(render,1000/12),tick=setInterval(()=>{if(qa.ticks.length<4096)qa.ticks.push(performance.now());else qa.overflow=true;},50);
  qa.move=(to,toAngle=.035,duration=1500,phase='move')=>new Promise(done=>{if(motion)throw Error('one authored movement at a time');qa.phase=phase;motion={from:position.slice(),fromAngle:angle,to:to.slice(),toAngle,duration,start:performance.now(),done};});
  qa.beginContinuousPath=()=>{
    if(motion||continuous)throw Error('one predeclared authored path at a time');
    const vertices=[[0,0,0],[.7,.04,.03],[.4,.04,.03],[.6,.04,.03],[.4,.24,.03],[.7,.04,.03]];
    const names=['baseline','fix-A','fix-B','fix-C','future'];
    continuous={start:performance.now(),segments:names.map((name,i)=>({name,from:vertices[i],to:vertices[i+1],duration:i===0?2000:6000,fromAngle:i===0?0:.035,toAngle:.035}))};
    position=vertices[0].slice();angle=0;qa.continuousMotionActive=true;record({direction:'authored-continuous-command-start',declaredStages:names});
  };
  qa.waitForStage=(name,minimumElapsedMs=1500)=>new Promise((resolve,reject)=>{
    const deadline=performance.now()+32000;
    const poll=()=>{if(qa.phase===name&&qa.stageElapsedMs>=minimumElapsedMs)return resolve({name,observedElapsedMs:qa.stageElapsedMs,observedAt:performance.now(),renderOrdinal:qa.frames});
      if(performance.now()>=deadline||!continuous)return reject(Error('declared authored stage window unavailable: '+name));setTimeout(poll,25);};poll();
  });
  qa.armMovingFix=()=>{
    if(!continuous||!qa.continuousMotionActive)throw Error('continuous authored scene must still run while arming');
    return qa.armFix(null,null,{moving:true});
  };
  qa.sourceEnded=()=>{for(const s of qa.streams)for(const track of s.getVideoTracks()){track.stop();track.dispatchEvent(new Event('ended'));}record({direction:'authored-source-ended'});};
  qa.close=()=>{running=false;clearInterval(timer);clearInterval(tick);for(const s of qa.streams)for(const track of s.getTracks())track.stop();};
  const media=navigator.mediaDevices;
  if(!media)throw Error('secure-context mediaDevices required for authored camera test');
  Object.defineProperty(media,'getUserMedia',{configurable:true,value:async constraints=>{
    const stream=canvas.captureStream(12);qa.streams.push(stream);record({direction:'authored-camera-open',constraints,source:'CanvasCaptureMediaStreamTrack',hardwareQualified:false});return stream;
  }});
})();
