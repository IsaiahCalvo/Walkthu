/** Browser qualification for the synthetic page-link route. No network writes or customer inputs.
 * Start the local web server first; see docs/research/page-link-focus-integration.md.
 * Uses an existing Playwright installation, optionally WALKTHU_PLAYWRIGHT_MODULE.
 */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path = require('node:path');
const {chromium}=require(process.env.WALKTHU_PLAYWRIGHT_MODULE || 'playwright');
const output = path.resolve(process.argv[2] || '/tmp/walkthu-page-link-browser');
const url = process.env.WALKTHU_PAGE_LINK_URL || 'http://localhost:3016/dev/indoor-page-links';
fs.mkdirSync(output, {recursive:true});
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});const results=[];try{
 for(const viewport of [{width:1280,height:890},{width:390,height:844}]){
  const page=await browser.newPage({viewport});page.setDefaultTimeout(15000);const errors=[],consoleErrors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')consoleErrors.push(m.text())});
  await page.goto(url,{waitUntil:'domcontentloaded',timeout:120000});assert.match(await page.title(),/Page connections/);assert.equal(await page.locator('main').count(),1);
  const normal=page.locator('.pld-document');await normal.evaluate(el=>el.scrollTop=140);const oldScroll=await normal.evaluate(el=>el.scrollTop);
  const before=await page.locator('[data-sheet-key="plan-level-1:0"] svg').boundingBox();
  await page.getByRole('button',{name:'Link pages',exact:true}).click();await page.waitForTimeout(400);
  console.log('ENTRY',viewport.width,await page.getByRole('button',{name:'Link pages',exact:true}).getAttribute('aria-pressed'),'focus roots',await page.locator('.plf-focus').count(),'errors',errors,consoleErrors);await page.screenshot({path:path.join(output,`entry-${viewport.width}.png`)});const fitted=await page.locator('.plf-plan').boundingBox();assert.ok(fitted.width<before.width,'entry fits/shrinks existing preview');assert.equal(await normal.getAttribute('inert'),'');assert.equal(await normal.getAttribute('aria-hidden'),'true');
  const order=await page.getByTestId('viewer-toolbar').getByRole('button').evaluateAll(bs=>bs.map(b=>b.getAttribute('aria-label')));assert.equal(order[order.indexOf('Pin current tool')+1],'Link pages');
  const boxes=await page.locator('.plf-edge').evaluateAll(bs=>bs.map(b=>({hit:b.getBoundingClientRect().width,visual:b.firstElementChild.getBoundingClientRect().width})));assert.ok(boxes.every(b=>b.hit===44&&b.visual===28));
  await page.getByRole('button',{name:'Connect page bottom',exact:true}).click();await page.getByRole('searchbox').waitFor();await page.waitForTimeout(300);
  const placement=await page.locator('.plf-picker-position').getAttribute('data-placement');if(viewport.width===390)assert.equal(placement,'sheet');
  const scroll=page.getByRole('region',{name:'Available pages'});const thumb=page.locator('[data-scroll-thumb="vertical"]');assert.equal(await thumb.getAttribute('data-state'),'hidden');
  await scroll.evaluate(el=>{el.scrollTop=40;el.dispatchEvent(new Event('scroll'))});assert.equal(await thumb.getAttribute('data-state'),'visible');assert.equal(await thumb.evaluate(el=>getComputedStyle(el).width),'5px');
  await page.waitForTimeout(900);assert.equal(await thumb.getAttribute('data-state'),'hidden');
  await scroll.evaluate(el=>el.scrollTop=0);await page.getByRole('button',{name:/^Page 3,/}).click();await page.getByRole('button',{name:'Continue',exact:true}).click();
  await page.screenshot({path:path.join(output,`review-${viewport.width}.png`)});await page.getByRole('button',{name:'Connect pages',exact:true}).click();assert.equal(await page.getByRole('button',{name:'Manage bottom connection to Page 3',exact:true}).count(),1);
  await page.getByRole('button',{name:'Manage bottom connection to Page 3',exact:true}).click();await page.getByRole('button',{name:'Open Page 3',exact:true}).click();assert.equal(await page.getByRole('button',{name:'Manage top connection to Page 1',exact:true}).count(),1);
  await page.getByRole('button',{name:'Manage top connection to Page 1',exact:true}).click();await page.getByRole('button',{name:'Open Page 1',exact:true}).click();
  await page.getByRole('button',{name:'Manage right connection to Page 2',exact:true}).click();await page.getByRole('button',{name:'Choose a different page',exact:true}).click();await page.getByRole('button',{name:/^Page 6,/}).click();await page.getByRole('button',{name:'Review replacement',exact:true}).click();assert.match(await page.getByRole('dialog').innerText(),/Page 1 right → Page 2 will be unlinked in both directions/);
  await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'detached'});assert.equal(await page.getByRole('dialog').count(),0);assert.equal(await page.getByRole('button',{name:'Manage right connection to Page 2',exact:true}).evaluate(el=>el===document.activeElement),true);
  await page.getByRole('button',{name:'Connect page left',exact:true}).click();await page.waitForTimeout(300);await page.screenshot({path:path.join(output,`picker-${viewport.width}.png`)});await page.keyboard.press('Escape');
  // Escape on toolbar and selecting another tool both exit only this host's mode.
  await page.getByRole('button',{name:'Link pages',exact:true}).focus();await page.keyboard.press('Escape');assert.equal(await page.locator('.plf-focus').count(),0);assert.equal(await normal.evaluate(el=>el.scrollTop),oldScroll);
  await page.getByRole('button',{name:'Link pages',exact:true}).click();await page.waitForTimeout(300);await page.getByRole('button',{name:'Draw tools',exact:true}).click();assert.equal(await page.locator('.plf-focus').count(),0);assert.equal(await page.getByRole('button',{name:'Link pages',exact:true}).getAttribute('aria-pressed'),'false');
  await page.getByRole('button',{name:'Pan tool',exact:true}).click();await page.emulateMedia({reducedMotion:'reduce'});await page.getByRole('button',{name:'Link pages',exact:true}).click();await page.waitForTimeout(100);assert.equal(await page.locator('.plf-plan').evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);assert.deepEqual(consoleErrors,[]);
  results.push({viewport,placement,hit_and_visible_sizes:boxes,entry_width_before:before.width,entry_width_after:fitted.width,normal_scroll_restored:oldScroll,page_errors:errors,console_errors:consoleErrors,passed:true});await page.close();
 }
 const selected = await browser.newPage({viewport:{width:1504,height:1046}});
 const selectedErrors=[]; selected.on('pageerror', e=>selectedErrors.push(e.message));
 await selected.goto(url,{waitUntil:'domcontentloaded',timeout:120000});
 await selected.getByRole('button',{name:'Select Page 3',exact:true}).click();
 await selected.getByRole('button',{name:'Link pages',exact:true}).click();
 await selected.getByRole('button',{name:'Connect page left',exact:true}).click();
 await selected.getByRole('button',{name:/^Page 1,/}).click();
 await selected.waitForTimeout(400);
 await selected.screenshot({path:path.join(output,'selected-desktop.png')});
 assert.deepEqual(selectedErrors,[]);
 fs.writeFileSync(path.join(output,'browser-results.json'),JSON.stringify({browser:browser.version(),playwright:require((process.env.WALKTHU_PLAYWRIGHT_MODULE || 'playwright')+'/package.json').version,url,results,selected_state:{viewport:{width:1504,height:1046},page:3,edge:'left',candidate:1,candidate_opposite_edge:'occupied by Page 2',page_errors:selectedErrors},evidence_limit:'Synthetic session-only fixture, Chromium responsive emulation; no production PDF, persistence, physical device or positioning accuracy qualification'},null,2)+'\n');
 console.log(JSON.stringify(results));
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
