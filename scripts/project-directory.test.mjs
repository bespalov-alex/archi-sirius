import test from 'node:test';
import assert from 'node:assert/strict';
import {projectDirectory,readDirectory,validateManifest} from '../resources/static/archistudio/project-directory.js';
import {archimateXML,drawioXML} from '../resources/static/archistudio/interchange.js';

const project={project:'example',name:'Architecture',description:'Scope',modified:'2026-05-30T12:00:00.000Z',base:{},models:[{id:'one',name:'Orders',objects:{},views:[],inventories:[]},{id:'two',name:'ORDERS',objects:{},views:[],inventories:[]}],
  documents:{revision:3,data:{assets:{fig:{data:'data:image/png;base64,AAAA'}},documents:[{id:'adr',title:'An ADR',section:'adr',body:'# Context'}]}}};

test('project files follow model and document hierarchy and restore solely from the manifest',async()=>{
  const {manifest,files}=projectDirectory(project);
  assert.deepEqual([...files.keys()],['Orders/space.json','ORDERS (2)/space.json','An ADR.md','assets/fig.json']);
  files.set('models/Stray/Model.archisirius','broken JSON');
  const loaded=await readDirectory(manifest,path=>files.get(path));
  assert.deepEqual(JSON.parse(JSON.stringify(loaded.models)),project.models);
  assert.equal(loaded.description,project.description);
  assert.equal(loaded.modified,project.modified);
  assert.deepEqual(JSON.parse(JSON.stringify(loaded.documents)),project.documents);
  const absent=manifest.files[0];
  files.delete(absent.path);
  const partial=await readDirectory(manifest,path=>files.get(path));
  assert.deepEqual(partial.missing,[absent]);
  assert.deepEqual(JSON.parse(JSON.stringify(partial.models)),[project.models[1]]);
  const next=projectDirectory(partial,partial.missing);
  assert(next.manifest.files.some(f=>f.path===absent.path));
  assert(!next.files.has(absent.path));
});
test('reject escaping, duplicate paths and swapped model identifiers',async()=>{
  const {manifest,files}=projectDirectory(project);
  const bad=structuredClone(manifest);
  bad.files[0].path='models/../outside.archisirius';
  assert.throws(()=>validateManifest(bad));
  bad.files[0].path=bad.files[1].path.toLowerCase();
  assert.throws(()=>validateManifest(bad));
  await assert.rejects(readDirectory(manifest,()=>files.get(manifest.files[1].path)),/identity mismatch/i);
});
test('local annotation connectors and paint use standard fields in exchange formats',()=>{
  const node={id:'a',family:'business',kind:'BusinessActor',name:'Buyer',x:12,y:10,width:96,height:48,details:{line:{opacity:.4,width:2.5,color:'#abcdef'}}};
  const note={...node,id:'b',family:'annotation',kind:'Note',name:'Requirements',x:140};
  const link={id:'c',kind:'Association',source:'a',target:'b',name:'Context',details:{line:{opacity:0,width:4,color:'#335588'}}};
  const view={name:'Scope',modelName:'Orders',nodes:[node,note],links:[link]};
  const exchange=archimateXML(view);
  assert.match(exchange,/xsi:type="Label"/);
  assert.match(exchange,/xsi:type="Line"/);
  assert.doesNotMatch(exchange,/<relationships>/);
  assert.match(exchange,/<style lineWidth="3"><lineColor r="171" g="205" b="239" a="40"/);
  assert.match(exchange,/<style lineWidth="4"><lineColor r="51" g="85" b="136" a="0"/);
  const drawio=drawioXML(view);
  assert.match(drawio,/strokeColor=#abcdef;strokeWidth=2.5;opacity=40/);
  assert.match(drawio,/strokeColor=#335588;strokeWidth=4;opacity=0/);
});
