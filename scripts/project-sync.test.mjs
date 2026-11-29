import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeProject,frame,sheetsOf} from '../resources/static/archistudio/project-sync.js';
import {packModels,unpackModels} from '../resources/static/archistudio/model-archive.js';

const view={id:'view',name:'Sales',modelId:'m',modelName:'Model',archimateVersion:'3.2',externalId:'',details:{},
  nodes:[{id:'a',concept:'actor',kind:'BusinessActor',name:'Owner',x:0,y:0,details:{}},{id:'b',kind:'Note',parent:'a',concept:'b',details:{}}],
  links:[{id:'l',kind:'Association',source:'a',target:'b'}]};
const f=()=>frame({name:'Project'},[view],{documents:[{id:'d',title:'Decision',body:'Base'}]});
test('independent project, diagram and document edits merge without a prompt',()=>{
  const b=f(),l=f(),r=f();l.properties.name='Local';r.documents.documents[0].body='Server';r.views.view.nodes[0].name='Team';
  const {result,conflicts}=mergeProject(b,l,r);
  assert.equal(conflicts.length,0);assert.equal(result.properties.name,'Local');
  assert.equal(result.documents.documents[0].body,'Server');assert.equal(result.views.view.nodes[0].name,'Team');
});
test('divergent captions and styles allow a field choice without duplicating the view',()=>{
  const b=f(),l=f(),r=f();l.views.view.nodes[0].name='Mine';r.views.view.nodes[0].name='Other';
  const {result,conflicts}=mergeProject(b,l,r,['remote']);
  assert.equal(conflicts.length,1);assert.equal(conflicts[0].kind,undefined);
  assert.equal(result.views.view.nodes[0].name,'Other');assert.equal(Object.keys(result.views).length,1);
});
test('structural and document conflicts can preserve both with valid local occurrence references',()=>{
  const b=f(),l=f(),r=f();l.views.view.nodes[0].x=12;r.views.view.nodes[0].x=80;
  l.documents.documents[0].body='Mine';r.documents.documents[0].body='Other';
  const {result,conflicts}=mergeProject(b,l,r,['both','both']);
  assert.deepEqual(conflicts.map(c=>c.kind),['view','document']);
  const [original,copy]=sheetsOf(result);assert.equal(original.nodes[0].x,80);assert.equal(copy.nodes[0].x,12);
  assert.equal(copy.nodes[0].concept,'actor');assert.notEqual(copy.nodes[0].id,'a');assert.equal(copy.nodes[1].parent,copy.nodes[0].id);
  assert.equal(copy.links[0].target,copy.nodes[1].id);assert.notEqual(copy.id,'view');
  assert.deepEqual(result.documents.documents.map(d=>d.body),['Other','Mine']);
});
test('portable archive keeps occurrences, note links and shared concepts intact',()=>{
  const [model]=packModels([view]);assert.deepEqual(Object.keys(model.objects),['element/actor']);
  assert.deepEqual(unpackModels([model],{'3.2':true}),[view]);
});
