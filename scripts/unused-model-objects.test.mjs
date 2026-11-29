import assert from 'node:assert/strict';
import test from 'node:test';
import {unusedModelObjects} from '../resources/static/archistudio/model-operations.js';

const node = (id, concept = id, parent = null) => ({id, concept, parent, family:'business'});
const link = (id, source, target, externalId = id) => ({id, source, target, externalId});
const inventory = {
  externalId:'archi-sirius:inventory',
  nodes:[node('unused'),node('placed'),node('parent'),node('child','child','parent'),node('a'),node('b'),node('cited')],
  links:[link('shown','a','b'),link('base','a','b'),link('annotation','base','a'),link('documented','a','b')]
};
const closed = {nodes:[node('v1','placed'),node('v2','a'),node('v3','b')], links:[link('v4','v2','v3','shown')]};
test('checks every view and protects endpoints, nesting and explicit document references', () => {
  const result=unusedModelObjects([inventory,closed],()=>true,new Set(['cited']),new Set(['documented']));
  assert.deepEqual([...result.elements.keys()],['unused']);
  assert.deepEqual([...result.relationships.keys()],['annotation']);
});
test('checks references outside the selected branch and distinguishes occurrence and model IDs', () => {
  const selected = new Set(['placed','unused','base','shown']);
  const result=unusedModelObjects([closed,inventory],item=>selected.has(item.id));
  assert.deepEqual([...result.elements.keys()],['unused']);
  assert.equal(result.relationships.size,0);
});
