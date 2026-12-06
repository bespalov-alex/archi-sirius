import test from 'node:test';
import assert from 'node:assert/strict';
import {projectDirectory,readDirectory,validateManifest} from '../resources/static/archistudio/project-directory.js';
import {references,analysisScene} from '../resources/static/archistudio/space-features.js';
import {markdownBlocks} from '../resources/static/archistudio/document-card.js';
import {cloneCanvas,descendants,affectedGraph} from '../resources/static/archistudio/space-tree.js';
import {packModels,unpackModels} from '../resources/static/archistudio/model-archive.js';

const id=()=>crypto.randomUUID();
const a={id:id(),concept:id(),family:'erd',kind:'Entity',name:'Order',details:{attributes:{columns:[{id:id(),name:'id',key:'PK'}]}}};
const b={...a,id:id(),concept:id(),name:'Item'};
const edge={id:id(),kind:'EntityRelationship',source:a.id,target:b.id,details:{attributes:{source:'1',target:'0..*'}}};
const view={id:id(),modelId:id(),modelName:'Orders',name:'ER',archimateVersion:'4',nodes:[a,b],links:[edge],appearance:{}};
test('a nested space reuses definitions, and two canvas editions survive a native round trip',async()=>{
  const child=id(),copy=cloneCanvas(view,child,'Child');copy.archimateVersion='3.2';
  const md={id:id(),spaceId:child,title:'Decision',body:'# Order'};
  const attachment={id:id(),spaceId:child,filename:'contract.pdf',title:'Terms',mime:'application/pdf',content:'AP/H'};
  const {manifest,files}=projectDirectory({project:id(),name:'Root',models:packModels([view,copy]),documents:{revision:1,data:{documents:[md],attachments:[attachment],parents:{[child]:view.modelId}}}});
  assert.equal(manifest.files.filter(f=>f.role==='element').length,2);
  assert.equal(manifest.files.filter(f=>f.role==='relationship').length,1);
  assert.equal(files.get('Orders/Child/Decision.md'),md.body);
  const restored=await readDirectory(manifest,p=>files.get(p));
  assert.deepEqual(restored.documents.data.attachments,[attachment]);
  const sheets=unpackModels(restored.models,{'4':[],'3.2':[]});
  assert.deepEqual(sheets.map(s=>s.archimateVersion),['4','3.2']);
  assert.deepEqual(sheets[1].nodes[0].details.attributes,a.details.attributes);
  assert.equal(sheets[1].nodes[0].concept,a.concept);
  assert.throws(()=>validateManifest({...manifest,format:'archi-sirius-project',version:3}));
});
test('semantic graph includes relation uses and document mentions and bounds cyclic traversal',()=>{
  const doc={id:id(),body:'[Order](archisirius://node/'+a.concept+')'};
  const result=references([view],[doc],[a.concept],10);
  assert.equal(result.edges.length,1);assert.equal(result.mentions.get(a.concept)[0].id,doc.id);
  assert.equal(result.uses.get(edge.id)[0].sheet.id,view.id);
  assert.deepEqual(affectedGraph([view],new Set(),[a.concept]).views[0].nodes,[b]);
  assert.deepEqual([...descendants('root',{a:'root',b:'a'})],['root','a','b']);
});
test('a Markdown block survives a title change',()=>{
  assert.deepEqual(markdownBlocks('Intro\n<!-- block:scope -->\nScope\n<!-- block:next -->\nReferences').map(b=>b.id),['scope','next']);
});
test('root canvases and transferred definitions retain their IDs, ownership and assessments',async()=>{
  const child=id(),copy=cloneCanvas(view,child,'Fulfilment'),assessment={visibility:'Visible',history:[{axis:'policy',value:'Allowed'}]};
  const {manifest,files}=projectDirectory({project:id(),name:'Orders',models:packModels([view,copy]),documents:{revision:1,data:{
    rootModel:view.modelId,owners:{[a.concept]:child},assessments:{[a.concept]:assessment}
  }}});
  assert(files.has('ER.canvas.json'));
  const definition=manifest.files.find(f=>f.id==='element/'+a.concept);
  assert.equal(definition.space,child);
  assert.deepEqual(JSON.parse(files.get(definition.path)).assessment,assessment);
  const restored=await readDirectory(manifest,p=>files.get(p));
  assert.equal(unpackModels(restored.models,{'4':[]}).length,2);
  const removed=affectedGraph([view,copy],new Set([view.modelId]),[],{[a.concept]:child});
  assert(!removed.ids.has(a.concept));
});

test('a temporary analysis canvas keeps a relationship that targets another relationship',()=>{
  const trace={id:id(),kind:'Trace',source:b.id,target:edge.id};
  const sheet={...view,links:[edge,trace]};
  const scene=analysisScene(references([sheet],[],[trace.id],1),[trace.id]);
  assert.deepEqual(new Set(scene.links.map(l=>l.id)),new Set([edge.id,trace.id]));
  assert.equal(scene.links.find(l=>l.id===trace.id).target,edge.id);
  assert.deepEqual(new Set(scene.nodes.map(n=>n.id)),new Set([a.concept,b.concept]));
});
