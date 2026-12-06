import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const origin=process.argv[2],api=origin+'/api/archistudio/vault';
const name='Working copies '+Date.now();
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']});
const create=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,description:'Two editors'})});
assert(create.ok);
const {id}=await create.json();
const snapshot=()=>fetch(api+'/'+id).then(r=>r.json());
async function checkout(){
  const page=await browser.newPage({viewport:{width:1450,height:950}});
  page.setDefaultTimeout(10000);
  await page.addInitScript(()=>{window.showDirectoryPicker=async()=>(await navigator.storage.getDirectory()).getDirectoryHandle('copy',{create:true})});
  await page.goto(origin+'/archistudio/workbench.html');
  await page.locator('#app-menus summary').first().waitFor();
  const cmd=c=>page.evaluate(c=>window.studioCommand(c),c);
  await cmd('open-stored-project');
  await page.getByRole('row').filter({hasText:name}).getByRole('button',{name:'Open',exact:true}).click();
  await page.getByRole('table').waitFor({state:'hidden'});
  const manifest=()=>page.evaluate(async()=>{
    const handle=await (await window.showDirectoryPicker()).getFileHandle('space.json');
    return JSON.parse(await (await handle.getFile()).text());
  });
  assert.equal((await manifest()).source.id,id);
  return {page,cmd,manifest};
}
try{
  const alice=await checkout();
  const initial=await snapshot();
  assert(initial.sheets.every(s=>s.externalId==='archi-sirius:inventory'));
  await alice.page.locator('#diagrams [data-model] > summary').first().click({button:'right'});
  await alice.page.getByRole('menuitem',{name:'New canvas…',exact:true}).click();
  await alice.page.locator('#dialog input[name=name]').fill('Shared canvas');
  await alice.page.locator('#dialog-confirm').click();
  await alice.cmd('vault-save');
  const bob=await checkout();
  assert.notEqual((await alice.manifest()).project,(await bob.manifest()).project);
  async function addNote(editor,x){
    await editor.cmd('note');await editor.page.locator('#diagram').click({position:{x,y:220}});
    await editor.page.locator('#diagram [data-node]').first().waitFor();
  }
  await addNote(alice,610);await addNote(bob,690);
  await alice.cmd('vault-save');
  const first=await snapshot();assert.equal(first.sheets.filter(s=>s.externalId!=='archi-sirius:inventory').length,1);assert(first.sheets.some(s=>s.nodes.length===1));
  const pull=bob.cmd('reload-project');
  await bob.page.getByRole('button',{name:'Apply choices'}).click();
  await pull;
  assert.equal((await snapshot()).project.modified,first.project.modified);
  assert.equal((await bob.manifest()).source.pending,true);
  await bob.cmd('close-project');await bob.page.getByRole('button',{name:'Save, push and close'}).click();
  await bob.page.getByRole('heading',{name:'No project open'}).waitFor();
  const saved=(await snapshot()).sheets.filter(s=>s.externalId!=='archi-sirius:inventory');assert.equal(saved.length,2);
  assert(saved.every(v=>v.nodes.length===1));assert.notEqual(saved[0].nodes[0].id,saved[1].nodes[0].id);
  assert.equal((await bob.manifest()).source.pending,false);
  console.log('Verified separate folders, two concurrent view edits, pull with both copies and push on close.');
}finally{
  const {project}=await snapshot();
  await fetch(api+'/'+id+'?expected='+encodeURIComponent(project.modified),{method:'DELETE'});
  await browser.close();
}
