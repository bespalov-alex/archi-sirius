import {el,bar,action,field,control,surface,library} from './library-ui.js';

const examples=[
  ['Retail','Commerce',['Order management','Web storefront','Customer identity','Stock reservation','Warehouse operations','Shipment tracking','Payment gateway','Fraud screening','Pricing engine','Returns service']],
  ['Healthcare','Clinical services',['Patient registry','Appointment scheduling','Electronic health record','Laboratory orders','Lab results','Imaging archive','Prescription service','Pharmacy gateway','Insurer clearinghouse','Consent management']],
  ['Logistics','Freight',['Fleet registry','Dispatch planner','Route optimizer','Vehicle telemetry','Carrier exchange','Customs gateway','Depot operations','Cold chain monitoring','Proof of delivery','Freight billing']]
];
const types=['System','Subsystem','Component','Database','Cache','Broker'];
const stages=['Planned','Pilot','Production','Retiring','Retired'];
const commonFields={name:'Name',description:'Description',owner:'IT owner',businessOwner:'Business owner',type:'Resource type',status:'Lifecycle',
  criticality:'Criticality',sla:'SLA',slo:'SLO',technology:'Technology',project:'Delivery project',start:'Entry into service',end:'Retirement date',
  businessProcess:'Supported business process',approval:'Approval',classification:'Classification',product:'Product group'};
