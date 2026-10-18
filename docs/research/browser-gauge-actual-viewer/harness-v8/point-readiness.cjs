/* Authored UI fixture checks only, never a solver pose/feature/calibration API. */
'use strict';
function classifyPointVisibility(s,requirePicker=false){
 const finite=n=>typeof n==='number'&&Number.isFinite(n),p=s?.point,r=s?.pageRect,v=s?.viewportRect,w=s?.windowRect;
 if(!p||![p.x,p.y,r?.width,r?.height,s?.sourceWidth,s?.sourceHeight].every(finite)||r.width<=0||r.height<=0||s.sourceWidth<=0||s.sourceHeight<=0)return{ready:false,reason:'invalid-page-geometry'};
 const inside=rect=>rect&&[rect.left,rect.top,rect.right,rect.bottom].every(finite)&&p.x>rect.left&&p.x<rect.right&&p.y>rect.top&&p.y<rect.bottom;
 if(!inside(r))return{ready:false,reason:'outside-target-page'};
 if(!inside(v))return{ready:false,reason:'outside-actual-viewport'};
 if(!inside(w))return{ready:false,reason:'outside-browser-window'};
 if(!Array.isArray(s.activePageNumbers)||s.activePageNumbers.length===0||!s.activePageNumbers.every(n=>n===String(s.expectedSheet)))return{ready:false,reason:'active-page-indicator-mismatch'};
 if(requirePicker&&s.hitIsPicker!==true)return{ready:false,reason:'pointer-hit-is-not-picker'};
 return{ready:true,reason:'actual-target-visible-and-ready'};
}
function inspectPoint({pageKey='fixture-pdf:0',expectedSheet=1,t=null}={}){
 const page=document.querySelector('[data-page-key="'+pageKey+'"]'),viewport=document.querySelector('[data-testid="viewer-viewport"]'),picker=document.querySelector('[data-testid="physical-location-picker"]');
 const rect=node=>{if(!node)return null;const r=node.getBoundingClientRect();return{left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height};};
 const pageRect=rect(page),viewportRect=rect(viewport),sourceWidth=Number(page?.dataset.pageSourceWidth),sourceHeight=Number(page?.dataset.pageSourceHeight),scale=Math.min(sourceWidth,sourceHeight)*.25;
 const point=pageRect?{x:pageRect.left+pageRect.width*(.5-scale*(t?.[0]??0)/sourceWidth),y:pageRect.top+pageRect.height*(.5-scale*(t?.[1]??0)/sourceHeight)}:null;
 const hit=point&&Number.isFinite(point.x)&&Number.isFinite(point.y)?document.elementFromPoint(point.x,point.y):null;
 return{pageKey,expectedSheet,pageRect,viewportRect,sourceWidth,sourceHeight,point,windowRect:{left:0,top:0,right:innerWidth,bottom:innerHeight},hitIsPicker:!!picker&&hit===picker,hitTag:hit?.tagName??null,hitTestId:hit?.getAttribute('data-testid')??null,
 activePageNumbers:[...document.querySelectorAll('button[aria-label="Edit page number"]')].filter(node=>{const r=node.getBoundingClientRect();return r.width>0&&r.height>0&&r.right>0&&r.bottom>0&&r.left<innerWidth&&r.top<innerHeight;}).map(node=>node.textContent.trim()),
 visiblePages:[...document.querySelectorAll('[data-page-key]')].map(node=>({key:node.dataset.pageKey,rect:rect(node)})).filter(row=>row.rect.width>0&&row.rect.height>0&&row.rect.right>0&&row.rect.bottom>0&&row.rect.left<innerWidth&&row.rect.top<innerHeight)};
}
async function runIndependentCases(specs,run){const failures=[];for(const spec of specs)try{await run(spec);}catch(error){failures.push({name:spec.name,error:String(error.stack||error).slice(0,12000)});}return failures;}
module.exports={classifyPointVisibility,inspectPoint,runIndependentCases};
