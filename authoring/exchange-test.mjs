import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {readFile,writeFile} from 'node:fs/promises';

const origin=process.argv[2];
const source=await readFile(new URL('../examples/order.xml',import.meta.url),'utf8');
const extended=source.replace('<name>Prepare order</name>', '<name xml:lang="en">Prepare order</name><name xml:lang="ru">Подготовка</name><properties><property propertyDefinitionRef="pd"><value xml:lang="en">3</value><value xml:lang="ru">4</value></property></properties>')
  .replace('<views>', '<organizations><item><label>Team</label><item identifierRef="id-team"/></item><item><label>Empty</label></item></organizations><organizations><item identifierRef="id-team"/></organizations><propertyDefinitions><propertyDefinition identifier="pd" type="number"><name>Score</name></propertyDefinition></propertyDefinitions><views>')
  .replace('<relationships>', '<relationships><relationship identifier="access" xsi:type="Access" source="id-process" target="id-app" accessType="Read"/>')
  .replace('<view identifier="id-operations"', '<view identifier="id-second" xsi:type="Diagram"><name>Details</name></view><view identifier="id-operations"')
  .replace('<connection identifier="id-view-assignment"', '<node identifier="caption" xsi:type="Label" x="25" y="140" w="160" h="60"><label>Check</label><viewRef ref="id-second"/></node><connection identifier="graphical" xsi:type="Line" source="id-view-process" target="id-view-team"/><connection identifier="id-view-assignment"')
  .replace('target="id-view-process"/>','target="id-view-process"><sourceAttachment x="170" y="50"/><bendpoint x="200" y="50"/><targetAttachment x="245" y="60"/></connection>');
async function preview(bytes,name='test.xml'){
  const form=new FormData();form.append('format','xml');form.append('file',new Blob([bytes]),name);
  const res=await fetch(origin+'/api/archistudio/archive/preview',{method:'POST',body:form});assert.equal(res.status,200,await res.clone().text());return res.json();
}
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']});
try{
  const page=await browser.newPage();await page.goto(origin+'/archistudio/workbench.html');
  const noViews=await preview(source.replace(/<views>[\s\S]*?<\/views>/,''));
  assert.equal(noViews.active,null);assert.equal(noViews.sheets.length,1);assert.equal(noViews.sheets[0].externalId,'archi-sirius:inventory');
  const input=await preview(extended);
  const output=await page.evaluate(async({sheets})=>{
    const {exchangeDocument}=await import('/archistudio/exchange-document.js');
    const {packModels,unpackModels}=await import('/archistudio/model-archive.js');
    const saved=packModels(sheets);return exchangeDocument(unpackModels(saved,{'3.2':[]}));
  },input);
  if(process.env.EXCHANGE_OUTPUT)await writeFile(process.env.EXCHANGE_OUTPUT,output);
  assert.match(output,/xml:lang="ru">Подготовка/);assert.match(output,/xml:lang="ru">4/);assert.match(output,/accessType="Read"/);
  assert.match(output,/<viewRef ref="id-second"/);assert.match(output,/sourceAttachment x="170" y="50"/);assert.match(output,/bendpoint x="200" y="50"/);
  const again=await preview(output);
  assert.equal(again.sheets.length,input.sheets.length);
  const view=again.sheets.find(s=>s.name==='Operations');assert.equal(view.links.filter(l=>l.details?.exchange?.graphicalLine).length,1);
  assert.equal(again.sheets.find(s=>s.externalId==='archi-sirius:inventory').links.length,3);
  const fixture=await readFile(new URL('../examples/order.archimate',import.meta.url),'utf8');
  const native=await preview(fixture.replace('<child xsi:type="archimate:DiagramObject"', '<child xsi:type="archimate:Note" id="sample-note" name="Separate title"><bounds x="20" y="5" width="60" height="40"/><content>  first\nsecond &amp; third  </content></child><child xsi:type="archimate:DiagramObject"'),'test.archimate');
  for(const body of ['  first\nsecond & third  ','','Edited < & >']){
    const archi=await page.evaluate(async({sheets,body})=>{
      sheets.flatMap(s=>s.nodes).find(n=>n.kind==='Note').details.label=body;
      return (await import('/archistudio/exchange-document.js')).archiDocument(sheets);
    },{sheets:native.sheets,body});
    const imported=await preview(archi,'edited.archimate');const note=imported.sheets.flatMap(s=>s.nodes).find(n=>n.kind==='Note');
    assert.equal(note.name,'Separate title');assert.equal(note.details.label,body);
  }
  console.log('Verified viewless imports, XML metadata and languages, graphical lines, attachment coordinates and editable native Archi note content.');
}finally{await browser.close()}
