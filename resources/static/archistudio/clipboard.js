import {isAnnotation,diagramOnlyIds} from './model-operations.js';
import {t} from './i18n.js';

const concept = n => n.concept || n.externalId || n.id;
const relation = l => l.externalId || l.id;
const identity = item => item.family ? 'element/'+concept(item) : 'relationship/'+relation(item);

// Tree selections can span views. Canonicalize their occurrence IDs before
// collecting internal links so both ends can be found even on different sheets.
export function treeClipboard(sheets, picks) {
  const nodes = new Map(), links = new Map();
  for (const sheet of sheets) {
    const local = diagramOnlyIds(sheet);
    const items = new Map([...sheet.nodes,...sheet.links].map(item=>[item.id,item]));
    for (const item of items.values()) {
      if (local.has(item.id)) continue;
      const id = identity(item);
      if (item.family) {
        if (!nodes.has(id)) nodes.set(id,{...item,id,concept:concept(item),parent:items.has(item.parent)?identity(items.get(item.parent)):null});
      } else if (!links.has(id) && items.has(item.source) && items.has(item.target)) {
        links.set(id,{...item,id,externalId:relation(item),source:identity(items.get(item.source)),target:identity(items.get(item.target))});
      }
    }
  }
  const sheet={modelId:picks.model,nodes:[...nodes.values()],links:[...links.values()]};
  const ids=new Set();
  for(const id of picks.ids)ids.add((picks.links?'relationship/':'element/')+id);
  for(const id of picks.otherIds??[])ids.add((picks.links?'element/':'relationship/')+id);
  return copyGraph(sheet,ids,false);
}

export function copyGraph(sheet, selected, descendants=true) {
  const all=new Map([...sheet.nodes,...sheet.links].map(item=>[item.id,item]));
  const chosen=new Set();
  function include(id) {
    const item=all.get(id);
    if(!item || chosen.has(id))return;
    chosen.add(id);
    if(!item.family){include(item.source);include(item.target)}
  }
  const explicit=new Set([...selected].filter(id=>all.get(id)?.family));
  let previous;
  do {
    previous=explicit.size;
    if(descendants)for(const n of sheet.nodes)if(explicit.has(n.parent))explicit.add(n.id);
  } while(previous!==explicit.size);
  for(const id of [...explicit,...selected])include(id);
  const internal=new Set(explicit);
  do {
    previous=internal.size;
    for(const link of sheet.links)if(internal.has(link.source)&&internal.has(link.target)){
      internal.add(link.id);include(link.id);
    }
  } while(previous!==internal.size);
  if(!chosen.size)return null;
  return structuredClone({format:'archi-sirius-clipboard',model:sheet.modelId,sheet:sheet.id,
    nodes:sheet.nodes.filter(n=>chosen.has(n.id)).map(n=>({...n,concept:concept(n)})),
    links:sheet.links.filter(l=>chosen.has(l.id)),endpointNodes:sheet.nodes.filter(n=>chosen.has(n.id)&&!explicit.has(n.id)).map(n=>n.id)});
}

// Build the complete insertion before editing a sheet. Every occurrence has a
// fresh ID; semantic identity is independently preserved or cloned.
export function preparePaste(data, target, sheets, {reference,inventory,shift,position,allowed}) {
  const local=diagramOnlyIds(data),existingNodes=new Map(),existingLinks=new Map();
  for(const sheet of sheets){
    const index=new Map([...sheet.nodes,...sheet.links].map(item=>[item.id,item]));
    for(const n of sheet.nodes)existingNodes.set(concept(n),n);
    for(const l of sheet.links)if(index.has(l.source)&&index.has(l.target))
      existingLinks.set(relation(l),{item:l,source:identity(index.get(l.source)),target:identity(index.get(l.target))});
  }
  const ids=new Map(),newConcepts=new Map(),newRelations=new Map(),nodes=[],links=[],added=new Set();
  const byId=new Map([...target.nodes,...target.links].map(item=>[item.id,item]));
  const placedNodes=new Map(target.nodes.map(n=>[concept(n),n]));
  const source=new Map([...data.nodes,...data.links].map(item=>[item.id,item]));
  const endpoints=new Set(data.endpointNodes);
  function fresh(map,key){if(!map.has(key))map.set(key,crypto.randomUUID());return map.get(key)}
  for(const n of data.nodes){
    if(inventory && local.has(n.id))continue;
    const key=concept(n), prior=reference && !isAnnotation(n) && existingNodes.get(key);
    if(prior && prior.kind!==n.kind)throw new Error(t('the.destination.contains.an.incompatible.object.with.this.identifier'));
    if(reference && !isAnnotation(n) && !prior && data.model===target.modelId)throw new Error(t('a.copied.element.no.longer.exists.in.this.model'));
    const targetKey=reference?key:fresh(newConcepts,key);
    const placed=(inventory || reference&&endpoints.has(n.id)) && !isAnnotation(n) && placedNodes.get(targetKey);
    if(placed){ids.set(n.id,placed.id);continue}
    const copy=structuredClone(n);copy.id=crypto.randomUUID();
    copy.concept=isAnnotation(n)?copy.id:targetKey;
    if(!reference||isAnnotation(n))copy.externalId='';
    if(isAnnotation(n))copy.family='annotation';
    if(inventory)placedNodes.set(targetKey,copy);
    if(prior)Object.assign(copy,{name:prior.name,documentation:prior.documentation,externalId:prior.externalId,
      details:{...copy.details,properties:prior.details?.properties,folder:prior.details?.folder}});
    copy.x=position(n.x+shift.x);copy.y=position(n.y+shift.y);
    ids.set(n.id,copy.id);byId.set(copy.id,copy);nodes.push(copy);added.add(copy.id);
  }
  for(const n of nodes)n.parent=ids.get(n.parent)??null;
  const pending=data.links.filter(l=>!inventory || !local.has(l.id));
  while(pending.length){
    const at=pending.findIndex(l=>ids.has(l.source)&&ids.has(l.target));
    if(at<0)throw new Error(t('invalid.connector.endpoint'));
    const [l]=pending.splice(at,1),from=ids.get(l.source),to=ids.get(l.target);
    const key=relation(l),prior=reference && !local.has(l.id) && existingLinks.get(key);
    if(prior && (prior.item.kind!==l.kind || prior.source!==identity(source.get(l.source)) || prior.target!==identity(source.get(l.target))))
      throw new Error(t('the.destination.contains.an.incompatible.object.with.this.identifier'));
    const targetKey=reference?key:fresh(newRelations,key);
    const placed=(reference||inventory)&&[...target.links,...links].find(item=>relation(item)===targetKey&&item.source===from&&item.target===to);
    if(placed){ids.set(l.id,placed.id);added.add(placed.id);continue}
    if(!allowed(l.kind,byId.get(from),byId.get(to),[...target.nodes,...nodes]))
      throw new Error(t('a.selected.relationship.is.unavailable.between.these.endpoints.in.the'));
    const copy=structuredClone(l);copy.id=crypto.randomUUID();
    Object.assign(copy,{source:from,target:to,externalId:local.has(l.id)?'':targetKey});
    if(prior)Object.assign(copy,{name:prior.item.name,documentation:prior.item.documentation,
      details:{...copy.details,properties:prior.item.details?.properties}});
    for(const pt of copy.route?.points??[]){pt.x+=shift.x;pt.y+=shift.y}
    ids.set(l.id,copy.id);byId.set(copy.id,copy);links.push(copy);
    if(!nodes.length||data.links.length===1&&endpoints.size)added.add(copy.id);
  }
  return {nodes,links,added};
}
