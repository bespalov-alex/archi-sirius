import {t} from './i18n.js';
// Revision numbers belong to the database. Compare editable values independently of JSON key order.
function sorted(value){
  if(Array.isArray(value))return value.map(sorted);
  if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,sorted(value[k])]));
  return value;
}
export const equal=(a,b)=>JSON.stringify(sorted(a))===JSON.stringify(sorted(b));
const index=items=>Object.fromEntries(items.map(item=>[item.id,item]));
const object=v=>v!=null&&typeof v==='object'&&!Array.isArray(v);
const keys=(...objects)=>[...new Set(objects.flatMap(o=>Object.keys(o??{})))];
export function frame(project,sheets,documents){
  const models={},views={};
  for(const {revision,readOnly,modelName,archimateVersion,...sheet} of sheets){
    models[sheet.modelId]={name:modelName,version:archimateVersion};
    views[sheet.id]=sheet;
  }
  return structuredClone({properties:{name:project.name,description:project.description??''},models,views,documents});
}
export function sheetsOf(frame){
  return Object.values(frame.views).map(sheet=>{
    const model=frame.models[sheet.modelId];
    if(!model)throw new Error(t('the.selected.view.needs.its.model.keep.the.model.or'));
    return {...sheet,modelName:model.name,archimateVersion:model.version,revision:'',readOnly:false};
  });
}
function geometry(sheet){
  return [sheet.nodes.map(n=>[n.id,n.parent,n.x,n.y,n.width,n.height,n.kind]),sheet.links.map(l=>[l.id,l.source,l.target,l.kind,l.route])];
}
function copyView(view){
  const copy=structuredClone(view),ids=new Map([...copy.nodes,...copy.links].map(e=>[e.id,crypto.randomUUID()]));
  copy.id=crypto.randomUUID();copy.externalId='';copy.name=(copy.name.slice(0,230)+' (local copy)');
  for(const node of copy.nodes){
    if(node.family==='annotation'||node.kind==='Note')node.concept=ids.get(node.id);
    else node.concept||=node.externalId||node.id;
    node.id=ids.get(node.id);
    if(node.parent)node.parent=ids.get(node.parent);
  }
  for(const link of copy.links){
    link.externalId||=link.id;link.id=ids.get(link.id);link.source=ids.get(link.source);link.target=ids.get(link.target);
  }
  return copy;
}
// First collect the choices, then replay exactly the same merge with the user's answers.
export function mergeProject(base,local,remote,answers=[]){
  const conflicts=[],copies={views:[],documents:[]};
  function choice(path,l,r,kind){
    const decision=answers[conflicts.length]??(kind?'both':'local');
    conflicts.push({path,local:l,remote:r,kind});
    if(decision==='both'&&kind){
      if(kind==='view')copies.views.push(copyView(l));
      else copies.documents.push({...structuredClone(l),id:crypto.randomUUID(),title:t('arg0.local.copy', l.title)});
    }
    return decision==='local'?l:r;
  }
  function merge(b,l,r,path,kind){
    if(equal(l,r)||equal(r,b))return l;
    if(equal(l,b))return r;
    if(kind==='view'&&b&&l&&r&&l.externalId!=='archi-sirius:inventory'&&!equal(geometry(l),geometry(b))&&!equal(geometry(r),geometry(b))&&!equal(geometry(l),geometry(r)))
      return choice(path,l,r,'view');
    if(kind==='document'&&b&&l&&r&&l.body!==r.body&&l.body!==b.body&&r.body!==b.body)return choice(path,l,r,'document');
    if(object(b)&&object(l)&&object(r)){
      const merged=Object.create(null);
      for(const k of keys(l,r,b)){
        const field=merge(b[k],l[k],r[k],path+' / '+k);
        if(field!==undefined)merged[k]=field;
      }
      return merged;
    }
    if([b,l,r].every(Array.isArray)&&[...b,...l,...r].every(v=>v?.id)){
      const items=records(index(b),index(l),index(r),path);
      return Object.values(items);
    }
    return choice(path,l,r);
  }
  function records(b,l,r,path,kind){
    const out=Object.create(null);
    for(const k of keys(l,r,b)){
      const item=l[k]??r[k]??b[k];
      const merged=merge(b[k],l[k],r[k],path+' / '+(item?.name||item?.title||k),kind);
      if(merged!==undefined)out[k]=merged;
    }
    return out;
  }
  const properties=merge(base.properties,local.properties,remote.properties,'Project');
  const models=records(base.models,local.models,remote.models,'Models');
  const views=records(base.views,local.views,remote.views,'Views','view');
  for(const copy of copies.views)views[copy.id]=copy;
  // A surviving view owns a model even if the other editor removed its last view.
  for(const {modelId} of Object.values(views))models[modelId]??=local.models[modelId]??remote.models[modelId];
  const {documents:bd=[],...bm}=base.documents,{documents:ld=[],...lm}=local.documents,{documents:rd=[],...rm}=remote.documents;
  const documents=merge(bm,lm,rm,'Document library');
  const docs=records(index(bd),index(ld),index(rd),'Documents','document');
  if(bd.length||'documents' in local.documents||'documents' in remote.documents)documents.documents=[...Object.values(docs),...copies.documents];
  return {result:{properties,models,views,documents},conflicts};
}
