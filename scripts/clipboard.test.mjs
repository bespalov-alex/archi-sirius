import assert from 'node:assert/strict';
import test from 'node:test';
import {copyGraph,treeClipboard,preparePaste} from '../resources/static/archistudio/clipboard.js';

import {packModels,unpackModels} from '../resources/static/archistudio/model-archive.js';

const node=(id,concept)=>({id,concept,name:'Name',kind:'ApplicationComponent',family:'application',x:0,y:0,width:80,height:40});
const a=node('a','sender'), b=node('b','receiver');
const link={id:'edge',source:'a',target:'b',kind:'Association',name:'Traffic'};
const view={id:'source-view',modelId:'first',nodes:[a,b],links:[link]};
const target={id:'destination-view',modelId:'second',nodes:[],links:[]};
const options={reference:true,shift:{x:8,y:8},position:x=>x,allowed:()=>true};
test('copy a relationship alone, reusing a matching target concept regardless of name',()=>{
  const data=copyGraph(view,new Set(['edge']));
  const existing={...a,id:'target-a',name:'Locally renamed'};
  const dest={...target,nodes:[existing]};
  const result=preparePaste(data,dest,[dest],options);
  assert.deepEqual(result.nodes.map(n=>n.concept),['receiver']);
  assert.equal(result.links[0].externalId,'edge');
  assert.equal(result.links[0].source,'target-a');
  assert.equal(result.links[0].target,result.nodes[0].id);
  assert.notEqual(result.nodes[0].id,b.id);
  assert.deepEqual(result.added,new Set([result.nodes[0].id,result.links[0].id]));
});
test('tree copy across views includes internal relationships and clones identities independently',()=>{
  const other={...view,nodes:[{...b,id:'other-b'}],links:[]};
  const data=treeClipboard([other,view],{model:'first',links:false,ids:['sender','receiver']});
  assert.equal(data.nodes.length,2);assert.equal(data.links.length,1);
  const result=preparePaste(data,target,[],{...options,reference:false});
  assert.equal(new Set(result.nodes.map(n=>n.concept)).size,2);
  assert(result.nodes.every(n=>!['sender','receiver'].includes(n.concept)));
  assert.notEqual(result.links[0].externalId,link.id);
  assert(result.nodes.some(n=>n.id===result.links[0].source));
  assert(result.nodes.some(n=>n.id===result.links[0].target));
  const selected=treeClipboard([view],{model:'first',links:true,ids:['edge']});
  assert.deepEqual(selected.links.map(l=>l.externalId),['edge']);
  const isolated=node('c','unconnected');
  const mixed=treeClipboard([{...view,nodes:[a,b,isolated]}],{model:'first',links:false,ids:['unconnected'],otherIds:['edge']});
  assert.deepEqual(mixed.nodes.map(n=>n.concept),['sender','receiver','unconnected']);
  assert.equal(mixed.links.length,1);
});
test('relationships to relationships survive unsorted input and incompatible transfers are atomic',()=>{
  const second={...link,id:'to-edge',source:'edge',target:'a'};
  const data=copyGraph({...view,links:[second,link]},new Set(['to-edge']));
  const result=preparePaste(data,target,[],options);
  assert.equal(result.links[1].source,result.links[0].id);
  assert.throws(()=>preparePaste(data,target,[],{...options,allowed:()=>false}));
  assert.deepEqual(target.links,[]);assert.deepEqual(target.nodes,[]);
  assert.throws(()=>preparePaste(data,target,[{...target,nodes:[{...a,kind:'DataObject'}]}],options));
});

test('saved project keeps shared semantic IDs per model and separate view occurrence IDs',()=>{
  const data=copyGraph(view,new Set(['a','b']));
  const pasted=preparePaste(data,target,[target],options);
  const cloned=preparePaste(data,target,[target],{...options,reference:false});
  const sheets=[view,{...target,nodes:[...pasted.nodes,...cloned.nodes],links:[...pasted.links,...cloned.links]}]
    .map(sheet=>({...sheet,archimateVersion:'4'}));
  const archive=packModels(sheets);
  for(const model of archive)for(const key of ['element/sender','element/receiver','relationship/edge'])
    assert(Object.hasOwn(model.objects,key));
  assert.equal(Object.keys(archive[1].objects).length,6);
  const [source,dest]=unpackModels(archive,{'4':{}});
  assert.notEqual(source.nodes[0].id,dest.nodes[0].id);
  assert.equal(dest.links[0].source,dest.nodes[0].id);
  assert.equal(dest.links[1].source,dest.nodes[2].id);
});
