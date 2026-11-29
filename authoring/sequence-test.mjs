import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const origin=process.argv[2];
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']});
try {
  const context=await browser.newContext({permissions:['clipboard-read','clipboard-write'],viewport:{width:1600,height:1000}});
  const page=await context.newPage();
  await page.goto(origin+'/archistudio/workbench.html');
  const script='title Покупка\nactor "Покупатель" as U\ndatabase "Продажи" as DB\nalt Оплата\nU->DB:Заказ\nelse Повтор\nnote over U,DB:Проверить\nDB-->>U:Ответ\nend';
  const {xml,graph}=await page.evaluate(async source=>{
    const {readSequence,drawioXML}=await import('/archistudio/interchange.js');
    const graph=readSequence(source).sheets[0];
    return {xml:drawioXML(graph),graph};
  },script);
  async function preview(xml){
    const form=new FormData();form.append('format','drawio');form.append('file',new Blob([xml]),'checkout.drawio');
    const res=await fetch(origin+'/api/archistudio/archive/preview',{method:'POST',body:form});
    assert.equal(res.status,200,await res.clone().text());
    return (await res.json()).sheets.find(s=>s.name==='Покупка');
  }
  const imported=await preview(xml);
  assert.equal(await page.evaluate(async sheet=>(await import('/archistudio/sequence.js')).sequenceText(sheet),imported),script);
  const native=await preview(xml.replace(/ studio(?:Sequence|Kind)="[^"]*"/g,''));
  assert(native.nodes.some(n=>n.kind==='SequenceDatabase'));
  assert(native.links.some(l=>l.kind==='ReturnMessage'&&l.route.messageOffset>0));
  const project={format:'archi-sirius-project',version:1,project:crypto.randomUUID(),name:'Test',sheets:[graph],documents:{revision:0,data:{}}};
  await page.locator('#project-file').setInputFiles({name:'Test.archiproject',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))});
  const view=page.locator('[data-view="'+graph.id+'"]').first();
  await view.waitFor({state:'attached'});
  await view.evaluate(el=>{for(let p=el.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;el.click()});
  const canvas=page.locator('#diagram');
  await canvas.locator('[data-link]').first().waitFor();
  await page.evaluate(()=>window.studioCommand('sequence-source'));
  const area=page.locator('[name=sequence-source]');
  assert.equal(await area.inputValue(),script);
  await area.fill(script.replace('Заказ','Новый заказ'));
  await page.getByRole('button',{name:'Apply to view'}).click();
  await canvas.locator('[data-link][aria-label*="Новый заказ"]').waitFor();
  await canvas.dispatchEvent('contextmenu',{clientX:710,clientY:320});
  await page.getByRole('menuitem',{name:'Copy view as PNG',exact:true}).click();
  await page.getByText('View image copied',{exact:true}).waitFor();
  const signature=await page.evaluate(async()=>{
    try {
      const image=(await navigator.clipboard.read()).find(item=>item.types.includes('image/png'));
      if(!image)return false;
      const bytes=await (await image.getType('image/png')).slice(0,8).arrayBuffer();
      return Array.from(new Uint8Array(bytes));
    }catch{return false}
  });
  assert.deepEqual(signature,[137,80,78,71,13,10,26,10]);
  console.log('Verified editable sequence import/export, standard draw.io UML, source editing and PNG clipboard.');
}finally{await browser.close()}
