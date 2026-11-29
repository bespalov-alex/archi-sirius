import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {readSequence,sequenceText,applySequence} from '../resources/static/archistudio/sequence.js';
import {drawioXML} from '../resources/static/archistudio/interchange.js';

const script=['// comment','title Оплата','autonumber 4','actor "Покупатель" as U','database "Заказы" as DB','alt Подтверждена','U->+DB:Записать заказ','else Повтор','note over U,DB:Подождать','DB-->>U:Уведомить','deactivate DB','end',''].join('\r\n');
test('sequence source retains operands, participants, spelling and source lines after an edit',()=>{
  const sheet=readSequence(script).sheets[0];
  assert.equal(sequenceText(sheet),script);
  assert.equal(sheet.nodes.filter(n=>n.kind==='SequenceDatabase').length,1);
  assert.equal(sheet.nodes.filter(n=>n.kind==='SequenceBranch').length,1);
  assert.equal(sheet.nodes.find(n=>n.kind==='SequenceNote').details.sequence.targets,'U,DB');
  assert.equal(sheet.links[0].details.sequence.number,'4');
  const changed=applySequence(sheet,script.replace('Записать заказ','Создать заказ'));
  assert.deepEqual(changed.links.map(l=>l.id),sheet.links.map(l=>l.id));
  changed.links[1].name='Готово';
  assert.equal(sequenceText(changed),script.replace('Записать заказ','Создать заказ').replace('Уведомить','Готово'));
  const xml=drawioXML(changed);
  for(const value of ['shape=umlLifeline','studioSequence=','edgeStyle=sequenceEdgeStyle','entryY=','endArrow=open'])assert(xml.includes(value),value);
});
test('source editor preserves native identities with cross-notation endpoints',()=>{
  const sheet=readSequence('participant Alice\nparticipant Bob\nAlice->Bob:Hello').sheets[0];
  const external={id:crypto.randomUUID(),kind:'ApplicationComponent',family:'application',name:'Service'};
  sheet.nodes.push(external);
  sheet.links.push({id:crypto.randomUUID(),source:sheet.nodes[0].id,target:external.id,kind:'Association'});
  for(const o of [sheet,...sheet.links,...sheet.nodes])delete o.details?.sequence;
  const edited=applySequence(sheet,sequenceText(sheet));
  assert.deepEqual(new Set(edited.nodes.map(n=>n.id)),new Set(sheet.nodes.map(n=>n.id)));
  assert.deepEqual(new Set(edited.links.map(l=>l.id)),new Set(sheet.links.map(l=>l.id)));
});
test('library scenarios vary in structure and fit the requested size',async()=>{
  const base=new URL('../resources/static/archistudio/examples/',import.meta.url);
  for(const id of ['cups','weather','mining']){
    const project=JSON.parse(await readFile(new URL(id+'/Project.archiproject.json',base)));
    assert.match(project.name,/\(.+\)$/);
    const file=project.files.find(f=>f.role==='model');
    const {views}=JSON.parse(await readFile(new URL(id+'/'+file.path+'.json',base))).models[0];
    const sizes=views.map(v=>v.nodes.length+v.links.length);
    assert(sizes.every(size=>size>=3&&size<=15),sizes.join(','));
    assert(new Set(sizes).size>=2);
  }
});
test('renaming a participant with an implicit alias keeps the message attached',()=>{
  const sheet=readSequence('participant Client\nClient->Backend:Request').sheets[0];
  sheet.nodes[0].name='Customer';
  const edited=readSequence(sequenceText(sheet)).sheets[0];
  assert.equal(edited.nodes.length,2);
  assert.equal(edited.nodes.find(p=>p.id===edited.links[0].source).name,'Customer');
});
