import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

const url=new URL('/api/archistudio/vault',process.argv[2]);
async function api(path='',method='GET',data,expected=200){
  const res=await fetch(url.href+path,{method,headers:data?{'Content-Type':'application/json'}:{},body:JSON.stringify(data)});
  const body=await res.text();
  assert.equal(res.status,expected,body.slice(0,350));
  return JSON.parse(body);
}

const {id}=await api('','POST',{name:'Vault smoke '+randomUUID(),description:'Initial description'});
const path='/'+id;
try{
  const initial=await api(path);
  assert.equal(initial.project.models,1);
  await api('','POST',{name:'  '+initial.project.name.toUpperCase()+' ',description:''},409);
  assert.equal(initial.project.documents,0);
  const update={
    expected:initial.project.modified,properties:{name:'Renamed project',description:'Updated description'},
    updates:[{sheet:{...initial.sheets[0],name:'Changed view'},revision:initial.sheets[0].revision}],
    documents:{revision:0,data:{documents:[{id:randomUUID(),title:'Draft',body:'# Solution'}],attachments:[{id:randomUUID(),filename:'evidence.bin',content:'AP/H'}]}}
  };
  const saved=await api(path,'PUT',update);
  assert.deepEqual((await api()).find(p=>p.id===id),saved.project);
  assert.equal(saved.project.name,update.properties.name);
  assert.equal(saved.project.description,update.properties.description);
  assert.equal(saved.project.documents,1);
  assert.notEqual(saved.project.modified,initial.project.modified);
  assert.deepEqual((await api(path)).documents.data,update.documents.data);
  await api(path,'PUT',update,409);
  await api(path,'PUT',{...update,expected:saved.project.modified,
    updates:[{sheet:{...saved.sheets[0],name:'Must roll back'},revision:saved.sheets[0].revision}]},409);
  const afterConflict=await api(path);
  assert.equal(afterConflict.sheets[0].name,'Changed view');
  assert.deepEqual(afterConflict.project,saved.project);
  await api(path+'?expected='+encodeURIComponent(initial.project.modified),'DELETE',undefined,409);
  const properties={name:saved.project.name,description:saved.project.description};
  const documentsOnly=await api(path,'PUT',{expected:saved.project.modified,properties,
    documents:{revision:saved.documents.revision,data:{documents:[]}}});
  assert.equal(documentsOnly.project.documents,0);
  assert.notEqual(documentsOnly.project.modified,saved.project.modified);
  const metadataOnly=await api(path,'PUT',{expected:documentsOnly.project.modified,
    properties:{...properties,description:'New scope'}});
  assert.notEqual(metadataOnly.project.modified,documentsOnly.project.modified);
  const noChanges=await api(path,'PUT',{expected:metadataOnly.project.modified,
    properties:{...properties,description:'New scope'}});
  assert.equal(noChanges.project.modified,metadataOnly.project.modified);
}finally{
  const latest=await api(path);
  await api(path+'?expected='+encodeURIComponent(latest.project.modified),'DELETE');
}
await api(path,'GET',undefined,404);
assert(!(await api()).some(p=>p.id===id));
console.log('Verified Vault counts, explicit atomic saves, conflict rollback and permanent deletion.');
