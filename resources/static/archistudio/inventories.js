import {displayLabel} from './i18n.js';
import {semanticItems} from './model-operations.js';
const systemKinds=new Set(['ApplicationComponent','ApplicationCollaboration','SystemSoftware','Pool','BlackBoxPool','Lifeline']);
const flows=new Set(['Flow','MessageFlow','DataAssociation','SynchronousMessage','AsynchronousMessage','ReturnMessage']);
const cell=value=>String(value??'').replaceAll('|','&#124;').replace(/[\r\n]+/g,' ');
function table(title,heads,rows){
  return '### '+displayLabel(title)+'\n\n| '+heads.map(displayLabel).join(' | ')+' |\n| '+heads.map(()=>'---').join(' | ')+' |\n'+rows.map(row=>'| '+row.map(cell).join(' | ')+' |').join('\n');
}
export function collectInventory(views, stages=new Map()){
  const objects=new Map();
  function add(key,values,view){
    const row=objects.get(key)??{key,...values,views:new Set(),parents:new Set(),systems:new Set(),gaps:new Set(),work:new Set(),criteria:new Set(),semanticParents:new Set(),stages:new Set()};
    if(view)row.views.add(view);
    objects.set(key,row);return row;
  }
  for(const view of views){
    const sheet={...view,...semanticItems(view)};
    const nodes=new Map(sheet.nodes.map(n=>[n.id,n])),rows=new Map();
    for(const n of sheet.nodes){
      const type=systemKinds.has(n.kind)?'System':/Process|Task$|BusinessFunction/.test(n.kind)?'Business process':n.kind;
      const property=key=>n.details?.properties?.find(p=>p.key===key)?.value;
      const row=add(sheet.modelId+'/'+(n.concept||n.id),{name:n.name,type,kind:n.kind,owner:property('owner'),status:property('status')},sheet.name);
      rows.set(n.id,row);for(const stage of stages.get(sheet.id)??[])row.stages.add(stage);
      const criterion=n.details?.properties?.find(p=>/^(acceptance|acceptance criterion)$/i.test(p.key))?.value;
      if(criterion)row.criteria.add(criterion);
      let path=[],p=n.parent,seen=new Set([n.id]);
      while(nodes.has(p)&&!seen.has(p)){seen.add(p);path.unshift(nodes.get(p).name);p=nodes.get(p).parent}
      if(path.length)row.parents.add(path.join(' / '));
    }
    for(const l of sheet.links){
      const a=rows.get(l.source),b=rows.get(l.target);
      if(!a||!b)continue;
      if(['Composition','Aggregation'].includes(l.kind))b.semanticParents.add(a.name+' ('+l.kind+')');
      if(a.type==='System')b.systems.add(a.name);
      if(b.type==='System')a.systems.add(b.name);
      for(const [from,to] of [[a,b],[b,a]]){
        if(to.kind==='Gap')from.gaps.add(to.name);
        if(to.kind==='WorkPackage'){from.work.add(to.name);for(const c of to.criteria)from.criteria.add(c)}
      }
      if(flows.has(l.kind)||l.details?.properties?.some(p=>p.key==='dataFlow'&&p.value==='true')){
        const flow=add(sheet.modelId+'/flow/'+(l.externalId||l.id),{name:l.name||l.kind,type:'Data flow',source:a.name,target:b.name,
          payload:l.details?.properties?.find(p=>p.key==='payload')?.value||l.documentation},sheet.name);
        for(const stage of stages.get(sheet.id)??[])flow.stages.add(stage);
      }
    }
  }
  return [...objects.values()];
}
export function inventoryMarkdown(rows,decisions){
  const join=set=>[...set].join(', ');
  return [
    table('Scope',['Object','Stage','Role','Gap / work package','Acceptance','Rationale','Evidence'],rows.map(r=>[r.name,join(r.stages),decisions[r.key]?.role||'Needs review',[...r.gaps,...r.work].join(', '),decisions[r.key]?.acceptance||join(r.criteria),decisions[r.key]?.reason,join(r.views)])),
    table('Systems',['System','Owner','Lifecycle','Source'],rows.filter(r=>r.type==='System').map(r=>[r.name,r.owner,r.status,join(r.views)])),
    table('Data flows',['Flow','Source','Destination','Data','Canvases'],rows.filter(r=>r.type==='Data flow').map(r=>[r.name,r.source,r.target,r.payload,join(r.views)])),
    table('Business processes',['Process or activity','Parent','Systems','Canvases'],rows.filter(r=>r.type==='Business process').map(r=>[r.name,join(r.parents),join(r.systems),join(r.views)])),
    table('Nested objects',['Object','Type','Visual containment path','Modeled parent','Canvases'],rows.filter(r=>r.parents.size||r.semanticParents.size).map(r=>[r.name,r.kind,join(r.parents),join(r.semanticParents),join(r.views)]))
  ].join('\n\n');
}
