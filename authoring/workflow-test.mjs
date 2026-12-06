import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {openProjectZip} from './project-zip.js';
import {readDirectory} from '../resources/static/archistudio/project-directory.js';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const scratch=await mkdtemp(join(tmpdir(),'archisirius-test-'));
const output=ext=>join(scratch,'transition.'+ext);
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:1450,height:950},acceptDownloads:true});
page.setDefaultTimeout(20000);
page.on('pageerror',e=>console.log('PAGE',e.message));page.on('console',m=>{if(m.type()==='error')console.log('Console',m.text())});
page.on('dialog',async d=>{console.log('dialog',d.message());await d.accept()});
const origin=process.argv[2];
const vault=origin+'/api/archistudio/vault';
let ownedProject;
async function readBundle(path){
  const zip=openProjectZip(await readFile(path));
  const bundle=await readDirectory(zip.manifest,zip.readFiles(zip.manifest.files));
  const response=await fetch(origin+'/api/archistudio/archive/unpack',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(bundle.models)});
  assert(response.ok);bundle.sheets=await response.json();
  return bundle;
}
try{
await page.addInitScript(()=>{window.showDirectoryPicker=async()=>(await navigator.storage.getDirectory()).getDirectoryHandle('working',{create:true})});
await page.goto(process.argv[2]+'/archistudio/workbench.html');
const cmd=c=>page.evaluate(c=>window.studioCommand(c),c);
await page.locator('#app-menus summary').first().waitFor();
const created=page.waitForResponse(r=>r.request().method()==='POST'&&r.url()===vault+'/upload');
await cmd('vault-new');await page.locator('#dialog input').fill('Authoring QA '+Date.now());await page.locator('#dialog-confirm').click();await page.locator('#dialog').waitFor({state:'hidden'});
const upload=await created;ownedProject=(await upload.json()).project.id;
const replay=await fetch(vault+'/upload',{method:'POST',headers:{'Content-Type':'application/json'},body:upload.request().postData()});
assert(replay.ok);assert.equal((await replay.json()).project.id,ownedProject);
const initial=await (await fetch(vault+'/'+ownedProject)).json();
const imported=page.waitForResponse(r=>r.url().endsWith('/archive/preview'));
await page.locator('#xml-file').setInputFiles(new URL('../examples/order.xml',import.meta.url).pathname);await imported;
await page.waitForFunction(()=>!document.querySelector('#xml-file').disabled);
await cmd('documents-0');
let pane=page.locator('dialog.library-dialog').last();const click=name=>pane.getByRole('button',{name,exact:true}).click();
await click('New document');await pane.getByLabel('Title',{exact:true}).fill('Inventory transition');
await click('Insert diagram');await pane.getByLabel('Model canvas').selectOption({label:'Order fulfilment / Operations'});await click('Insert');await page.waitForFunction(()=>document.querySelectorAll('.library-dialog').length===1);
await click('Generate scope');await click('Review scope');await click('Insert or refresh tables');
await click('Apply draft to project');await click('Issue revision');await pane.getByText(/Revision 1/).waitFor();
for(const format of ['DOCX','PDF']){
const promise=page.waitForEvent('download');await click('Export '+format);await (await promise).saveAs(output(format.toLowerCase()));
}
await click('Close');
assert.deepEqual((await (await fetch(vault+'/'+ownedProject)).json()).project,initial.project);
await cmd('vault-save');await page.waitForFunction(()=>document.querySelector('#save-status').textContent==='Saved');
const file=page.waitForEvent('download');await cmd('export-project-zip');await (await file).saveAs(output('zip'));
const bundle=await readBundle(output('zip'));assert.equal(bundle.documents.data.documents.length,1);assert.ok(bundle.sheets.some(s=>s.nodes.length>0));
page.removeAllListeners('dialog');page.on('dialog',d=>d.dismiss());
await cmd('close-project');
await page.locator('#project-file').setInputFiles(output('zip'));
await page.waitForFunction(()=>document.querySelector('#toast').textContent==='Project file opened.');
await cmd('documents-0');await click('Inventory transition · Draft');await pane.getByText(/Revision 1/).waitFor();
const again=page.waitForEvent('download');await click('PDF');await (await again).saveAs(output('restored.pdf'));
assert.equal((await readFile(output('docx'))).subarray(0,2).toString(),'PK');
assert.equal((await readFile(output('restored.pdf'))).subarray(0,5).toString(),'%PDF-');
await click('Close');
await cmd('documents-2');await click('New document');await pane.getByLabel('Title',{exact:true}).fill('Event delivery');
await click('Add rule');await pane.getByLabel('Rule text',{exact:true}).fill('Consumers process a repeated event only once.');
await click('Issue revision');await pane.getByText(/Revision 1/).waitFor();await click('Close');
await cmd('documents-1');await click('New document');await click('Cite document');
await pane.getByLabel('Document',{exact:true}).selectOption({label:'Standards & Guidelines / Event delivery'});
await pane.getByLabel('Rule',{exact:true}).selectOption({index:1});await click('Insert citation');await click('Apply draft to project');
await click('Close');
const portable=page.waitForEvent('download');await cmd('export-project-zip');await (await portable).saveAs(output('updated.zip'));
const updated=await readBundle(output('updated.zip'));
assert.equal(updated.project,bundle.project);
assert.equal(updated.documents.data.documents.length,3);
page.removeAllListeners('dialog');page.on('dialog',d=>d.accept());
const beforeSync=(await (await fetch(vault+'/'+ownedProject)).json()).project;
assert.equal(updated.source.id,ownedProject);
await page.evaluate(()=>{window.showDirectoryPicker=async()=>(await navigator.storage.getDirectory()).getDirectoryHandle('reopened',{create:true})});
assert.deepEqual((await (await fetch(vault+'/'+ownedProject)).json()).project,beforeSync);
await cmd('vault-save');assert.equal((await (await fetch(vault+'/'+ownedProject)).json()).project.documents,3);
await cmd('documents-2');await pane.getByRole('button',{name:'Event delivery · Draft'}).waitFor();
await click('Close');
const zoom=()=>page.locator('#zoom-label').textContent();
await page.locator('#diagram').focus();await page.keyboard.press('Control+0');assert.equal(await zoom(),'100%');
await page.keyboard.press('Control+=');assert.equal(await zoom(),'120%');
await cmd('note');
const view=page.locator('#diagram');await view.click({position:{x:650,y:220}});
await view.locator('[data-node][aria-label="Note (Note)"]').waitFor();
await cmd('clone');assert.equal(await view.locator('[data-node][aria-label="Note (Note)"]').count(),2);
await cmd('copy');await cmd('paste');assert.equal(await view.locator('[data-node][aria-label="Note (Note)"]').count(),3);
const journal=page.waitForEvent('download');await cmd('export-project-zip');const edited=await readBundle(await (await journal).path());
const notes=edited.sheets.flatMap(s=>s.nodes).filter(n=>n.kind==='Note');
assert.equal(notes.length,3);assert(notes.every(n=>n.concept===n.id),'Notes are view-owned annotations.');
assert.deepEqual(new Set(updated.documents.data.documents.map(d=>d.section)),new Set(['solutions','adr','standards']));
const copies=[];
for(let i=0;i<2;i++){
  const folder='bakery-copy-'+i;
  await page.evaluate(folder=>{window.showDirectoryPicker=async()=>(await navigator.storage.getDirectory()).getDirectoryHandle(folder,{create:true})},folder);
  await cmd('examples');await page.locator('#dialog-confirm').click();await page.locator('#dialog').waitFor({state:'hidden'});
  copies.push(await page.evaluate(async folder=>{
    const dir=await (await navigator.storage.getDirectory()).getDirectoryHandle(folder);
    const file=await (await dir.getFileHandle('space.json')).getFile();
    return JSON.parse(await file.text()).project;
  },folder));
}
assert.notEqual(copies[0],copies[1]);
console.log('Verified independent project copies, typed document folders, immutable revisions, DOCX and PDF.');
 }catch(error){console.log('Workbench message:',await page.locator('#toast').textContent());throw error}finally{
if(ownedProject){
  const project=(await (await fetch(vault+'/'+ownedProject)).json()).project;
  await fetch(vault+'/'+ownedProject+'?expected='+encodeURIComponent(project.modified),{method:'DELETE'});
}
await browser.close();await rm(scratch,{recursive:true,force:true})}
