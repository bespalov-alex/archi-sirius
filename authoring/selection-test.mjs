import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']});
try{
  const page=await browser.newPage({viewport:{width:1700,height:1000}});
  page.setDefaultTimeout(8000);
  await page.goto(process.argv[2]+'/archistudio/workbench.html');
  await page.locator('#app-menus summary').first().waitFor();
  const nodes=['Sender','Receiver','Employee'].map((name,i)=>({id:crypto.randomUUID(),concept:crypto.randomUUID(),name,kind:i===2?'BusinessActor':'ApplicationComponent',family:i===2?'business':'application',x:i%2*224,y:i===2?210:80,width:158,height:72}));
  const view={id:crypto.randomUUID(),modelId:crypto.randomUUID(),modelName:'Application',name:'Boundaries',archimateVersion:'4',nodes,links:[],folders:[],details:{folder:['Overview']},appearance:{grid:true}};
  const file={format:'archi-sirius-project',version:1,project:crypto.randomUUID(),name:'Selection',sheets:[view],documents:{revision:0,data:{}}};
  await page.locator('#project-file').setInputFiles({name:'Selection.archiproject',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(file))});
  const canvas=page.locator('#diagram'),active=page.locator('#diagrams [data-view][aria-current=true]');
  await active.waitFor();
  const domains=['Common','Business','Application','Technology','Strategy','Motivation','Implementation'];
  const common=['Service','Process','Function','Event','Role','Collaboration','Location','Path','And Junction','Or Junction','Grouping'];
  async function assertTypeOrder(list){
    assert.deepEqual(await list.locator(':scope > details > summary').allTextContents(),domains);
    assert.deepEqual(await list.locator(':scope > details').first().locator('button span').allTextContents(),common);
  }
  await assertTypeOrder(page.locator('#palette-list'));
  const root=page.locator('#diagrams details[data-project]');
  async function collapse(){
    await root.evaluate(e=>{e.open=false});
    await page.waitForFunction(()=>!document.querySelector('#diagrams details[data-project]').open);
  }
  // Choose an uncovered canvas point outside elements and floating panels.
  async function clickBackground(){
    const point=await canvas.evaluate(e=>{
      const r=e.getBoundingClientRect();
      for(let y=r.top+30;y<r.bottom-15;y+=20)for(let x=r.left+35;x<r.right-15;x+=20){
        const hit=document.elementFromPoint(x,y);
        if(hit?.closest('#diagram')&&!hit.closest('[data-node],[data-link],[data-control-node]'))return {x,y};
      }
    });
    assert(point);await page.mouse.click(point.x,point.y);
  }
  await collapse();await clickBackground();await active.waitFor();
  assert(await active.evaluate(e=>e.hasAttribute('data-selected')));
  const settings=page.locator('.view-settings');
  assert.equal(await settings.locator('legend').count(),0);
  assert.equal(await settings.getByRole('checkbox',{name:'Canvas grid'}).count(),1);
  await page.locator('#track-selection').click();await collapse();await clickBackground();assert(!await active.isVisible());
  await page.locator('#track-selection').click();
  await page.locator('#tree-search').fill('unrelated');
  async function clickNode(i){
    const g=canvas.locator('[data-node="'+nodes[i].id+'"]');
    const point=await g.evaluate(e=>{
      const r=e.getBoundingClientRect();
      for(let y=r.top+5;y<r.bottom-4;y+=7)for(let x=r.left+5;x<r.right-4;x+=7)
        if(document.elementFromPoint(x,y)?.closest('[data-node]')===e)return {x,y};
    });
    assert(point);await page.mouse.click(point.x,point.y);
  }
  await clickNode(0);
  await page.locator('#diagrams [data-concept="'+nodes[0].concept+'"][aria-pressed=true]').waitFor();
  await page.getByRole('button',{name:'Change element type…'}).click();
  await assertTypeOrder(page.locator('.type-picker-list'));
  await page.locator('#dialog-cancel').click();
  await page.evaluate(()=>window.studioCommand('connect'));
  await clickNode(1);
  const picker=page.locator('#dialog .relationship-types');
  await picker.waitFor();
  assert(await picker.locator('[data-kind=Flow]').evaluate(b=>b.querySelector('svg').getBoundingClientRect().bottom<=b.querySelector('span').getBoundingClientRect().top));
  for(const reverse of [false,true]){
    if(reverse)await page.locator('#dialog [data-direction=in]').click();
    assert.equal(await picker.locator('[data-kind]').count(),11);
    assert(await picker.locator('[data-kind=Triggering]').isDisabled());
    assert(await picker.locator('[data-kind=Composition]').isEnabled());
    assert.equal(await picker.locator('button:disabled[aria-pressed=true]').count(),0);
  }
  const summaries=page.getByRole('checkbox',{name:'Include derived relationships'});
  assert.equal(await summaries.isChecked(),false);
  await summaries.check();
  assert(await picker.locator('[data-kind=Access]').isDisabled());
  await picker.locator('[data-kind=Triggering]').click();
  assert.match(await page.locator('#dialog-body p').innerText(),/Receiver triggers Sender.*summary/);
  await summaries.uncheck();
  assert(await picker.locator('[data-kind=Triggering]').isDisabled());
  assert.equal(await picker.locator('[data-kind=Triggering]').getAttribute('aria-pressed'),'false');
  await summaries.check();
  await picker.locator('[data-kind=Triggering]').click();
  await page.locator('#dialog-confirm').click();
  await page.locator('#diagrams [data-relationship][aria-pressed=true]').waitFor();
  // Start a batch in a different order to the stored node order. Check the
  // intersection, reverse direction, per-target reuse and one-step undo.
  async function selectGroup(){
    await clickNode(1);
    await page.keyboard.down('Shift');
    try{await clickNode(0);await clickNode(2)}finally{await page.keyboard.up('Shift')}
    await page.locator('#connect').click();
    await picker.waitFor();
  }
  await selectGroup();
  assert.deepEqual(await picker.locator('button').evaluateAll(items=>items.map(e=>e.dataset.kind)),['Association']);
  await summaries.check();
  assert(await picker.locator('[data-kind=Triggering]').isVisible());
  await summaries.uncheck();
  await page.locator('#dialog [data-direction=in]').click();
  assert.match(await page.locator('#dialog-body p').innerText(),/Sender, Employee.*Receiver/);
  await page.locator('#dialog-confirm').click();
  assert.equal(await canvas.locator('[data-link]').count(),3);
  await selectGroup();
  await page.locator('#dialog [data-direction=in]').click();
  assert.equal(await page.locator('#dialog select[name^=existing]').count(),2);
  await page.locator('#dialog-confirm').click();
  assert.equal(await canvas.locator('[data-link]').count(),3);
  await page.evaluate(()=>window.studioCommand('undo'));
  assert.equal(await canvas.locator('[data-link]').count(),1);
  const contextAllowed=locator=>locator.evaluate(el=>el.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true})));
  assert.equal(await contextAllowed(page.locator('#palette-search')),true);
  assert.equal(await contextAllowed(page.locator('#palette-tabs')),false);
  assert.equal(await page.locator('#palette-list > details > summary > .palette-group-icon').count(),domains.length);
  console.log('Verified batch intersection, reversal, reuse, one-step undo and context menu handling.');
  console.log('Verified canvas selection tracking, view settings, palette and type-picker order, and direct, derived and unavailable connection types.');
}finally{await browser.close()}
