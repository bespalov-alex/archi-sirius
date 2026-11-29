import {displayLabel,t} from './i18n.js';
import {el,bar,action,field,control,surface,library} from './library-ui.js';

const examples=[
  ['Retail','Commerce',['Order management','Web storefront','Customer identity','Stock reservation','Warehouse operations','Shipment tracking','Payment gateway','Fraud screening','Pricing engine','Returns service']],
  ['Healthcare','Clinical services',['Patient registry','Appointment scheduling','Electronic health record','Laboratory orders','Lab results','Imaging archive','Prescription service','Pharmacy gateway','Insurer clearinghouse','Consent management']],
  ['Logistics','Freight',['Fleet registry','Dispatch planner','Route optimizer','Vehicle telemetry','Carrier exchange','Customs gateway','Depot operations','Cold chain monitoring','Proof of delivery','Freight billing']]
];
const types=['System','Subsystem','Component','Database','Cache','Broker'];
const stages=['Planned','Pilot','Production','Retiring','Retired'];
const commonFields={name:'name',description:'description',owner:'it.owner',businessOwner:'business.owner',type:'resource.type',status:'lifecycle',
  criticality:'criticality',sla:'sla',slo:'slo',technology:'technology',project:'delivery.project',start:'entry.into.service',end:'retirement.date',
  businessProcess:'supported.business.process',approval:'approval',classification:'classification',product:'product.group'};
