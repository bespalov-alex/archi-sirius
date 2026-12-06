import {sectionType} from './document-sections.js';

// Transport identities stay stable when a project is restored into a different Sirius resource set.
export function remapDocuments(data,fromProject,toProject,models){
  const out=structuredClone(data);
  delete out.transport;
  const url=s=>typeof s==='string'?s.replaceAll('/documents/'+fromProject+'/figures/','/documents/'+toProject+'/figures/'):s;
  function revise(d){
    if(d.section)d.section=sectionType(d.section);
    d.body=url(d.body);
    for(const v of d.views??[])v.url=url(v.url);
    for(const c of d.citations??[])c.body=url(c.body);
    const mapped=key=>{
      const slash=key.indexOf('/');
      return (models[key.slice(0,slash)]??key.slice(0,slash))+key.slice(slash);
    };
    if(d.decisions)d.decisions=Object.fromEntries(Object.entries(d.decisions).map(([key,v])=>[mapped(key),v]));
    if(d.scopeObjects)d.scopeObjects=d.scopeObjects.map(mapped);
    for(const r of d.revisions??[])revise(r);
  }
  for(const d of out.documents??[]){revise(d);if(d.spaceId)d.spaceId=models[d.spaceId]??d.spaceId}
  for(const f of out.attachments??[])if(f.spaceId)f.spaceId=models[f.spaceId]??f.spaceId;
  if(out.rootModel)out.rootModel=models[out.rootModel]??out.rootModel;
  if(out.owners)out.owners=Object.fromEntries(Object.entries(out.owners).map(([id,owner])=>[id,models[owner]??owner]));
  if(out.parents)out.parents=Object.fromEntries(Object.entries(out.parents).map(([id,parent])=>[models[id]??id,models[parent]??parent]));
  if(out.assessments)out.assessments=Object.fromEntries(Object.entries(out.assessments).map(([id,data])=>[models[id]??(id===fromProject?toProject:id),data]));
  return out;
}
export async function digest(value){
  const bytes=new TextEncoder().encode(JSON.stringify(value));
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');
}
export function sheetContent(s){
  const {revision,modelId,readOnly,...contents}=s;
  return contents;
}
