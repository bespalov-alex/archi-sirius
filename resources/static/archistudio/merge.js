// Merge semantic identities across views. Occurrence IDs and relationship IDs are local to a view.
export function mergeConcepts(views, concepts, preferredId, permits) {
  const order=[...new Set(concepts)];
  if(order.length<2)throw new Error('Select at least two distinct elements.');
  const byConcept=new Map(order.map(id=>[id,[]]));
  for(const view of views)for(const node of view.nodes)byConcept.get(node.concept)?.push(node);
  if([...byConcept.values()].some(items=>!items.length))throw new Error('The selection changed. Select the elements again.');
  const first=byConcept.get(order[0]);
  const target=first.find(n=>n.id===preferredId)??first[0];
  const sources=[target,...[...byConcept.values()].flat().filter(n=>n.id!==target.id)];
  if(sources.some(n=>n.kind!==target.kind || n.family!==target.family))
    throw new Error('These elements have different types. Select elements of the same type to merge.');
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
  if(documentation.length>100000)throw new Error('The merged description exceeds the supported length.');
  const changed=[];
  for(const source of views) {
    if(!source.nodes.some(n=>byConcept.has(n.concept)))continue;
    if(source.readOnly)throw new Error('The model has a read-only view containing a selected element.');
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
