import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';

const origin=process.argv[2];
async function preview(bytes,format,name){
  const form=new FormData();
  form.append('format',format);form.append('file',new Blob([bytes]),name);
  const response=await fetch(origin+'/api/archistudio/archive/preview',{method:'POST',body:form});
  assert.equal(response.status,200);return (await response.json()).sheets;
}
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']});
try {
  const page=await browser.newPage();
  await page.goto(origin+'/archistudio/workbench.html');
  const vertex=(id,style,value,x)=>'<mxCell id="'+id+'" vertex="1" parent="1" style="'+style+'" value="'+value+'"><mxGeometry as="geometry" x="'+x+'" width="100" height="64"/></mxCell>';
  const fixture='<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>'+
    vertex('a','shape=mxgraph.bpmn.task;taskMarker=user','Check',0)+vertex('b','shape=mxgraph.bpmn.task2;taskMarker=service','Send',240)+
    vertex('c','shape=mxgraph.flowchart.annotation_2;labelBackgroundColor=#FFFFFF','First&#10;Second',400)+
    vertex('d','text;labelBackgroundColor=#ddeeff','Plain',550)+
    '<mxCell id="e" parent="1" edge="1" source="a" target="c" value="Explains" style="endArrow=none;labelWidth=90"><mxGeometry as="geometry" relative="1" x="0.5"><mxPoint as="offset" x="32" y="48"/></mxGeometry></mxCell></root></mxGraphModel>';
  const first=(await preview(fixture,'drawio','tasks.drawio'))[0];
  async function exportStandard(sheet){
    return page.evaluate(async sheet=>{
      const {drawioXML}=await import('/archistudio/interchange.js');
      const doc=new DOMParser().parseFromString(drawioXML(sheet),'text/xml');
      for(const cell of doc.querySelectorAll('mxCell'))for(const a of Array.from(cell.attributes))if(a.name.startsWith('studio'))cell.removeAttribute(a.name);
      return new XMLSerializer().serializeToString(doc);
    },sheet);
  }
  for(const view of [first,(await preview(await exportStandard(first),'drawio','export.drawio'))[0]]){
    assert.deepEqual(view.nodes.map(n=>n.kind),['UserTask','ServiceTask','TextAnnotation','Text']);
    assert.equal(view.nodes[2].name,'First\nSecond');
    assert.equal(view.nodes[2].details.text.background,null);
    assert.equal(view.nodes[3].details.text.background,'#ddeeff');
    const [link]=view.links;
    assert.deepEqual([link.source,link.target,link.kind],[view.nodes[0].id,view.nodes[2].id,'Association']);
    assert.equal(link.details.text.position,.75);
    assert.deepEqual(link.details.text.placement,{dx:32,dy:48,width:90,side:null});
  }
  if(process.env.DRAWIO_FIXTURE){
    const [source]=await preview(await readFile(process.env.DRAWIO_FIXTURE),'drawio','input.drawio');
    for(const sheet of [source,(await preview(await exportStandard(source),'drawio','result.drawio'))[0]]){
      for(const [type,count] of [['UserTask',6],['ServiceTask',2]])assert.equal(sheet.nodes.filter(n=>n.kind===type).length,count);
      assert(sheet.nodes.every(n=>n.details?.text?.background==null));
    }
  }
  const results=await page.evaluate(async sheet=>{
    const {publicationScene,canNest,png}=await import('/archistudio/diagram.js');
    const {projectLabel,midpoint}=await import('/archistudio/geometry.js');
    const {packModels,unpackModels}=await import('/archistudio/model-archive.js');
    const {projectDirectory,readDirectory}=await import('/archistudio/project-directory.js');
    const combinations=[['3.2','application','ApplicationComponent','Association'],['4','business','BusinessActor','Association'],
      ['4','activity','UserTask','SequenceFlow'],['4','sequence','Lifeline','SynchronousMessage'],['4','free','Rectangle','Association'],
      ['4','application','ApplicationComponent','CrossNotationLink']];
    const out=[];
    for(const [version,family,kind,relationship] of combinations){
      const view=structuredClone(sheet);view.archimateVersion=version;view.appearance.captions=true;
      view.nodes=view.nodes.slice(0,2);
      for(const node of view.nodes){node.kind=kind;node.family=family}
      if(relationship==='CrossNotationLink')Object.assign(view.nodes[1],{family:'activity',kind:'ServiceTask'});
      const [link]=view.links;link.target=view.nodes[1].id;link.kind=relationship;
      const original=JSON.stringify(link.route);link.details.text.placement={dx:400,dy:-260,width:48};
      const second=structuredClone(view);second.id=crypto.randomUUID();second.links[0].details.text.placement.dy=78;
      const models=packModels([view,second]);
      const {files,manifest}=projectDirectory({project:crypto.randomUUID(),name:'Views',models,documents:{revision:0,data:{}}});
      const restored=unpackModels((await readDirectory(manifest,path=>files.get(path))).models,{[version]:[]});
      const {frame,scene}=publicationScene(restored[0]);
      out.push([frame.y< -100,scene.querySelector('[data-label-link] tspan')!=null,original===JSON.stringify(restored[0].links[0].route),
        restored[1].links[0].details.text.placement.dy,restored[0].links[0].details.text.placement.dy]);
    }
    const anchor=[{x:0,y:0},{x:80,y:0},{x:80,y:80}],p={x:96,y:48},projected=projectLabel(anchor,p);
    const m=midpoint(anchor,projected.position);
    const noteNests=canNest({kind:'Note',family:'annotation'},{kind:'ApplicationComponent',family:'application'});
    return {out,noteNests,position:[m.x+projected.dx,m.y+projected.dy],png:(await png(sheet)).size};
  },first);
  for(const result of results.out)assert.deepEqual(result,[true,true,true,78,-260]);
  assert(results.noteNests && results.png>100);assert.deepEqual(results.position,[96,48]);
  console.log('Verified BPMN task and annotation exchange, movable labels in six notation profiles and mixed views, native file positions, PNG and direct routes.');
} finally {await browser.close()}
