// Relationships use their exchange identity across views and an occurrence ID within a view.
const identity=l=>l.externalId||l.id;
export const isInventory = sheet => sheet?.externalId === 'archi-sirius:inventory';

export const isAnnotation = item => item?.family === 'annotation' || (item?.family === 'free' && item.kind === 'Note');

export function diagramOnlyIds(sheet) {
  return removalSet(sheet, [...sheet.nodes.filter(isAnnotation),...sheet.links.filter(l=>l.details?.exchange?.graphicalLine)].map(n=>n.id), false);
}

export function semanticItems(sheet) {
  const local = diagramOnlyIds(sheet);
  return {nodes:sheet.nodes.filter(n=>!local.has(n.id)), links:sheet.links.filter(l=>!local.has(l.id))};
}

// Usage is model-wide, even when the cleanup command targets a single folder or row.
export function unusedModelObjects(sheets, includes, referencedNodes = new Set(), referencedLinks = new Set()) {
  const elements = new Map(), relationships = new Map();
  const usedNodes = new Set(referencedNodes), usedLinks = new Set(referencedLinks);
  for (const raw of sheets) {
    const sheet = {...raw, ...semanticItems(raw)};
    const index = new Map([...sheet.nodes, ...sheet.links].map(item => [item.id, item]));
    const inventory = isInventory(sheet);
    function mark(item) {
      if (!item) return;
      if (item.family) usedNodes.add(item.concept || item.id);
      else usedLinks.add(identity(item));
    }
    for (const node of sheet.nodes) {
      if (!inventory) mark(node);
      if (index.has(node.parent)) { mark(node); mark(index.get(node.parent)); }
      if (inventory && includes(node, index)) elements.set(node.concept || node.id, node);
    }
    for (const link of sheet.links) {
      if (!inventory) mark(link);
      mark(index.get(link.source));
      mark(index.get(link.target));
      if (inventory && includes(link, index)) relationships.set(identity(link), link);
    }
  }
  for (const id of usedNodes) elements.delete(id);
  for (const id of usedLinks) relationships.delete(id);
  return { elements, relationships };
}
export function addModelRelationships(view,views,selection) {
  const placed=new Map();
  for(const n of view.nodes.filter(n=>selection.has(n.id))){
    if(!placed.has(n.concept))placed.set(n.concept,[]);
    placed.get(n.concept).push(n);
  }
  const key=(id,a,b)=>JSON.stringify([id,a,b]);
  const existing=new Set(view.links.map(l=>key(identity(l),l.source,l.target)));
  let added=0;
  for(const raw of views){
    const source=semanticItems(raw);
    const nodes=new Map(source.nodes.map(n=>[n.id,n.concept]));
    for(const l of [...source.links]){
      const a=placed.get(nodes.get(l.source)),b=placed.get(nodes.get(l.target));
      if(!a||!b)continue;
      for(const start of a)for(const end of b){
        if(start===end && l.source!==l.target)continue;
        const token=key(identity(l),start.id,end.id);
        if(existing.has(token))continue;
        existing.add(token);
        view.links.push({...structuredClone(l),id:crypto.randomUUID(),externalId:identity(l),source:start.id,target:end.id,route:null});
        added++;
      }
    }
  }
  return added;
}

export function removalSet(view,selected,children) {
  const ids=new Set(selected);
  let previous;
  do {
    previous=ids.size;
    if(children)for(const n of view.nodes)if(ids.has(n.parent))ids.add(n.id);
    for(const l of view.links)if(ids.has(l.source)||ids.has(l.target))ids.add(l.id);
  }while(ids.size!==previous);
  return ids;
}

export function preserveInInventory(source,inventory,removed) {
  const local=diagramOnlyIds(source);
  const all=new Map([...source.nodes,...source.links].map(item=>[item.id,item]));
  const mapped=new Map(),nodes=new Map(inventory.nodes.map(n=>[n.concept,n])),links=new Map(inventory.links.map(l=>[identity(l),l]));
  function preserve(id){
    if(local.has(id))return null;
    if(mapped.has(id))return mapped.get(id);
    const item=all.get(id);
    const index=item.family?nodes:links,key=item.family?item.concept:identity(item);
    const copy=index.get(key)??{...structuredClone(item),id:crypto.randomUUID()};
    mapped.set(id,copy.id);
    if(!index.has(key)){
      index.set(key,copy);
      if(item.family){copy.parent=item.parent?preserve(item.parent):null;inventory.nodes.push(copy)}
      else {copy.source=preserve(item.source);copy.target=preserve(item.target);copy.externalId=key;inventory.links.push(copy)}
    }
    return copy.id;
  }
  for(const id of removed)preserve(id);
}