const dictionaries={owners:['Platform team','Operations','Business operations'],criticalities:['Business critical','High','Medium','Low'],approvals:['Proposed','Approved','Rejected']};
const uid=()=>crypto.randomUUID();
export async function openCatalog(api,ref){
  let catalogs=await library('catalogs'),selected=ref?.catalogId??catalogs[0]?.id,page=0,query='',includeArchived=false,typeFilter='',stageFilter='';
  const {dialog,body}=surface('Systems catalog');
  const current=()=>catalogs.find(c=>c.id===selected);
  async function save(c,data){
    const next=await library('catalogs/'+c.id,{revision:c.revision,data});
    catalogs=[...catalogs.filter(item=>item.id!==c.id),next];selected=c.id;await api.refreshCatalog();
  }
  function create(example){
    const sub=surface('New catalog'),org=control('Organization',example?.[0]??''),name=control('Catalog or product',example?.[1]??'');
    sub.body.append(field('Organization',org),field('Catalog or product',name),action('Create',async()=>{
      if(!org.value.trim()||!name.value.trim())throw new Error('Enter an organization and catalog name.');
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
    const sub=surface(source?'System record':'New system or resource'),form=el('div',null,{class:'catalog-form'}),controls={};
    const choices={type:types,status:stages,owner:dirs.owners,businessOwner:dirs.owners,criticality:dirs.criticalities,approval:dirs.approvals};
    for(const [key,label] of Object.entries(commonFields)){
      const options=choices[key]&&['',...choices[key]];
      const c=control(label,source?.[key]??(key==='type'?'System':''),options);controls[key]=c;
      if(key==='start'||key==='end')c.type='date';form.append(field(label,c));
    }
    const descendants=new Set([source?.id]);for(let n=0;n<systems.length;n++){const old=descendants.size;for(const s of systems)if(s.parent&&descendants.has(s.parent))descendants.add(s.id);if(old===descendants.size)break}
    const parent=control('Parent',source?.parent,[['','Catalog root'],...systems.filter(s=>!descendants.has(s.id)).map(s=>[s.id,s.name])]);
    const deps=el('select',null,{multiple:'',size:4,'aria-label':'Depends on'});
    for(const s of systems.filter(s=>s.id!==source?.id)){const option=el('option',s.name,{value:s.id});option.selected=source?.dependencies?.includes(s.id);deps.append(option)}
    const mappings=el('select',null,{multiple:'',size:4,'aria-label':'Mapped business processes'});
    const processes=new Map((source?.processMappings??[]).map(m=>[m.project+'/'+m.concept,m]));
    for(const sheet of api.views())for(const n of sheet.nodes)if(/Process|BusinessFunction/.test(n.kind))processes.set(api.project().id+'/'+n.concept,{project:api.project().id,concept:n.concept,name:n.name,model:sheet.modelName});
    for(const [key,m] of processes){const option=el('option',m.model+' / '+m.name,{value:key});option.selected=source?.processMappings?.some(p=>p.project===m.project&&p.concept===m.concept);mappings.append(option)}
    form.append(field('Mapped business processes',mappings));
    const custom=el('textarea',JSON.stringify(source?.fields??{},null,2));
    form.append(field('Parent',parent),field('Depends on',deps),field('Custom fields (JSON object)',custom));
    for(const key of ['legacy','external']){const c=el('input',null,{type:'checkbox'});c.checked=!!source?.[key];form.append(field(key==='legacy'?'Legacy':'External system',c));controls[key]=c}
    sub.body.append(form,action('Save record',async()=>{
      const s={...source,id:source?.id??uid(),parent:parent.value,processMappings:[...mappings.selectedOptions].map(o=>processes.get(o.value)),dependencies:[...deps.selectedOptions].map(o=>o.value),fields:JSON.parse(custom.value||'{}')};
      if(!s.fields||Array.isArray(s.fields)||typeof s.fields!=='object')throw new Error('Enter a JSON object for custom fields.');
      for(const [key,c] of Object.entries(controls))s[key]=c.type==='checkbox'?c.checked:c.value.trim();
      if(!s.name)throw new Error('Enter a name.');
      await save(cat,{...cat.data,systems:[...systems.filter(other=>other.id!==s.id),s]});sub.dialog.close();render();
    }));
    if(source){
      sub.body.append(action('Place on active view',()=>{api.place({...source,catalogId:cat.id});sub.dialog.close();dialog.close()}),
        action(source.archived?'Restore record':'Archive record',async()=>{await save(cat,{...cat.data,systems:systems.map(s=>s.id===source.id?{...s,archived:!s.archived}:s)});sub.dialog.close();render()}));
      if(source.archived)sub.body.append(action('Permanently delete…',async()=>{
        if(systems.some(s=>s.parent===source.id||s.dependencies?.includes(source.id)))throw new Error('Move children and update dependent records first.');
        if(confirm('Permanently delete '+source.name+'? Project snapshots will retain their recorded history.')){
          await save(cat,{...cat.data,systems:systems.filter(s=>s.id!==source.id)});sub.dialog.close();render();
        }
      }));
    }
  }
  function render(){
    body.replaceChildren();
    const cat=current(),tools=bar(action('New catalog',()=>create(null)));
    const examplesMenu=control('Example catalog','',[['','Create example…'],...examples.map(([name])=>[name,name])]);
    examplesMenu.onchange=()=>{if(examplesMenu.value)create(examples.find(e=>e[0]===examplesMenu.value));examplesMenu.value=''};
    tools.append(examplesMenu);body.append(tools);
    if(!cat)return;
    const org=control('Organization',cat.data.organization,[...new Set(catalogs.map(c=>c.data.organization))]),name=control('Catalog',cat.id,catalogs.filter(c=>c.data.organization===cat.data.organization).map(c=>[c.id,c.data.name]));
    org.onchange=()=>{selected=catalogs.find(c=>c.data.organization===org.value).id;page=0;render()};name.onchange=()=>{selected=name.value;page=0;render()};
    const search=control('Filter records',query),archived=el('input',null,{type:'checkbox'});archived.checked=includeArchived;
    const results=el('div');body.append(bar(field('Organization',org),field('Catalog',name),action('New record',()=>edit(null)),action('Reference lists',()=>{
      const sub=surface('Reference lists'),values={};
      for(const [key,items] of Object.entries(cat.data.dictionaries??dictionaries)){
        const c=el('textarea',items.join('\n'));values[key]=c;sub.body.append(field(key,c));
      }
      sub.body.append(action('Save lists',async()=>{const lists=Object.fromEntries(Object.entries(values).map(([k,c])=>[k,[...new Set(c.value.split('\n').map(s=>s.trim()).filter(Boolean))]]));
        await save(cat,{...cat.data,dictionaries:lists});sub.dialog.close();render()}));
    })),bar(field('Search records',search),field('Include archived',archived)),results);
    const kind=control('Filter by resource type',typeFilter,[['','All types'],...types]),stage=control('Filter by lifecycle',stageFilter,[['','All stages'],...stages]);
    results.before(bar(kind,stage));
    kind.onchange=()=>{typeFilter=kind.value;page=0;list()};stage.onchange=()=>{stageFilter=stage.value;page=0;list()};
    function list(){
      const systems=cat.data.systems,byId=new Map(systems.map(s=>[s.id,s]));
      const path=s=>{let p=s.parent,names=[s.name],seen=new Set([s.id]);while(byId.has(p)&&!seen.has(p)){seen.add(p);names.unshift(byId.get(p).name);p=byId.get(p).parent}return names.join(' / ')};
      const filtered=systems.filter(s=>(includeArchived||!s.archived)&&(!typeFilter||s.type===typeFilter)&&(!stageFilter||s.status===stageFilter)&&JSON.stringify(s).toLowerCase().includes(query.toLowerCase())).sort((a,b)=>path(a).localeCompare(path(b)));
      const pages=Math.max(1,Math.ceil(filtered.length/15));page=Math.min(page,pages-1);
      const table=el('table');const header=table.insertRow();for(const h of ['Name','Type','Lifecycle','Owner','Criticality'])header.append(el('th',h));
      for(const s of filtered.slice(page*15,(page+1)*15)){
        const row=table.insertRow();row.insertCell().append(action(path(s)+(s.archived?' (archived)':''),()=>edit(s)));for(const k of ['type','status','owner','criticality'])row.insertCell().textContent=s[k]??'';
      }
      const csv=()=>{const keys=['id','parent',...Object.keys(commonFields),'archived','external','legacy','dependencies','processMappings','fields'];
        const quote=v=>'"'+String(v??'').replaceAll('"','""').replace(/^[=+@-]/,"'$&")+'"';
        const rows=[keys,...filtered.map(s=>keys.map(k=>typeof s[k]==='object'?JSON.stringify(s[k]):s[k]))];
        return api.saveFile(new Blob(['\ufeff'+rows.map(row=>row.map(quote).join(',')).join('\r\n')],{type:'text/csv'}),api.filename(cat.data.name)+'.csv')};
      results.replaceChildren(table,bar(action('Previous',()=>{page=Math.max(0,page-1);list()}),el('span',(page+1)+' / '+pages),action('Next',()=>{page=Math.min(pages-1,page+1);list()}),action('Export filtered CSV',csv)));
    }
    search.oninput=()=>{query=search.value;page=0;list()};archived.onchange=()=>{includeArchived=archived.checked;list()};list();
  }
  render();
  if(ref){const s=current()?.data.systems.find(s=>s.id===ref.id);if(s)edit(s);else{body.prepend(el('p','Saved project snapshot: '+ref.name+' · '+(ref.description??'')+' · '+(ref.owner??'')))}}
}
