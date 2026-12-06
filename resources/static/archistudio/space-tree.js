// Tree projection uses the ownership graph. Notation rules live in the catalog.
export const treeSections={views:'Canvases',archimate:'Architecture',bpmn:'Processes',sequence:'Interactions',free:'Primitives',erd:'Entities',markdown:'Markdown'};
export const archimateDomains={
  common:'Common',strategy:'Strategy',business:'Business',application:'Application',technology:'Technology',
  motivation:'Motivation',migration:'Implementation & Migration',other:'Other'
};
export function descendants(id,parents){
  const result=new Set([id]),children=new Map();
  for(const [child,parent] of Object.entries(parents??{})){
    if(!children.has(parent))children.set(parent,[]);
    children.get(parent).push(child);
  }
  const stack=[id];
  while(stack.length)for(const child of children.get(stack.pop())??[])if(!result.has(child)){result.add(child);stack.push(child)}
  return result;
}
export function affectedGraph(sheets,ownedSpaces,objectIds,explicitOwners={}){
  const ids=new Set(objectIds),owners=new Map(),views=[];
  for(const s of sheets)for(const n of [...s.nodes,...s.links]){
    const key=n.family?n.concept||n.id:n.externalId||n.id;
    if(!owners.has(key))owners.set(key,s.modelId);
  }
  for(const [key,owner] of owners)if(ownedSpaces.has(explicitOwners?.[key]??owner))ids.add(key);
  let previous;
  do{
    previous=ids.size;
    for(const s of sheets){
      const at=new Map([...s.nodes,...s.links].map(i=>[i.id,i.family?i.concept||i.id:i.externalId||i.id]));
      for(const link of s.links)if(ids.has(at.get(link.source))||ids.has(at.get(link.target)))ids.add(at.get(link.id));
    }
  }while(previous!==ids.size);
  for(const s of sheets){
    if(ownedSpaces.has(s.modelId)){views.push({...s,deleted:true});ids.add(s.id);continue}
    const nodes=s.nodes.filter(n=>!ids.has(n.concept||n.id)),links=s.links.filter(l=>!ids.has(l.externalId||l.id));
    if(nodes.length===s.nodes.length&&links.length===s.links.length)continue;
    const kept=new Set(nodes.map(n=>n.id));
    views.push({...s,nodes:nodes.map(n=>n.parent&&!kept.has(n.parent)?{...n,parent:null}:n),links});
  }
  return {ids,views};
}

export function cloneCanvas(sheet,owner,name){
  const copy=structuredClone(sheet),ids=new Map([...copy.nodes,...copy.links].map(i=>[i.id,crypto.randomUUID()]));
  Object.assign(copy,{id:crypto.randomUUID(),modelId:owner,modelName:name,externalId:'',revision:'',readOnly:false});
  for(const n of copy.nodes){const old=n.id;n.id=ids.get(old);n.concept=n.family==='annotation'?n.id:n.concept||old;n.parent=ids.get(n.parent)??null}
  for(const l of copy.links){l.externalId||=l.id;l.id=ids.get(l.id);l.source=ids.get(l.source);l.target=ids.get(l.target)}
  return copy;
}
