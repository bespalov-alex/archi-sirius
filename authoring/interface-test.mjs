import {projectDirectory} from '../resources/static/archistudio/project-directory.js';
import {packModels} from '../resources/static/archistudio/model-archive.js';
import {openSpace} from './space-fixture.mjs';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']});
try {
  const page=await browser.newPage({viewport:{width:1800,height:1050}});
  page.setDefaultTimeout(8000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(process.argv[2]+'/archistudio/workbench.html');
  const palette=page.locator('#palette-list');
  await palette.locator('details').first().waitFor();
  assert.equal(await palette.locator('details[open]').count(),0);
  await page.locator('#palette-tabs [data-mode=bpmn]').click();
  const events=palette.locator('details').filter({has:page.locator('summary',{hasText:/^Events$/})}).first();
  await events.locator(':scope > summary').click();
  await events.getByText('End',{exact:true}).click();
  await palette.locator('[data-kind=EndEvent]').waitFor();
  await page.locator('#palette-tabs [data-mode=free]').click();
  const single=palette.locator(':scope > details');
  assert.equal(await single.count(),1);
  assert(await single.evaluate(el=>el.open));
  await single.locator('summary').click();
  await page.locator('#palette-tabs [data-mode=bpmn]').click();
  await page.locator('#palette-tabs [data-mode=free]').click();
  assert.equal(await single.evaluate(el=>el.open),false);
  await page.locator('#palette-tabs [data-mode=bpmn]').click();
  assert(await palette.locator('[data-kind=EndEvent]').isVisible());
  const search=page.locator('#palette-search');await search.fill('User Task');
  assert(await palette.locator('[data-kind=UserTask]').isVisible());
  await search.fill('');assert(!await palette.locator('[data-kind=UserTask]').isVisible());
  const command=cmd=>page.evaluate(cmd=>window.studioCommand(cmd),cmd);
  await command('settings');
  await page.locator('[name=language]').selectOption('ru');
  await page.getByRole('button',{name:'Готово',exact:true}).click();
  assert.equal(await page.locator('html').getAttribute('lang'),'ru');
  assert(await page.locator('#app-menus > details > summary').allTextContents().then(names=>names.includes('Пространство') && names.includes('Правка')));
  assert.equal(await page.locator('#tree-search').getAttribute('placeholder'),'Найти по имени элемента');
  await page.reload();await page.locator('#app-menus > details > summary').first().waitFor();
  assert.equal(await page.locator('html').getAttribute('lang'),'ru');
  await page.locator('#palette-tabs [data-mode=bpmn]').click();
  assert(await palette.locator('[data-kind=EndEvent]').isVisible());
  assert.equal(await palette.locator('[data-kind=EndEvent]').innerText(),'Конечное событие');
  const modelA=crypto.randomUUID(),modelB=crypto.randomUUID();
  const make=(name,i)=>({id:crypto.randomUUID(),concept:crypto.randomUUID(),name,kind:'ApplicationComponent',family:'application',x:i*200+300,y:100,width:144,height:72});
  const nodes=[make('Name',0),make('Name',1)];
  const link={id:crypto.randomUUID(),externalId:crypto.randomUUID(),source:nodes[0].id,target:nodes[1].id,name:'Name',kind:'Association'};
  const sheet=(modelId,name,nodes,links)=>({modelId,id:crypto.randomUUID(),name,modelName:name,archimateVersion:'4',nodes,links,appearance:{grid:true,routing:'straight'},folders:[]});
  const a=sheet(modelA,'Source',nodes,[link]),b=sheet(modelB,'Target',[],[]);
  await openSpace(page,[a,b]);
  const tree=page.locator('#diagrams');
  await tree.locator('[data-model]').first().waitFor();
  assert.equal(await tree.locator('[data-model="'+modelB+'"] [data-tree-key*="/elements/"]').count(),0);
  assert.equal(await tree.locator('[data-tree-key$="/root-elements"]').count(),0);
  assert.equal(await tree.locator('summary[data-tree-key$="/Documents"]').count(),0);
  const row=tree.locator('[data-relationship="'+link.externalId+'"]').first();
  async function reveal(locator){
    await locator.evaluate(el=>{for(let p=el.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true});
    await locator.click();
  }
  await reveal(row);
  const patterns=page.locator('#visual-properties .line-pattern button');
  assert.equal(await patterns.locator('svg[aria-hidden=true]').count(),4);
  for(const key of ['solid','dashed','dotted','']){
    const option=patterns.and(page.locator('[data-pattern="'+key+'"]'));
    assert.equal(await option.textContent(),'');
    assert(await option.getAttribute('aria-label'));
    assert.equal(await option.getAttribute('title'),await option.getAttribute('aria-label'));
    await option.click();
    assert.equal(await option.getAttribute('aria-pressed'),'true');
  }
  await command('copy');
  await reveal(tree.locator('[data-view="'+b.id+'"]').first());await command('paste');
  const graph=page.locator('#diagram');await graph.locator('[data-link]').first().waitFor();
  assert.equal(await graph.locator('[data-node]').count(),2);
  assert.equal(await graph.locator('[data-link]').count(),1);
  await command('paste-clone');
  assert.equal(await graph.locator('[data-node]').count(),4);
  assert.equal(await graph.locator('[data-link]').count(),2);
  const visual=page.locator('#visual-properties');
  const targetNodes=tree.locator('[data-model="'+modelB+'"] [data-concept]');
  await reveal(targetNodes.first());
  const before=await visual.evaluate(e=>{e.scrollTop=220;return e.scrollTop});
  assert(before>0);await reveal(targetNodes.nth(1));
  assert.equal(await visual.evaluate(e=>e.scrollTop),before);
  assert.equal(await page.locator('#inspector input[name=name]').inputValue(),'Name');
  await page.locator('#remove').click();
  const scope=page.locator('.delete-options');
  // Force wrapping as in a narrow Russian dialog and compare the clickable faces.
  await scope.evaluate(el=>el.style.width='160px');
  const heights=await scope.locator('.scope-option span').evaluateAll(faces=>faces.map(el=>el.getBoundingClientRect().height));
  assert(heights[0]>0);assert.equal(heights[0],heights[1]);
  assert(await scope.locator('input[value=view]').isChecked());
  await page.locator('#dialog-cancel').click();
  await command('settings');await page.locator('[name=language]').selectOption('en');
  await page.getByRole('button',{name:'Done',exact:true}).click();
  assert.equal(await graph.locator('[data-node]').count(),4);
  const menu=page.locator('#app-menus > details').filter({has:page.locator('summary',{hasText:/^Window$/})});
  assert(!(await page.locator('#app-menus > details > summary').allTextContents()).includes('View'));
  await menu.locator(':scope > summary').click();
  assert.equal(await menu.locator('.menu > :last-child').innerText(),'Reset window layout');
  assert.equal(await menu.locator('.menu > :nth-last-child(2)').evaluate(el=>el.tagName),'HR');
  await menu.locator(':scope > summary').click();
  await reveal(targetNodes.first());
  const styles=visual.locator('.font-row .format-buttons button');
  await styles.nth(0).click();await styles.nth(1).click();
  assert.equal(await styles.nth(0).getAttribute('aria-pressed'),'true');
  assert.equal(await styles.nth(1).getAttribute('aria-pressed'),'true');
  assert(await styles.evaluateAll(buttons=>buttons.length===4&&buttons.slice(1).every((b,i)=>Math.abs(b.getBoundingClientRect().left-buttons[i].getBoundingClientRect().right)<=1)));
  const assessments=page.locator('#inspector .assessments');
  await assessments.locator(':scope > summary').click();
  const journal=assessments.getByRole('table',{name:'Assessment journal'});
  assert.deepEqual(await journal.getByRole('columnheader').allTextContents(),['Date','Assessment','Record']);
  const modal=page.locator('.assessment-dialog[open]');
  for(const [type,value] of [['usage','Active'],['policy','Restricted']]){
    await assessments.getByRole('button',{name:'Add assessment'}).click();
    assert.equal(await modal.getByLabel('Assessment type').locator('option').count(),2);
    await modal.getByLabel('Assessment type').selectOption(type);
    await modal.getByLabel('Value',{exact:true}).selectOption(value);
    await modal.getByLabel('Scope').fill('Production');
    await modal.getByRole('button',{name:'Record assessment'}).click();
  }
  await journal.getByRole('row').filter({hasText:'Usage'}).getByRole('button',{name:'Add verification'}).click();
  await modal.getByLabel('Verification result').selectOption('Verified');
  await modal.getByLabel('Source').fill('https://example.org/evidence');
  await modal.getByLabel('Reason').fill('Access log');
  await modal.getByRole('button',{name:'Record verification'}).click();
  await reveal(targetNodes.nth(1));await reveal(targetNodes.first());
  await assessments.locator(':scope > summary').click();
  const check=journal.getByRole('row').filter({hasText:'Verified'});
  assert((await check.textContent()).includes('Usage'));
  await check.locator('summary').click();
  assert.equal(await check.getByRole('link').getAttribute('href'),'https://example.org/evidence');
  // Exercise real directory handles through the same open/rename/save commands as a local project.
  const parentId=crypto.randomUUID(),childId=crypto.randomUUID(),projectId=crypto.randomUUID();
  const members=['First','Second','Third','Fourth'].map(make);
  const primary=sheet(parentId,'Orders',members,[]);
  const nested=sheet(childId,'Payments',[],[]);
  primary.folders=[{section:'archimate',path:['Moved']}];
  const attachment={id:'binary',title:'Bytes',filename:'bytes.bin',spaceId:childId,content:'/wA='};
  const bundle=projectDirectory({project:projectId,name:'Folder test',models:packModels([primary,nested]),
    documents:{revision:0,data:{parents:{[childId]:parentId},attachments:[attachment]}}});
  await page.evaluate(async ({manifest,files})=>{
    const {writeDirectory}=await import('./project-directory.js');
    const root=await navigator.storage.getDirectory();
    const dir=await root.getDirectoryHandle('rename',{create:true});
    window.showDirectoryPicker=async()=>dir;
    await writeDirectory(dir,'space.json',manifest,new Map(files));
  },{manifest:bundle.manifest,files:[...bundle.files]});
  await command('project-file');
  const model=tree.locator('[data-model="'+parentId+'"]');
  const memberRows=members.map(n=>model.locator('[data-concept="'+n.concept+'"]'));
  async function expand(item){
    await item.evaluate(el=>{for(let p=el.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true});
  }
  await reveal(memberRows[2]);await expand(memberRows[0]);await memberRows[0].click({modifiers:['Shift']});
  assert.equal(await model.locator('[data-concept][aria-pressed=true]').count(),3);
  const folder=model.locator('summary').filter({hasText:/^Moved$/});
  await memberRows[1].dragTo(folder);
  const moved=folder.locator('..');
  assert.deepEqual(new Set(await moved.locator('[data-concept]').evaluateAll(rows=>rows.map(r=>r.dataset.concept))),new Set(members.slice(0,3).map(n=>n.concept)));
  await model.locator(':scope > summary').click({button:'right'});
  await page.getByRole('menuitem',{name:'Rename child space…',exact:true}).click();
  await page.locator('#dialog input[name=name]').fill('Sales');
  await page.getByRole('button',{name:'Rename',exact:true}).click();
  await command('file-save');
  async function disk(){
    return page.evaluate(async()=>{
      const {readDirectoryFile}=await import('./project-directory.js');
      const dir=await window.showDirectoryPicker();
      const manifest=JSON.parse(await readDirectoryFile(dir,'space.json'));
      return {manifest,dirs:await Array.fromAsync(dir.keys()),binary:await readDirectoryFile(dir,'Sales/Payments/attachments/binary.bin',{role:'file'})};
    });
  }
  let saved=await disk();
  assert(!saved.dirs.includes('Orders'));assert(saved.dirs.includes('Sales'));
  assert.equal(saved.binary,attachment.content);
  assert.deepEqual(saved.manifest.files.filter(f=>f.role==='space').map(f=>f.id).sort(),[parentId,childId].sort());
  assert.equal(saved.manifest.files.find(f=>f.id===primary.id).path,'Sales/Orders.canvas.json');
  await command('close-project');
  await command('project-file');
  assert.equal(await model.locator(':scope > summary').innerText(),'Sales');
  assert.equal(await model.locator('[data-view="'+primary.id+'"]').count(),1);
  // A colliding unmanaged file must survive and the old model must still open.
  await page.evaluate(async()=>{
    const dir=await window.showDirectoryPicker(),destination=await dir.getDirectoryHandle('Revised',{create:true});
    const writer=await (await destination.getFileHandle('space.json',{create:true})).createWritable();
    await writer.write('user file');await writer.close();
  });
  await model.locator(':scope > summary').click();
  const nameField=page.locator('#inspector input[name=name]');
  await nameField.fill('Revised');await nameField.press('Enter');
  await command('file-save');
  assert.equal((await disk()).manifest.files.find(f=>f.id===parentId).name,'Sales');
  await page.evaluate(async()=>{
    const dir=await window.showDirectoryPicker(),foreign=await dir.getDirectoryHandle('Revised');
    if(await (await (await foreign.getFileHandle('space.json')).getFile()).text()!=='user file')throw Error('Untracked file changed');
    await foreign.removeEntry('space.json');
    const old=await dir.getDirectoryHandle('Sales'),writer=await (await old.getFileHandle('keep.txt',{create:true})).createWritable();
    await writer.write('Keep');await writer.close();
  });
  await command('file-save');
  assert.deepEqual(await page.evaluate(async()=>{
    const dir=await window.showDirectoryPicker(),old=await dir.getDirectoryHandle('Sales');
    return Array.fromAsync(old.keys());
  }),['keep.txt']);
  await command('close-project');
  await page.evaluate(()=>{window.showDirectoryPicker=async()=>(await navigator.storage.getDirectory()).getDirectoryHandle('empty',{create:true})});
  await command('local-new');await page.locator('#dialog input[name=name]').fill('Root');
  await page.locator('#dialog-confirm').click();
  const root=tree.locator('[data-project] > summary').filter({hasText:/^Root$/});
  await root.waitFor();
  await root.click({button:'right'});
  await page.getByRole('menuitem',{name:'New child space',exact:true}).click();
  await page.locator('#dialog input[name=name]').fill('Child');await page.locator('#dialog-confirm').click();
  await command('file-save');
  saved=await disk();
  assert(saved.manifest.rootSpace.id);
  const child=saved.manifest.files.find(f=>f.role==='space'&&f.name==='Child');
  assert(child);assert.equal(saved.manifest.files.filter(f=>f.role==='canvas').length,0);
  await command('close-project');await command('project-file');
  const childRow=tree.locator('[data-model="'+child.id+'"] > summary');
  await childRow.waitFor();
  assert.equal(await root.locator('..').locator('[data-view]').count(),0);
  await childRow.click({button:'right'});await page.getByRole('menuitem',{name:'New canvas…',exact:true}).click();
  await page.locator('#dialog input[name=name]').fill('Plan');await page.locator('#dialog-confirm').click();
  await command('file-save');
  assert.deepEqual((await disk()).manifest.files.filter(f=>f.role==='canvas').map(f=>[f.space,f.name]),[[child.id,'Plan']]);
  const component={...make('CIAM',0),x:96,y:192,width:160,height:80};
  const service={...make('Booking',1),family:'business',kind:'BusinessService',x:32,y:32,width:512,height:80};
  const realization={id:crypto.randomUUID(),source:component.id,target:service.id,kind:'Realization',name:'',
    route:{source:{side:'top',ratio:.25},target:{side:'bottom',ratio:104/512},points:[]}};
  const routingCanvas=sheet(crypto.randomUUID(),'Booking',[component,service],[realization]);
  routingCanvas.appearance.routing='smooth';
  await openSpace(page,[routingCanvas]);
  const shape=graph.locator('[data-node="'+component.id+'"]');
  const path=graph.locator('[data-link="'+realization.id+'"] > path[marker-end]').first();
  await shape.waitFor();
  const coordinates=()=>path.evaluate(p=>{
    const length=p.getTotalLength(),start=p.getPointAtLength(0),end=p.getPointAtLength(length);
    return [start.x,end.x,length,Math.abs(start.y-end.y)];
  });
  const original=await coordinates();
  const drag=await shape.evaluate(el=>{
    const bounds=el.getBoundingClientRect(),matrix=el.getScreenCTM();
    for(let y=bounds.top+8;y<bounds.bottom-8;y+=8)for(let x=bounds.left+8;x<bounds.right-8;x+=8){
      if(document.elementFromPoint(x,y)?.closest('[data-node]')===el)return {x,y,distance:40*matrix.a};
    }
  });
  assert(drag);await page.mouse.move(drag.x,drag.y);await page.mouse.down();
  await page.mouse.move(drag.x+drag.distance,drag.y,{steps:6});await page.mouse.up();
  const shifted=await coordinates();
  assert.deepEqual(shifted,[original[0]+40,original[1]+40,original[2],original[3]]);
  await command('undo');assert.deepEqual(await coordinates(),original);
  assert.deepEqual(errors,[]);
  console.log('Verified interface controls, range moves, empty spaces, disk renames and straight connector dragging.');
}finally{await browser.close()}
