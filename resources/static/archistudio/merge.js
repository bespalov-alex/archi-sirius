import {t} from './i18n.js';
// Merge semantic identities across views. Occurrence IDs and relationship IDs are local to a view.
export function mergeConcepts(views, concepts, preferredId, permits) {
  const order=[...new Set(concepts)];
  if(order.length<2)throw new Error(t('select.at.least.two.distinct.elements'));
  const byConcept=new Map(order.map(id=>[id,[]]));
  for(const view of views)for(const node of view.nodes)byConcept.get(node.concept)?.push(node);
  if([...byConcept.values()].some(items=>!items.length))throw new Error(t('the.selection.changed.select.the.elements.again'));
  const first=byConcept.get(order[0]);
  const target=first.find(n=>n.id===preferredId)??first[0];
  const sources=[target,...[...byConcept.values()].flat().filter(n=>n.id!==target.id)];
  if(sources.some(n=>n.kind!==target.kind || n.family!==target.family))
    throw new Error(t('these.elements.have.different.types.select.elements.of.the.same'));
  const properties=new Map(), notes=new Set();
  for(const n of sources) {
    if(n.documentation?.trim())notes.add(n.documentation);
    if(n.externalId && n.externalId!==target.externalId) {
      const alias={key:'Merged external ID',value:n.externalId};
      properties.set(JSON.stringify([alias.key,alias.value]),alias);
    }
    for(const p of n.details?.properties??[])properties.set(JSON.stringify([p.key,p.value]),p);
  }
  const documentation=[...notes].join('\n\n');
  if(documentation.length>100000)throw new Error(t('the.merged.description.exceeds.the.supported.length'));
  const changed=[];
  for(const source of views) {
    if(!source.nodes.some(n=>byConcept.has(n.concept)))continue;
    if(source.readOnly)throw new Error(t('the.model.has.a.read.only.view.containing.a.selected'));
    const view=structuredClone(source), matches=view.nodes.filter(n=>byConcept.has(n.concept));
    const survivors=matches.filter(n=>n.concept===target.concept);
    const keep=survivors.find(n=>n.id===preferredId)??survivors[0]??matches[0];
    const removed=new Set(matches.filter(n=>n!==keep && n.concept!==target.concept).map(n=>n.id));
    const original=new Map(view.nodes.map(n=>[n.id,n]));
    const parentOf=n=>{
      let id=n.parent;
      if(!removed.has(id))return id;
      // The survivor may itself have been nested under one of the duplicates.
      for(let p=keep;p;p=original.get(p.parent))if(p.id===n.id){
        while(removed.has(id))id=original.get(id).parent;
        return id;
      }
      return keep.id;
    };
    const compact=view.nodes.filter(n=>!removed.has(n.id)).map(n=>({...n,parent:parentOf(n)}));
    const compactIndex=new Map(compact.map(n=>[n.id,n]));
    const endpoint=id=>removed.has(id)?keep.id:id;
    const redirects=view.links.filter(l=>removed.has(l.source)||removed.has(l.target));
    // For example, moving an occurrence across a pool boundary can invalidate a BPMN message.
    // Retain local drawings in that case; they will share the same surviving semantic identity.
    const safe=redirects.every(l=>permits(l,compactIndex.get(endpoint(l.source)),compactIndex.get(endpoint(l.target)),compact));
    if(safe) {
      const survivor=compactIndex.get(keep.id);
      for(const n of matches.filter(n=>removed.has(n.id))) {
        if(!survivor.details?.label && n.details?.label)survivor.details={...survivor.details,label:n.details.label};
      }
      view.nodes=compact;
      for(const l of redirects){l.source=endpoint(l.source);l.target=endpoint(l.target)}
    }
    for(const n of view.nodes)if(byConcept.has(n.concept)) {
      n.concept=target.concept;n.externalId=target.externalId;n.name=target.name;n.documentation=documentation;
      n.details={...n.details,folder:target.details?.folder??null,properties:[...properties.values()]};
    }
    changed.push(view);
  }
  return changed;
}

export function mergeRelationshipCopies(views,keys) {
  const identity=l=>l.externalId||l.id;
  const selected=new Set(keys);
  if(selected.size<2)throw new Error(t('select.at.least.two.distinct.relationships'));
  const ids=new Set(),notes=new Set(),properties=new Map();
  let endpoints,kind,name;
  for(const sheet of views){
    const semantic=new Map([...sheet.nodes.map(n=>[n.id,['element',n.concept]]),...sheet.links.map(l=>[l.id,['relationship',identity(l)]])]);
    for(const l of sheet.links.filter(l=>selected.has(identity(l)))){
      ids.add(identity(l));
      const pair=JSON.stringify([semantic.get(l.source),semantic.get(l.target)]);
      if(endpoints && (pair!==endpoints||kind!==l.kind))throw new Error(t('choose.relationships.with.the.same.type.source.and.target'));
      endpoints=pair;kind=l.kind;
      if(identity(l)===keys[0])name??=l.name;
      if(l.documentation)notes.add(l.documentation);
      for(const p of l.details?.properties??[])properties.set(JSON.stringify([p.key,p.value]),p);
    }
  }
  if(ids.size!==selected.size)throw new Error(t('select.the.relationships.again'));
  const changed=[];
  for(const source of views){
    if(!source.links.some(l=>selected.has(identity(l))))continue;
    if(source.readOnly)throw new Error(t('a.selected.relationship.belongs.to.a.read.only.model'));
    const sheet=structuredClone(source),removed=new Map(),pairs=new Map();
    const matches=sheet.links.filter(l=>selected.has(identity(l))).sort((a,b)=>Number(identity(b)===keys[0])-Number(identity(a)===keys[0]));
    for(const l of matches){
      const key=JSON.stringify([l.source,l.target]);
      if(pairs.has(key)){removed.set(l.id,pairs.get(key));continue}
      pairs.set(key,l.id);l.externalId=keys[0];l.name=name;l.documentation=[...notes].join('\n\n');
      l.details={...l.details,properties:[...properties.values()]};
    }
    sheet.links=sheet.links.filter(l=>!removed.has(l.id));
    for(const l of sheet.links){l.source=removed.get(l.source)??l.source;l.target=removed.get(l.target)??l.target}
    changed.push(sheet);
  }
  return changed;
}
