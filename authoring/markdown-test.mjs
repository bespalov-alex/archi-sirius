import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {unzipSync,strFromU8} from 'fflate';
import {projectDirectory} from '../resources/static/archistudio/project-directory.js';
import {packModels} from '../resources/static/archistudio/model-archive.js';
import {zipProject,openProjectZip} from './project-zip.js';

const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']});
try{
  const page=await browser.newPage({viewport:{width:1500,height:950}});
  page.setDefaultTimeout(9000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const uid=()=>crypto.randomUUID(),modelId=uid(),id=uid();
  const sheet={id:uid(),modelId,modelName:'Root',name:'Booking',archimateVersion:'4',appearance:{grid:true},folders:[],nodes:[],links:[]};
  const doc={id,title:'Guide',body:'# Start\n\n<strong>Formatted</strong> and *italic*\n\nFinish',section:'solutions',views:[],revisions:[]};
  const card={id:uid(),concept:id,family:'markdown',kind:'MarkdownDocument',name:'Guide',x:300,y:120,width:300,height:240};
  const file={id:uid(),filename:'notes.txt',title:'Attachment',content:'VGVzdA=='};
  sheet.nodes.push(card);
  const overview={...sheet,id:uid(),name:'System overview',nodes:[{id:uid(),concept:uid(),family:'erd',kind:'Entity',name:'Orders',x:0,y:0,width:120,height:64}]};
  const {manifest,files}=projectDirectory({project:uid(),name:'Docs',models:packModels([sheet,overview]),documents:{revision:0,data:{
    rootModel:modelId,documents:[doc],attachments:[file],assessments:{[id]:{visibility:'Archived'}}}}});
  await page.goto(process.argv[2]+'/archistudio/workbench.html');
  await page.locator('#palette-list details').first().waitFor();
  await page.locator('#project-file').setInputFiles({name:'docs.zip',mimeType:'application/zip',buffer:Buffer.from(zipProject('space.json',manifest,files))});
  const tree=page.locator('#diagrams'),docRow=tree.locator('[data-tree-key="document/'+id+'"]');
  const block=page.locator('#diagram [data-node="'+card.id+'"]');
  await block.waitFor();
  assert(!(await block.textContent()).includes('<strong>'));
  assert.equal(await block.locator('tspan[font-weight="700"]').filter({hasText:'Formatted'}).count(),1);
  await block.click();
  assert(await docRow.evaluate(el=>el.hasAttribute('data-selected')));
  const iconPaths=[];
  for(const kind of ['view','document','file']){
    const icon=tree.locator('[data-tree-icon="'+kind+'"] path').first();
    iconPaths.push(await icon.getAttribute('d'));
  }
  assert.equal(new Set(iconPaths).size,3,'Each resource type has its own silhouette');
  await docRow.dblclick();
  const panel=page.locator('.inline-markdown'),visual=panel.locator('.toastui-editor-ww-container .ProseMirror');
  await visual.waitFor();
  for(const kind of ['view','document'])assert.equal(await page.locator('#open-views [data-tree-icon="'+kind+'"] path').first().getAttribute('d'),iconPaths[kind==='view'?0:1]);
  assert(await panel.getByRole('button',{name:'Mark a canvas excerpt'}).getAttribute('title'));
  assert.equal(await panel.getByText('Document purpose',{exact:true}).count(),0);
  const rect=await panel.boundingBox(),head=await panel.locator('header strong').boundingBox();
  await page.mouse.move(head.x+3,head.y+4);await page.mouse.down();await page.mouse.move(head.x+50,head.y+29);await page.mouse.up();
  assert((await panel.boundingBox()).x>rect.x+30);
  const height=()=>panel.locator('.toastui-editor-main').evaluate(el=>el.clientHeight);
  const before=await height();await panel.evaluate(el=>el.style.height=(el.offsetHeight+80)+'px');assert((await height())>before+65);
  // Insert between two existing paragraphs and keep the same position after reopening.
  const sourceMode=process.argv.includes('--source');
  if(sourceMode){
    await panel.locator('.toastui-editor-mode-switch .tab-item').filter({hasText:'Markdown'}).click();
    await panel.locator('.toastui-editor-md-container .ProseMirror').click();
    await page.keyboard.press('Control+End');
  }else await visual.locator('p').filter({hasText:'Finish'}).click();
  await page.keyboard.press('Home');
  await panel.getByRole('button',{name:'Insert canvas',exact:true}).click();
  await page.locator('#dialog-body select').selectOption(overview.id);
  await page.locator('#dialog-confirm').click();
  if(sourceMode)await panel.locator('.toastui-editor-mode-switch .tab-item').filter({hasText:'WYSIWYG'}).click();
  const img=visual.locator('img[alt="System overview"]');await img.waitFor();
  await page.waitForFunction(()=>document.querySelector('.inline-markdown .ProseMirror img[alt="System overview"]')?.naturalWidth>0);
  assert(await visual.evaluate(el=>el.innerHTML.indexOf('<img')<el.innerHTML.indexOf('Finish')));
  await panel.getByRole('button',{name:'Close',exact:true}).click();
  await docRow.dblclick();
  await img.waitFor();
  await block.locator('image').waitFor({state:'attached'});
  for(const format of ['PDF','DOCX']){
    const download=page.waitForEvent('download');
    await panel.getByRole('button',{name:format,exact:true}).click();
    const bytes=await readFile(await (await download).path());
    if(format==='PDF')assert.match(bytes.toString('latin1'),/\/Subtype\s*\/Image/);
    else{
      const entries=unzipSync(bytes);assert(Object.keys(entries).some(name=>name.startsWith('word/media/')&&entries[name].length>100));
      const xml=strFromU8(entries['word/document.xml']);
      assert(xml.indexOf('Formatted')<xml.indexOf('<w:drawing>')&&xml.indexOf('<w:drawing>')<xml.indexOf('Finish'));
    }
  }
  const download=page.waitForEvent('download');
  await page.evaluate(()=>window.studioCommand('export-project-zip'));
  const zip=openProjectZip(await readFile(await (await download).path()));
  const ref=zip.manifest.files.find(f=>f.id===id&&f.role==='markdown');
  const body=zip.readFiles([ref])(ref.path,ref);
  assert((await body).includes('archisirius://canvas/'+overview.id));
  assert.deepEqual(errors,[]);
  console.log('Verified formatted SVG cards, tree tracking, editor dragging and resizing, inline canvas previews and embedded PDF and DOCX images.');
}finally{await browser.close()}
