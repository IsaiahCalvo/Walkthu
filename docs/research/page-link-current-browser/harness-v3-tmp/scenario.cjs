/* Real WalkthroughViewer fixture, derived from page-link-owner-browser-check.cjs.
 * Read-only app source; only authored local links/IndexedDB are changed by UI. */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {chromium} = require(process.env.WALKTHU_PLAYWRIGHT_MODULE);
const output = path.resolve(process.argv[2]);
const origin = 'http://127.0.0.1:3067';
const url = origin + '/dev/indoor-page-links/host';
assert(!fs.existsSync(output), 'fresh browser evidence output');
fs.mkdirSync(output);
const results = [], cleanupErrors = [];
function publish(name, value) { fs.writeFileSync(path.join(output,name), JSON.stringify(value,null,2)+'\n'); }
const settle = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
async function saveBrowse(page) {
  await page.getByRole('button',{name:'Link pages',exact:true}).focus();
  return page.evaluate(() => {
    const v=document.querySelector('[data-testid="viewer-viewport"]');
    window.__pageLinkQA={opener:document.activeElement,pages:[...v.querySelectorAll('[data-page-key]')],
      transform:v.firstElementChild?.style.transform,pageNumber:document.querySelector('[aria-label="Edit page number"]')?.textContent,scroll:[]};
    for(let n=v;n;n=n.parentElement) {window.__pageLinkQA.scroll.push({n,x:n.scrollLeft,y:n.scrollTop});if(n.dataset.testid==='walkthrough-viewer')break;}
    return {pages:window.__pageLinkQA.pages.length};
  });
}
async function done(page) {
  await page.getByRole('button',{name:'Done',exact:true}).click();
  await page.getByTestId('viewer-page-link-overlay').waitFor({state:'detached'});
  const restored=await page.evaluate(() => {
    const a=window.__pageLinkQA,v=document.querySelector('[data-testid="viewer-viewport"]');
    return {samePages:a.pages.every(n=>n.isConnected&&v.contains(n)),sameTransform:a.transform===v.firstElementChild?.style.transform,
      sameScroll:a.scroll.every(({n,x,y})=>n.isConnected&&n.scrollLeft===x&&n.scrollTop===y),
      sameFocus:document.activeElement===a.opener&&a.opener.isConnected,samePageNumber:a.pageNumber===document.querySelector('[aria-label="Edit page number"]')?.textContent,inert:v.inert,hidden:v.getAttribute('aria-hidden')};
  });
  assert(restored.samePages&&restored.sameTransform&&restored.sameScroll&&restored.sameFocus&&restored.samePageNumber&&!restored.inert&&restored.hidden!=='true',JSON.stringify(restored));
  return restored;
}
async function armAnimation(page) {
  await page.evaluate(() => {
    const q=window.__pageLinkMotion={samples:[],events:[],done:false,started:false};
    // Start from the actual Link click, not automation's pre-click wait. Capture
    // one pre-paint rectangle, then observe real animation frames only.
    const begin=e=>{
      if(q.started||!e.target.closest?.('[aria-label="Link pages"]'))return;
      document.removeEventListener('click',begin,true);q.started=true;
      const start=performance.now();let frame=0,observer;
      const capture=()=>{const n=document.querySelector('.plf-plan');if(!n)return false;const r=n.getBoundingClientRect();
        if(q.samples.length<68)q.samples.push({t:performance.now()-start,x:r.x,y:r.y,w:r.width,h:r.height,arrived:n.parentElement.dataset.arrived});return true;};
      const event=e=>{if(e.target.matches?.('.plf-plan')&&q.events.length<32)q.events.push({type:e.type,property:e.propertyName,t:performance.now()-start});};
      for(const e of ['transitionrun','transitionstart','transitionend','transitioncancel'])document.addEventListener(e,event,true);
      observer=new MutationObserver(()=>{if(capture())observer.disconnect();});observer.observe(document.body,{childList:true,subtree:true});
      const sample=()=>{capture();if(++frame<65&&performance.now()-start<1200)requestAnimationFrame(sample);else{
        observer.disconnect();for(const e of ['transitionrun','transitionstart','transitionend','transitioncancel'])document.removeEventListener(e,event,true);q.done=true;}};
      requestAnimationFrame(sample);
    };
    document.addEventListener('click',begin,true);
  });
}
async function motionResult(page, required) {
  await page.waitForFunction(()=>window.__pageLinkMotion.done);
  const q=await page.evaluate(()=>window.__pageLinkMotion);
  assert(q.samples.length>=3,'actual plan geometry sampled');
  const first=q.samples[0],last=q.samples.at(-1);
  const distance=(a,b)=>Math.max(...['x','y','w','h'].map(k=>Math.abs(a[k]-b[k])));
  const changed=distance(first,last)>2;
  const intermediate=q.samples.some(s=>distance(s,first)>.25&&distance(s,last)>.25);
  const transitions=q.events.some(e=>e.type==='transitionstart')&&q.events.some(e=>e.type==='transitionend');
  if(required)assert(changed&&intermediate&&transitions,'actual intermediate motion required, not CSS-duration-only evidence');
  return {...q,changed,intermediate,transitions,required};
}
async function outerHit(page, side) {
  const locator=page.locator(`.plf-edge[data-side="${side}"]`);
  await locator.click({trial:true}); // Observe actual actionability/stability, no center click.
  const hit=await locator.evaluate(n=>{const r=n.getBoundingClientRect(),d=n.querySelector('.plf-edge-disc').getBoundingClientRect();
    const x=r.x+r.width/2+18,y=r.y+r.height/2,h=document.elementFromPoint(x,y);
    return{x,y,width:r.width,height:r.height,discWidth:d.width,discHeight:d.height,unobstructed:!!h&&(h===n||n.contains(h))};});
  assert(hit.width===44&&hit.height===44&&hit.discWidth===28&&hit.discHeight===28&&hit.unobstructed,'outer hit-ring geometry');
  await page.mouse.click(hit.x,hit.y);
  await page.getByRole('searchbox',{name:'Find a page',exact:true}).waitFor();
  return hit;
}
async function railInterruption(page) {
  const rail=page.getByTestId('floor-rail');
  if(await rail.getAttribute('data-open')!=='true')await page.getByRole('button',{name:'Expand sidebar',exact:true}).click();
  await page.getByRole('button',{name:'Sheets',exact:true}).click();
  const sheet=rail.getByRole('button',{name:/\bSheet 2\b/});
  await sheet.waitFor();
  // Tag only the real element for one bounded DOM-dispatch transaction. No app
  // state, CSS or animation scheduler is replaced. Pointer coverage is separate.
  await sheet.evaluate(n=>n.setAttribute('data-page-link-qa-rail-target',''));
  await saveBrowse(page);
  const interrupt=await page.evaluate(async()=>{
    const link=document.querySelector('[aria-label="Link pages"]');link.click();
    for(let i=0;i<8&&!document.querySelector('.plf-focus');i++)await Promise.resolve();
    const focus=document.querySelector('.plf-focus');
    const before=focus?.dataset.arrived??null;
    if(before!=='false')throw Error('rail interruption before-arrival condition not exercised');
    document.querySelector('[data-page-link-qa-rail-target]').click();
    return{before,dispatch:'actual-DOM-click-before-next-animation-frame'};
  });
  await page.waitForFunction(()=>document.querySelector('.plf-focus')?.dataset.arrived==='true'&&document.querySelector('.plf-page-caption')?.textContent==='Page 2 of 3');
  const hit=await outerHit(page,'top');
  await page.getByRole('button',{name:'Close page picker',exact:true}).click();
  const restored=await done(page);
  await sheet.evaluate(n=>n.removeAttribute('data-page-link-qa-rail-target'));
  return {...interrupt,hit,restored};
}
async function scenario(browser,spec) {
  const context=await browser.newContext({viewport:spec.viewport,reducedMotion:'no-preference',serviceWorkers:'block'});
  const page=await context.newPage();page.setDefaultTimeout(15000);page.setDefaultNavigationTimeout(60000);
  const errors=[],consoleErrors=[],consoleWarnings=[],blocked=[],requests=[];let failure;
  page.on('pageerror',e=>errors.length<16?errors.push(String(e.message).slice(0,1000)):errors[15]='page-error-overflow');
  page.on('console',m=>{if(m.type()==='error')consoleErrors.length<16?consoleErrors.push(m.text().slice(0,1000)):consoleErrors[15]='console-error-overflow';
    if(m.type()==='warning'&&consoleWarnings.length<16)consoleWarnings.push(m.text().slice(0,1000));});
  await context.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    if(!['http:','https:'].includes(u.protocol))return route.continue();
    if(u.origin!==origin||!['GET','HEAD'].includes(req.method())){if(blocked.length<32)blocked.push({method:req.method(),origin:u.origin,path:u.pathname});return route.abort('blockedbyclient');}
    if(requests.length<512)requests.push({method:req.method(),path:u.pathname});
    else throw Error('bounded request telemetry exceeded');
    if(u.pathname==='/api/walkthroughs/synthetic-page-link-host/annotations'&&req.method()==='GET')return route.fulfill({json:{annotations:[]}});
    return route.continue();
  });
  const result={name:spec.name,state:'running'};results.push(result);publish('progress.json',results);
  try {
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await page.getByTestId('walkthrough-viewer').waitFor();
    await page.locator('[data-page-key="fixture-pdf:0"] canvas').first().waitFor({timeout:60000});
    await page.waitForFunction(()=>document.querySelectorAll('[data-page-key]').length===3);
    assert.equal(await page.locator('nextjs-portal [data-nextjs-dialog]').count(),0,'no framework error dialog');
    if(spec.focusSize)for(let i=0;i<3;i++){
      const r=await page.getByTestId('viewer-viewport').evaluate(n=>{const r=n.parentElement.getBoundingClientRect();return{w:r.width,h:r.height};});
      if(Math.abs(r.w-600)<=1&&Math.abs(r.h-900)<=1)break;
      const v=page.viewportSize();await page.setViewportSize({width:Math.round(v.width+600-r.w),height:Math.round(v.height+900-r.h)});await settle(page);
    }
    const originalPage=Number(await page.getByRole('button',{name:'Edit page number',exact:true}).innerText());
    assert([1,2,3].includes(originalPage),'actual selected page');
    const order=await page.getByTestId('viewer-toolbar').getByRole('button').evaluateAll(ns=>ns.map(n=>n.getAttribute('aria-label')));
    const pin=order.findIndex(n=>n==='Pin current tool'||n==='Current tool is pinned');assert(pin>=0&&order[pin+1]==='Link pages');
    await saveBrowse(page);await armAnimation(page);
    await page.getByRole('button',{name:'Link pages',exact:true}).click();
    const overlay=page.getByTestId('viewer-page-link-overlay');
    await overlay.locator('.plh-preview[data-preview-state="ready"]').first().waitFor({timeout:30000});
    result.motion=await motionResult(page,spec.focusSize);
    const box=await overlay.locator('.plf-focus').boundingBox();
    if(spec.focusSize)assert(Math.abs(box.width-600)<=1&&Math.abs(box.height-900)<=1,'600x900 actual focus content');
    result.focusRect=box;result.viewport=page.viewportSize();
    assert.equal(await overlay.locator('.plf-plan').count(),1,'one selected plan');
    assert.equal(await page.getByTestId('viewer-viewport').getAttribute('inert'),'');
    const dimensions=await overlay.locator('.plf-edge').evaluateAll(ns=>ns.map(n=>{const r=n.getBoundingClientRect(),d=n.querySelector('.plf-edge-disc').getBoundingClientRect();return[r.width,r.height,d.width,d.height];}));
    assert(dimensions.length===4&&dimensions.every(a=>a.join(',')==='44,44,28,28'));result.dimensions=dimensions;
    const target=originalPage===3?1:3,available=[1,2,3].find(n=>n!==originalPage&&n!==target);
    await outerHit(page,'right');
    await page.getByRole('button',{name:new RegExp(`^Page ${target},`)}).click();
    await page.getByRole('button',{name:'Continue',exact:true}).click();
    await page.getByRole('button',{name:'Add pending connection',exact:true}).click();
    const connected=page.getByRole('button',{name:`Manage right connection to Page ${target}`,exact:true});await connected.waitFor();
    assert.equal(await connected.locator('.plf-edge-disc').getAttribute('data-connected'),'true');
    assert.equal(await connected.locator('.plf-edge-number').innerText(),String(target));
    await page.getByRole('button',{name:'New level',exact:true}).click();
    const input=page.getByRole('textbox',{name:'New level name',exact:true});await input.fill('Unfinished synthetic level');
    await input.evaluate(n=>window.__unfinishedQA=n);
    result.outerHit=await outerHit(page,'top');
    result.placement=await overlay.locator('.plf-picker-position').getAttribute('data-placement');
    if(spec.focusSize)assert.equal(result.placement,'anchored');
    const hidden=await overlay.locator('[data-page-link-context-controls]').evaluate(n=>({hidden:n.hidden,inert:n.inert,display:getComputedStyle(n).display}));
    assert.deepEqual(hidden,{hidden:true,inert:true,display:'none'});
    const neighbor=page.getByRole('button',{name:new RegExp(`^Page ${target},`)});
    assert((await neighbor.innerText()).includes(`Left → Page ${originalPage}`),'existing reciprocal link indication');
    const previews=overlay.locator('.plf-candidate .plh-preview');
    assert.equal(await previews.count(),2,'all actual alternative-page thumbnails');
    for(let i=0;i<await previews.count();i++){
      await previews.nth(i).scrollIntoViewIfNeeded();const image=previews.nth(i).locator('img');await image.waitFor();
      await image.evaluate(n=>new Promise((resolve,reject)=>{if(n.complete&&n.naturalWidth>0)return resolve();
        const timer=setTimeout(()=>reject(Error('thumbnail decode timeout')),10000);n.addEventListener('load',()=>{clearTimeout(timer);n.naturalWidth>0?resolve():reject(Error('empty thumbnail'));},{once:true});
        n.addEventListener('error',()=>{clearTimeout(timer);reject(Error('thumbnail decode error'));},{once:true});}));
    }
    const picker=await overlay.locator('.plf-picker-position').boundingBox(),viewport=page.viewportSize();
    assert(picker.x>=-1&&picker.y>=-1&&picker.x+picker.width<=viewport.width+1&&picker.y+picker.height<=viewport.height+1,'picker visible in browser viewport');
    await page.getByRole('searchbox',{name:'Find a page',exact:true}).fill(String(available));
    const candidate=page.getByRole('button',{name:new RegExp(`^Page ${available},`)});await candidate.click();
    assert.equal(await candidate.getAttribute('aria-pressed'),'true');
    await page.screenshot({path:path.join(output,spec.name+'-picker.png')});
    await page.getByRole('button',{name:'Close page picker',exact:true}).click();
    assert(await input.evaluate(n=>n===window.__unfinishedQA&&n.value==='Unfinished synthetic level'));
    result.restored=await done(page);
    assert.equal(Number(await page.getByRole('button',{name:'Edit page number',exact:true}).innerText()),originalPage);
    if(spec.focusSize)result.rail=await railInterruption(page);
    await page.screenshot({path:path.join(output,spec.name+'-done.png')});
    assert.deepEqual(blocked,[],'no unexpected external request or HTTP mutation');
    assert.deepEqual(errors,[]);
    result.expectedFontFallbackConsole=consoleErrors.filter(t=>t.includes('Walkthu cloud QA denied external ')&&t.includes(' before I/O')||/Failed to download [`']Geist(?: Mono|_Mono)?[`'] from Google Fonts\. Using fallback font instead/.test(t));
    assert.deepEqual(consoleErrors.filter(t=>!result.expectedFontFallbackConsole.includes(t)),[],'no unexplained app console errors');
    result.state='passed';
  } catch(e){failure=e;result.state='failed';result.failure=String(e.stack||e).slice(0,12000);
    await page.screenshot({path:path.join(output,spec.name+'-failed.png')}).catch(()=>{});
  } finally {
    result.requests=requests;result.blocked=blocked;result.errors=errors;result.consoleErrors=consoleErrors;result.consoleWarnings=consoleWarnings;
    try{await context.close();result.contextClosed=true;}catch(e){cleanupErrors.push('context:'+String(e));result.contextClosed=false;}
    publish('progress.json',results);
  }
  if(failure)throw failure;
}
(async()=>{
  let browser,failure;
  try{
    browser=await chromium.launch({executablePath:process.env.WALKTHU_CHROMIUM_EXECUTABLE,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
    const version=browser.version();publish('browser-version.json',{version});
    await scenario(browser,{name:'desktop-content-600x900',viewport:{width:1000,height:1100},focusSize:true});
    await scenario(browser,{name:'portrait-390x844',viewport:{width:390,height:844},focusSize:false});
  }catch(e){failure=String(e.stack||e).slice(0,12000);}
  finally{if(browser)try{await browser.close();}catch(e){cleanupErrors.push('browser:'+String(e));}}
  const passed=!failure&&!cleanupErrors.length&&results.length===2&&results.every(r=>r.state==='passed'&&r.contextClosed);
  publish('results.json',{schema:'walkthu-current-page-link-browser/v1',passed,cases:results,cleanupErrors,failure,
    authority:'authored real-viewer browser integration only; no customer/native/physical qualification'});
  console.log(JSON.stringify({passed,cases:results.length,output}));process.exitCode=passed?0:1;
})();