const dictionaries={owners:['Platform team','Operations','Business operations'],criticalities:['Business critical','High','Medium','Low'],approvals:['Proposed','Approved','Rejected']};
const uid=()=>crypto.randomUUID();
export async function openCatalog(api,ref){
  let catalogs=await library('catalogs'),selected=ref?.catalogId??catalogs[0]?.id,page=0,query='',includeArchived=false,typeFilter='',stageFilter='';
  const {dialog,body}=surface(t('systems.catalog'));
  const current=()=>catalogs.find(c=>c.id===selected);
  async function save(c,data){
    const next=await library('catalogs/'+c.id,{revision:c.revision,data});
    catalogs=[...catalogs.filter(item=>item.id!==c.id),next];selected=c.id;await api.refreshCatalog();
  }
  function create(example){
    const sub=surface(t('new.catalog')),org=control(t('organization'),example?.[0]??''),name=control(t('catalog.or.product'),example?.[1]??'');
    sub.body.append(field(t('organization'),org),field(t('catalog.or.product'),name),action(t('create'),async()=>{
      if(!org.value.trim()||!name.value.trim())throw new Error(t('enter.an.organization.and.catalog.name'));
      const systems=[],owners=['Integration team','Product team','Service operations','Business operations'];
      for(const [i,label] of (example?.[2]??[]).entries()){
        const system={id:uid(),name:label,type:'System',status:stages[[2,2,1,0,3][i%5]],owner:owners[i%3],businessOwner:owners[3],criticality:dictionaries.criticalities[i%4],
          project:name.value+' modernization',description:label+' within '+name.value,external:i===6||i===8,legacy:i%5===4,slo:'p95 < 300 ms',sla:i%3?'99.9% monthly':'99.95% monthly',
          technology:['Java','Python','Go'][i%3],businessProcess:example[2][i<5?0:9],dependencies:systems.filter(s=>s.type==='System').slice(-1).map(s=>s.id)};
        systems.push(system,{id:uid(),parent:system.id,name:label+[' store',' cache',' events'][i%3],technology:['PostgreSQL','Redis','Kafka'][i%3],type:['Database','Cache','Broker'][i%3],status:system.status,owner:system.owner});
      }
      await save({id:uid(),revision:0},{organization:org.value,name:name.value,systems,dictionaries:{...dictionaries,owners}});
      page=0;query='';sub.dialog.close();render();
    }));
  }
  function edit(source){
    const cat=current(),systems=cat.data.systems,dirs=cat.data.dictionaries??dictionaries;
    const sub=surface(source?t('system.record'):t('new.system.or.resource')),form=el('div',null,{class:'catalog-form'}),controls={};
    const choices={type:types,status:stages,owner:dirs.owners,businessOwner:dirs.owners,criticality:dirs.criticalities,approval:dirs.approvals};
    for(const [key,label] of Object.entries(commonFields)){
      const options=choices[key]&&['',...choices[key].map(v=>['type','status'].includes(key)?[v,displayLabel(v)]:v)];
      const c=control(t(label),source?.[key]??(key==='type'?'System':''),options);controls[key]=c;
      if(key==='start'||key==='end')c.type='date';form.append(field(t(label),c));
    }
    const descendants=new Set([source?.id]);for(let n=0;n<systems.length;n++){const old=descendants.size;for(const s of systems)if(s.parent&&descendants.has(s.parent))descendants.add(s.id);if(old===descendants.size)break}
    const parent=control(t('parent'),source?.parent,[['',t('catalog.root')],...systems.filter(s=>!descendants.has(s.id)).map(s=>[s.id,s.name])]);
    const deps=el('select',null,{multiple:'',size:4,'aria-label':t('depends.on')});
    for(const s of systems.filter(s=>s.id!==source?.id)){const option=el('option',s.name,{value:s.id});option.selected=source?.dependencies?.includes(s.id);deps.append(option)}
    const mappings=el('select',null,{multiple:'',size:4,'aria-label':t('mapped.business.processes')});
    const processes=new Map((source?.processMappings??[]).map(m=>[m.project+'/'+m.concept,m]));
    for(const sheet of api.views())for(const n of sheet.nodes)if(/Process|BusinessFunction/.test(n.kind))processes.set(api.project().id+'/'+n.concept,{project:api.project().id,concept:n.concept,name:n.name,model:sheet.modelName});
    for(const [key,m] of processes){const option=el('option',m.model+' / '+m.name,{value:key});option.selected=source?.processMappings?.some(p=>p.project===m.project&&p.concept===m.concept);mappings.append(option)}
    form.append(field(t('mapped.business.processes'),mappings));
    const custom=el('textarea',JSON.stringify(source?.fields??{},null,2));
    form.append(field(t('parent'),parent),field(t('depends.on'),deps),field(t('custom.fields.json.object'),custom));
    for(const key of ['legacy','external']){const c=el('input',null,{type:'checkbox'});c.checked=!!source?.[key];form.append(field(key==='legacy'?t('legacy'):t('external.system'),c));controls[key]=c}
    sub.body.append(form,action(t('save.record'),async()=>{
      const s={...source,id:source?.id??uid(),parent:parent.value,processMappings:[...mappings.selectedOptions].map(o=>processes.get(o.value)),dependencies:[...deps.selectedOptions].map(o=>o.value),fields:JSON.parse(custom.value||'{}')};
      if(!s.fields||Array.isArray(s.fields)||typeof s.fields!=='object')throw new Error(t('enter.a.json.object.for.custom.fields'));
      for(const [key,c] of Object.entries(controls))s[key]=c.type==='checkbox'?c.checked:c.value.trim();
      if(!s.name)throw new Error(t('enter.a.name'));
      await save(cat,{...cat.data,systems:[...systems.filter(other=>other.id!==s.id),s]});sub.dialog.close();render();
    }));
    if(source){
      sub.body.append(action(t('place.on.active.view'),()=>{api.place({...source,catalogId:cat.id});sub.dialog.close();dialog.close()}),
        action(source.archived?t('restore.record'):t('archive.record'),async()=>{await save(cat,{...cat.data,systems:systems.map(s=>s.id===source.id?{...s,archived:!s.archived}:s)});sub.dialog.close();render()}));
      if(source.archived)sub.body.append(action(t('permanently.delete'),async()=>{
        if(systems.some(s=>s.parent===source.id||s.dependencies?.includes(source.id)))throw new Error(t('move.children.and.update.dependent.records.first'));
        if(confirm(t('permanently.delete.arg0.project.snapshots.will.retain.their.recorded.history', source.name))){
          await save(cat,{...cat.data,systems:systems.filter(s=>s.id!==source.id)});sub.dialog.close();render();
        }
      }));
    }
  }
  function render(){
    body.replaceChildren();
    const cat=current(),tools=bar(action(t('new.catalog'),()=>create(null)));
    const examplesMenu=control(t('example.catalog'),'',[['',t('create.example')],...examples.map(([name])=>[name,name])]);
    examplesMenu.onchange=()=>{if(examplesMenu.value)create(examples.find(e=>e[0]===examplesMenu.value));examplesMenu.value=''};
    tools.append(examplesMenu);body.append(tools);
    if(!cat)return;
    const org=control(t('organization'),cat.data.organization,[...new Set(catalogs.map(c=>c.data.organization))]),name=control(t('catalog'),cat.id,catalogs.filter(c=>c.data.organization===cat.data.organization).map(c=>[c.id,c.data.name]));
    org.onchange=()=>{selected=catalogs.find(c=>c.data.organization===org.value).id;page=0;render()};name.onchange=()=>{selected=name.value;page=0;render()};
    const search=control(t('filter.records'),query),archived=el('input',null,{type:'checkbox'});archived.checked=includeArchived;
    const results=el('div');body.append(bar(field(t('organization'),org),field(t('catalog'),name),action(t('new.record'),()=>edit(null)),action(t('reference.lists'),()=>{
      const sub=surface(t('reference.lists')),values={};
      for(const [key,items] of Object.entries(cat.data.dictionaries??dictionaries)){
        const c=el('textarea',items.join('\n'));values[key]=c;sub.body.append(field(displayLabel(key),c));
      }
      sub.body.append(action(t('save.lists'),async()=>{const lists=Object.fromEntries(Object.entries(values).map(([k,c])=>[k,[...new Set(c.value.split('\n').map(s=>s.trim()).filter(Boolean))]]));
        await save(cat,{...cat.data,dictionaries:lists});sub.dialog.close();render()}));
    })),bar(field(t('search.records'),search),field(t('include.archived'),archived)),results);
    const kind=control(t('filter.by.resource.type'),typeFilter,[['',t('all.types')],...types.map(v=>[v,displayLabel(v)])]),stage=control(t('filter.by.lifecycle'),stageFilter,[['',t('all.stages')],...stages.map(v=>[v,displayLabel(v)])]);
    results.before(bar(kind,stage));
    kind.onchange=()=>{typeFilter=kind.value;page=0;list()};stage.onchange=()=>{stageFilter=stage.value;page=0;list()};
    function list(){
      const systems=cat.data.systems,byId=new Map(systems.map(s=>[s.id,s]));
      const path=s=>{let p=s.parent,names=[s.name],seen=new Set([s.id]);while(byId.has(p)&&!seen.has(p)){seen.add(p);names.unshift(byId.get(p).name);p=byId.get(p).parent}return names.join(' / ')};
      const filtered=systems.filter(s=>(includeArchived||!s.archived)&&(!typeFilter||s.type===typeFilter)&&(!stageFilter||s.status===stageFilter)&&JSON.stringify(s).toLowerCase().includes(query.toLowerCase())).sort((a,b)=>path(a).localeCompare(path(b)));
      const pages=Math.max(1,Math.ceil(filtered.length/15));page=Math.min(page,pages-1);
      const table=el('table');const header=table.insertRow();for(const h of ['Name','Type','Lifecycle','Owner','Criticality'])header.append(el('th',displayLabel(h)));
      for(const s of filtered.slice(page*15,(page+1)*15)){
        const row=table.insertRow();row.insertCell().append(action(path(s)+(s.archived?t('archived.label'):''),()=>edit(s)));for(const k of ['type','status','owner','criticality'])row.insertCell().textContent=['type','status'].includes(k)?displayLabel(s[k]??''):s[k]??'';
      }
      const csv=()=>{const keys=['id','parent',...Object.keys(commonFields),'archived','external','legacy','dependencies','processMappings','fields'];
        const quote=v=>'"'+String(v??'').replaceAll('"','""').replace(/^[=+@-]/,"'$&")+'"';
        const rows=[keys,...filtered.map(s=>keys.map(k=>typeof s[k]==='object'?JSON.stringify(s[k]):s[k]))];
        return api.saveFile(new Blob(['\ufeff'+rows.map(row=>row.map(quote).join(',')).join('\r\n')],{type:'text/csv'}),api.filename(cat.data.name)+'.csv')};
      results.replaceChildren(table,bar(action(t('previous'),()=>{page=Math.max(0,page-1);list()}),el('span',(page+1)+' / '+pages),action(t('next'),()=>{page=Math.min(pages-1,page+1);list()}),action(t('export.filtered.csv'),csv)));
    }
    search.oninput=()=>{query=search.value;page=0;list()};archived.onchange=()=>{includeArchived=archived.checked;list()};list();
  }
  render();
  if(ref){const s=current()?.data.systems.find(s=>s.id===ref.id);if(s)edit(s);else{body.prepend(el('p',t('saved.project.snapshot.arg0.arg1.arg2', ref.name, ref.description??'', ref.owner??'')))}}
}
