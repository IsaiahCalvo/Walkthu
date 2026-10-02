(() => {
  function install(frame,api){
    const view=frame.querySelector('.canvas-view'),world=frame.querySelector('.world'),svg=world.querySelector('.draw-layer');
    const cursor=document.createElement('div');cursor.className='annotation-cursor';cursor.hidden=true;cursor.setAttribute('aria-hidden','true');document.body.append(cursor);
    const outline=document.createElement('div');outline.className='ink-selection';outline.hidden=true;outline.setAttribute('aria-hidden','true');frame.append(outline);
    const rich=document.createElement('div');rich.className='selection-format';rich.hidden=true;rich.setAttribute('role','toolbar');rich.setAttribute('aria-label','Selected text formatting');
    rich.innerHTML='<select aria-label="Text style" data-rich-style><option value="p">Body</option><option value="h1">Heading 1</option><option value="h2">Heading 2</option></select>'+[['bold','B','Bold'],['italic','I','Italic'],['underline','U','Underline'],['strikeThrough','S','Strikethrough']].map(([key,label,name])=>'<button type="button" data-rich-format="'+key+'" aria-label="'+name+'" title="'+name+'">'+label+'</button>').join('');document.body.append(rich);
    const more=document.createElement('button');more.className='selected-object-menu';more.type='button';more.textContent='⋯';more.setAttribute('aria-label','More item options');more.title='More item options';more.hidden=true;document.body.append(more);more.addEventListener('pointerdown',e=>e.preventDefault());more.addEventListener('click',()=>{const el=frame.querySelector('.note-block.selected');if(el)api.menu(el,more);});
    function updateMore(){const el=frame.querySelector('.note-block.selected'),v=view.getBoundingClientRect(),r=el?.getBoundingClientRect();more.hidden=!selecting()||!r||r.bottom<api.usableTop()||r.top>v.bottom||r.right<v.left||r.left>v.right;if(more.hidden)return;more.style.left=Math.max(v.left+4,Math.min(v.right-more.offsetWidth-4,r.right-more.offsetWidth))+'px';more.style.top=Math.max(api.usableTop()+4,Math.min(v.bottom-more.offsetHeight-4,r.top-more.offsetHeight-6))+'px';}
    let pointer=null,ink=null,drag=null,lastTap=null,range=null,formatEditor=null;
    const selecting=()=>frame.dataset.activeGroup==='select'&&!frame.classList.contains('editing')&&!frame.classList.contains('space-pan')&&frame.dataset.pan!=='on';
    const controls='button,input,select,textarea,a,video,audio,.resize-handle,.col-resize';
    function updateCursor(){
      const on=pointer&&frame.dataset.pan!=='on'&&!frame.classList.contains('space-pan')&&frame.dataset.draw==='on'&&frame.dataset.inkMode;
      const under=pointer&&document.elementFromPoint(pointer.clientX,pointer.clientY);
      cursor.hidden=!(on&&under?.closest('.canvas-view')===view);
      if(cursor.hidden)return;
      const z=Number(frame.dataset.zoomLevel)/100,mode=frame.dataset.inkMode,size=Math.max(1,Number(frame.dataset.inkWidth||3)*z);
      cursor.dataset.mode=mode;cursor.style.width=size+'px';cursor.style.height=size+'px';cursor.style.color=frame.dataset.inkColor||'#f08a6c';cursor.style.borderWidth=(mode==='eraser'?Math.max(1,2*z):1)+'px';cursor.style.transform=`translate3d(${pointer.clientX-size/2}px,${pointer.clientY-size/2}px,0)`;
    }
    function updateOutline(){
      updateMore();if(ink&&!ink.isConnected)ink=null;
      outline.hidden=!ink||!selecting();if(outline.hidden)return;
      const r=ink.getBoundingClientRect(),f=frame.getBoundingClientRect(),pad=Number(ink.getAttribute('stroke-width'))*Number(frame.dataset.zoomLevel)/200+4;
      Object.assign(outline.style,{left:r.left-f.left-frame.clientLeft-pad+'px',top:r.top-f.top-frame.clientTop-pad+'px',width:Math.max(8,r.width+pad*2)+'px',height:Math.max(8,r.height+pad*2)+'px'});
    }
    function findInk(event){
      const p=api.worldPoint(event),reach=4/(Number(frame.dataset.zoomLevel)/100);
      for(const path of [...svg.querySelectorAll(':scope>path')].reverse()){
        if(Number(path.getAttribute('stroke-opacity')??1)===0)continue;
        const x=p.x-Number(path.dataset.tx||0),y=p.y-Number(path.dataset.ty||0),mask=path.dataset.eraseMask&&svg.querySelector('#'+path.dataset.eraseMask),cuts=mask?[...mask.querySelectorAll('path')]:[];
        for(const [dx,dy] of [[0,0],[-reach,0],[reach,0],[0,-reach],[0,reach]]){const q=new DOMPoint(x+dx,y+dy);if(path.isPointInStroke(q)&&!cuts.some(c=>c.isPointInStroke(q)))return path;}
      }
      return null;
    }
    function finishInk(cancel){
      if(!drag)return;const d=drag;drag=null;if(cancel)d.restore();else if(d.changed)api.remember(d.restore);
      if(view.hasPointerCapture(d.id))view.releasePointerCapture(d.id);updateOutline();
    }
    function edit(content,event){
      ink=null;api.edit(content);updateOutline();
      if(event){const caret=document.caretRangeFromPoint?.(event.clientX,event.clientY);if(caret&&content.contains(caret.startContainer)){const selection=document.getSelection();selection.removeAllRanges();selection.addRange(caret);}}
    }
    view.addEventListener('pointerdown',event=>{
      if(!selecting()||event.button!==0||!event.isPrimary||event.target.closest(controls))return;
      api.activate();view.focus({preventScroll:true});rich.hidden=true;
      const hit=findInk(event),block=event.target.closest('.note-block');
      if(hit){api.select(null);ink=hit;drag={id:event.pointerId,start:api.worldPoint(event),tx:Number(hit.dataset.tx||0),ty:Number(hit.dataset.ty||0),restore:api.snapshot(),changed:false};view.setPointerCapture(event.pointerId);event.preventDefault();event.stopPropagation();updateOutline();return;}
      ink=null;updateOutline();
      if(block){
        const content=event.target.closest('[contenteditable=true]'),now=performance.now();
        if(content&&lastTap?.content===content&&lastTap.type===event.pointerType&&now-lastTap.time<350&&Math.hypot(event.clientX-lastTap.x,event.clientY-lastTap.y)<10){lastTap=null;edit(content,event);event.preventDefault();event.stopPropagation();return;}
        lastTap=content?{content,time:now,x:event.clientX,y:event.clientY,type:event.pointerType}:null;
        api.select(block);api.beginMove(event,block);event.preventDefault();event.stopPropagation();
      }else{lastTap=null;api.select(null);event.preventDefault();event.stopPropagation();}
    },true);
    view.addEventListener('click',event=>{if(selecting()&&!event.target.closest(controls)){event.preventDefault();event.stopPropagation();}},true);
    view.addEventListener('dblclick',event=>{const content=event.target.closest('[contenteditable=true]');if(content&&frame.dataset.activeGroup==='select'){edit(content,event);event.preventDefault();event.stopPropagation();}},true);
    view.addEventListener('pointermove',event=>{
      if(lastTap&&Math.hypot(event.clientX-lastTap.x,event.clientY-lastTap.y)>8)lastTap=null;
      if(!drag||event.pointerId!==drag.id)return;
      const p=api.worldPoint(event),dx=p.x-drag.start.x,dy=p.y-drag.start.y;
      if(Math.hypot(dx,dy)<3/(Number(frame.dataset.zoomLevel)/100)&&!drag.changed)return;
      drag.changed=true;ink.dataset.tx=String(drag.tx+dx);ink.dataset.ty=String(drag.ty+dy);ink.setAttribute('transform',`translate(${ink.dataset.tx} ${ink.dataset.ty})`);updateOutline();event.preventDefault();event.stopPropagation();
    },true);
    view.addEventListener('pointerup',event=>{if(drag&&event.pointerId===drag.id){finishInk(false);event.stopPropagation();}},true);
    view.addEventListener('pointercancel',()=>finishInk(true));view.addEventListener('lostpointercapture',()=>finishInk(true));
    view.addEventListener('touchstart',event=>{if(event.touches.length>1)finishInk(true);},{passive:true});
    frame.addEventListener('click',event=>{if(drag&&event.target.closest('[data-gesture-undo],[data-gesture-redo],[data-group],.pan-control'))finishInk(true);},true);
    frame.addEventListener('keydown',event=>{
      if(drag&&(event.key==='Escape'||(event.ctrlKey||event.metaKey)&&['z','y'].includes(event.key.toLowerCase()))){event.preventDefault();event.stopImmediatePropagation();finishInk(true);return;}
      if(!selecting()||event.target.closest('[contenteditable=true],input,select'))return;
      if(!ink){const block=frame.querySelector('.note-block.selected');if(block&&['Backspace','Delete'].includes(event.key)){event.preventDefault();const restore=api.snapshot();block.remove();api.select(null);api.remember(restore);}return;}
      if(['Backspace','Delete'].includes(event.key)){event.preventDefault();event.stopPropagation();const restore=api.snapshot(),mask=ink.dataset.eraseMask&&svg.querySelector('#'+ink.dataset.eraseMask);ink.remove();mask?.remove();ink=null;api.remember(restore);updateOutline();}
    },true);
    function showTextFormat(){
      const selection=document.getSelection();
      if(frame.classList.contains('mobile')||!selection?.rangeCount||selection.isCollapsed){rich.hidden=true;return;}
      const selected=selection.getRangeAt(0),a=(selection.anchorNode?.nodeType===1?selection.anchorNode:selection.anchorNode?.parentElement)?.closest('[contenteditable=true]'),b=(selection.focusNode?.nodeType===1?selection.focusNode:selection.focusNode?.parentElement)?.closest('[contenteditable=true]');
      if(!a||a!==b||!frame.contains(a)||!frame.contains(b)||frame.dataset.pan==='on'||frame.dataset.draw==='on'){rich.hidden=true;return;}
      range=selected.cloneRange();formatEditor=a;rich.hidden=false;const node=selection.anchorNode?.nodeType===1?selection.anchorNode:selection.anchorNode?.parentElement;const heading=node?.closest('h1,h2');rich.querySelector('select').value=heading?.tagName.toLowerCase()||'p';
      for(const button of rich.querySelectorAll('button'))button.setAttribute('aria-pressed',String(document.queryCommandState(button.dataset.richFormat)));
      const r=selected.getBoundingClientRect(),v=view.getBoundingClientRect();if(r.bottom<api.usableTop()||r.top>v.bottom){rich.hidden=true;return;}rich.style.left=Math.max(v.left+4,Math.min(v.right-rich.offsetWidth-4,r.left+r.width/2-rich.offsetWidth/2))+'px';rich.style.top=(r.top-rich.offsetHeight-8>api.usableTop()?r.top-rich.offsetHeight-8:Math.min(v.bottom-rich.offsetHeight-4,r.bottom+8))+'px';
    }
    function restoreRange(){if(!formatEditor?.isConnected||!range)return false;formatEditor.focus({preventScroll:true});const s=document.getSelection();s.removeAllRanges();s.addRange(range);api.activate();return true;}
    rich.addEventListener('pointerdown',event=>{if(event.target.closest('button'))event.preventDefault();});
    rich.addEventListener('click',event=>{const b=event.target.closest('[data-rich-format]');if(!b||!restoreRange())return;api.format(b.dataset.richFormat);showTextFormat();});
    rich.addEventListener('change',event=>{if(event.target.matches('[data-rich-style]')&&restoreRange()){api.header(event.target.value);showTextFormat();}});
    document.addEventListener('selectionchange',showTextFormat);
    document.addEventListener('pointermove',event=>{pointer=event;updateCursor();updateMore();},{passive:true});
    document.addEventListener('pointerdown',event=>{pointer=event;updateCursor();if(!rich.contains(event.target)&&!frame.contains(event.target))rich.hidden=true;},{passive:true});
    document.addEventListener('pointerup',event=>{if(event.pointerType==='touch'){cursor.hidden=true;pointer=null;}},{passive:true});
    const leave=()=>{cursor.hidden=true;pointer=null;};document.documentElement.addEventListener('pointerleave',leave);view.addEventListener('pointerleave',leave);window.addEventListener('scroll',()=>{updateOutline();showTextFormat();},{passive:true});
    if(frame.classList.contains('mobile')&&window.visualViewport){const vv=window.visualViewport,accessory=frame.querySelector('.keyboard-accessory'),keyboard=frame.querySelector('.keyboard');const adjust=()=>{const native=frame.classList.contains('editing')&&window.matchMedia('(pointer:coarse)').matches&&window.innerHeight-vv.height>120;frame.classList.toggle('native-keyboard',native);if(native){const r=frame.getBoundingClientRect();Object.assign(accessory.style,{left:Math.max(vv.offsetLeft,r.left+frame.clientLeft)+'px',width:Math.min(frame.clientWidth,vv.width)+'px',top:vv.offsetTop+vv.height-accessory.offsetHeight+'px'});}else for(const key of ['left','width','top'])accessory.style.removeProperty(key);};vv.addEventListener('resize',adjust);vv.addEventListener('scroll',adjust);new MutationObserver(adjust).observe(frame,{attributes:true,attributeFilter:['class']});}
    window.addEventListener('blur',()=>{finishInk(true);cursor.hidden=true;pointer=null;rich.hidden=true;});
    view.addEventListener('scroll',()=>{updateCursor();updateOutline();requestAnimationFrame(showTextFormat);},{passive:true});window.addEventListener('resize',()=>{updateOutline();showTextFormat();});
    new MutationObserver(()=>{updateCursor();updateOutline();if(!frame.classList.contains('editing'))rich.hidden=true;}).observe(frame,{attributes:true,attributeFilter:['data-ink-mode','data-ink-width','data-ink-color','data-zoom-level','data-active-group','data-pan','data-draw','class']});
    new MutationObserver(updateOutline).observe(svg,{childList:true,subtree:true});
    frame._polish={clear(){lastTap=null;ink=null;updateOutline();rich.hidden=true;},cancel:()=>finishInk(true)};
  }
  window.NotesCanvasPolish={install};
})();
