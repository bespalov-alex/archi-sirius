import {el,bar,action,field,control,surface,library} from './library-ui.js';
import {collectInventory,inventoryMarkdown} from './inventories.js';
import {digest,sheetContent} from './project-file.js';
import {png} from './diagram.js';

export const draftEditors=new Map();
export const sections=['Solutions','ADR','Standards & Guidelines'];
const templates=[
  ['Goal','Scope and exclusions','As-Is','To-Be','Gaps and work packages','Acceptance criteria'],
  ['Context','Alternatives','Decision','Consequences'],
  ['Purpose','Applicability','Rules','Examples']
];
const statuses=[['Draft','In review','Approved','Archived'],['Proposed','Accepted','Rejected','Superseded','Archived'],['Draft','Active','Retired','Archived']];
const start='## Generated inventory',end='## End of inventory';
const id=()=>crypto.randomUUID();
const asData=blob=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob)});
export async function openDocuments(api,section,selected){
  const project=api.project();
  if(!project)throw new Error('Create or open a project first.');
  const path='documents/'+project.id;
  let entry=await api.documents(path);
  const {editMarkdown,exportDocument}=await import('./vendor/editor.js');
  if(api.project()?.id!==project.id)return;
  const {dialog,body,heading}=surface(section);
  dialog.dataset.documentProject=project.id;
  api.refreshTree(entry.data.documents??[]);
  let editor,dirty=false,doc;
  const previews=new Map();
  function releasePreviews(){
    for(const url of previews.values())URL.revokeObjectURL(url);
    previews.clear();
  }
  dialog.permitClose=()=>!dirty||confirm('Discard unsaved document changes?');
  dialog.addEventListener('close',()=>{editor?.destroy();releasePreviews();draftEditors.delete(dialog)});
  const clean=()=>{editor?.destroy();releasePreviews();editor=null;body.replaceChildren();dirty=false};
  async function save(data){
    entry=await api.documents(path,{revision:entry.revision,data});
    api.refreshTree(entry.data.documents??[]);
  }
  function list(){
    clean();draftEditors.delete(dialog);heading.textContent=section;
    const filter=control('Search title, body, owner or applicability',''),status=control('Status','All',['All',...statuses[sections.indexOf(section)]]),rows=el('div');
    const show=()=>{
      rows.replaceChildren();
      for(const d of entry.data.documents??[]){
        if(d.section!==section||status.value!=='All'&&status.value!==d.status||![d.title,d.body,d.owner,d.applicability,d.kind].join(' ').toLowerCase().includes(filter.value.toLowerCase()))continue;
        rows.append(action(d.title+' · '+d.status,()=>edit(d)));
      }
    };
    filter.oninput=status.onchange=show;
    body.append(bar(field('Search',filter),field('Status',status),action('New document',()=>edit(null))),rows);
    rows.className='library-list';show();
  }
  async function edit(original){
    clean();
    const index=sections.indexOf(section);
    doc=structuredClone(original??{id:id(),section,title:'Untitled '+['solution','ADR','standard'][index],status:statuses[index][0],
      body:templates[index].map(h=>'## '+h+'\n').join('\n'),views:[],systems:[],decisions:{},citations:[],revisions:[]});
    let assets={...entry.data.assets};
    if(original&&await refreshFigures()){
      await save({...entry.data,assets,documents:entry.data.documents.map(d=>d.id===doc.id?doc:d)});
    }
    heading.textContent=section;
    const title=control('Title',doc.title),owner=control('Owner',doc.owner),status=control('Status',doc.status,statuses[index]);
    const meta=bar(field('Title',title),field('Owner',owner),field('Status',status));
    const inputs={title,owner,status};
    for(const [key,label,options] of (index===2?[['kind','Kind',['Standard','Principle','Guideline','Pattern']],['applicability','Applicability'],['effective','Effective date'],['review','Review date']]:index===1?[['date','Decision date'],['review','Review date']]:[])){
      const c=control(label,doc[key]??options?.[0],options);if(key==='date'||key==='review'||key==='effective')c.type='date';
      inputs[key]=c;meta.append(field(label,c));
    }
    const host=el('div'),tools=bar(),footer=bar(),history=el('div');
    body.append(meta,tools,host,footer,history);
    const figurePrefix='/api/archistudio/library/'+path+'/figures/';
    function figureText(markdown,forDisplay){
      for(const view of doc.views??[]){
        if(!view.url?.startsWith(figurePrefix))continue;
        const key=view.url.slice(figurePrefix.length,-4),data=assets[key]?.data;
        if(!data)continue;
        if(!previews.has(key)){
          if(!data.startsWith('data:image/png;base64,'))continue;
          const bytes=Uint8Array.from(atob(data.slice(22)),char=>char.charCodeAt(0));
          previews.set(key,URL.createObjectURL(new Blob([bytes],{type:'image/png'})));
        }
        const preview=previews.get(key);
        markdown=forDisplay?markdown.replaceAll(view.url,preview):markdown.replaceAll(preview,view.url);
      }
      return markdown;
    }
    editor=editMarkdown(host,figureText(doc.body,true));
    meta.oninput=()=>dirty=true;editor.on('change',()=>dirty=true);
    const read=()=>{for(const [key,c] of Object.entries(inputs))doc[key]=c.value.trim();if(!doc.title)throw new Error('Enter a document title.');doc.body=figureText(editor.getMarkdown(),false)};
    async function persist(){
      read();
      if(index===2&&doc.status==='Active'&&doc.revisions.length){doc.status='Draft';status.value='Draft'}
      const saved=structuredClone(doc);
      await save({...entry.data,assets,documents:[...(entry.data.documents??[]).filter(d=>d.id!==doc.id),saved]});
      dirty=figureText(editor.getMarkdown(),false)!==saved.body||Object.entries(inputs).some(([key,c])=>c.value.trim()!==saved[key]);
    }
    const insert=text=>{
      const visual=editor.isWysiwygMode();if(visual)editor.changeMode('markdown');
      editor.replaceSelection('\n\n'+text+'\n\n');if(visual)editor.changeMode('wysiwyg');dirty=true;
    };
    async function figure(sheet){
      const blob=await png(sheet),data=await asData(blob),img=new Image();img.src=data;await img.decode();
      const key=id();assets[key]={data,width:img.naturalWidth,height:img.naturalHeight,view:sheet.id,fingerprint:await digest(sheetContent(sheet))};
      return '/api/archistudio/library/'+path+'/figures/'+key+'.png';
    }
    async function refreshFigures(){
      let updated=false;
      const views=new Map(api.views().map(s=>[s.id,s]));
      for(const v of doc.views){
        const sheet=views.get(v.id),key=v.url.split('/').pop().split('.')[0];
        if(!sheet||!doc.body.includes(v.url)||assets[key]?.fingerprint===await digest(sheetContent(sheet)))continue;
        const url=await figure(sheet);doc.body=doc.body.replaceAll(v.url,url);v.url=url;updated=true;
      }
      return updated;
    }
    async function insertView(){
      const sheets=api.views();if(!sheets.length)throw new Error('Create a model view first.');
      const sub=surface('Insert diagram'),pick=control('Model view',sheets[0].id,sheets.map(s=>[s.id,s.modelName+' / '+s.name]));
      const role=control('Stage','Reference',['Reference','As-Is','Transition','To-Be']),caption=control('Caption',sheets[0].name);
      pick.onchange=()=>caption.value=sheets.find(s=>s.id===pick.value).name;
      sub.body.append(field('View',pick),field('Stage',role),field('Caption',caption),action('Insert',async()=>{
        const sheet=sheets.find(s=>s.id===pick.value),url=await figure(sheet);
        doc.views.push({id:sheet.id,role:role.value,url,caption:caption.value});
        insert(figureText('!['+caption.value.replace(/[\[\]]/g,'')+']('+url+')',true));
        sub.dialog.close();
      }));
    }
    async function generate(){
      const sub=surface('Generate scope and inventories'),sheets=api.views(),picks=[];
      const picksBox=el('div',null,{class:'scope-list'});sub.body.append(picksBox);
      for(const sheet of sheets){
        const c=el('input',null,{type:'checkbox'});c.checked=doc.views.some(v=>v.id===sheet.id)||(doc.scopeViews??[]).includes(sheet.id);
        picksBox.append(field(sheet.modelName+' / '+sheet.name,c));picks.push([sheet,c]);
      }
      const catalogs=await library('catalogs');
      const systemPicks=[];
      const extra=el('details');extra.append(el('summary','Additional catalog systems'));
      for(const cat of catalogs)for(const s of cat.data.systems??[]){
        if(s.archived)continue;
        const record={...s,catalogId:cat.id},c=el('input',null,{type:'checkbox'});
        c.checked=doc.systems.some(x=>x.id===s.id&&x.catalogId===cat.id);
        extra.append(field(cat.data.name+' / '+s.name,c));systemPicks.push([record,c]);
      }
      for(const saved of doc.systems){
        if(systemPicks.some(([s])=>s.id===saved.id&&s.catalogId===saved.catalogId))continue;
        const c=el('input',null,{type:'checkbox'});c.checked=true;extra.append(field(saved.name+' (project snapshot)',c));systemPicks.push([saved,c]);
      }
      const modelObjects=el('details'),objectSelect=el('select',null,{multiple:'',size:8,'aria-label':'Additional model objects'});
      modelObjects.append(el('summary','Additional model objects'),objectSelect);
      const candidates=new Map();
      for(const sheet of api.allViews())for(const node of sheet.nodes){
        const key=sheet.modelId+'/'+node.concept;
        if(candidates.has(key))continue;
        candidates.set(key,{node,sheet});
        const option=el('option',sheet.modelName+' / '+node.name+' · '+node.kind,{value:key});option.selected=doc.scopeObjects?.includes(key)??false;objectSelect.append(option);
      }
      sub.body.append(extra,modelObjects,action('Review scope',()=>{
        const selected=picks.filter(([,c])=>c.checked).map(([s])=>s),systems=systemPicks.filter(([,c])=>c.checked).map(([s])=>s);
        const stages=new Map();
        for(const v of doc.views){if(!stages.has(v.id))stages.set(v.id,new Set());stages.get(v.id).add(v.role)}
        const objectKeys=[...objectSelect.selectedOptions].map(o=>o.value),partial=new Map();
        for(const key of objectKeys){
          const {sheet,node}=candidates.get(key);
          if(selected.some(v=>v.id===sheet.id))continue;
          const set=partial.get(sheet)??new Set();partial.set(sheet,set);set.add(node.id);
        }
        const sources=[...selected];
        for(const [sheet,ids] of partial){
          let previous;
          do{previous=ids.size;for(const n of sheet.nodes)if(ids.has(n.parent))ids.add(n.id)}while(ids.size!==previous);
          sources.push({...sheet,name:'Selected objects · '+sheet.modelName,nodes:sheet.nodes.filter(n=>ids.has(n.id)),links:sheet.links.filter(l=>ids.has(l.source)&&ids.has(l.target))});
        }
        const rows=collectInventory(sources,systems,stages),decisions=structuredClone(doc.decisions),controls=[];
        sub.body.replaceChildren();
        for(const r of rows){
          const role=control('Role',decisions[r.key]?.role??'Needs review',['Needs review','In scope','Out of scope','External dependency']);
          const reason=control('Rationale',decisions[r.key]?.reason);const acceptance=control('Acceptance criterion',decisions[r.key]?.acceptance||[...r.criteria].join(', '));controls.push([r.key,role,reason,acceptance]);
          sub.body.append(bar(el('strong',r.name),role,field('Reason',reason),field('Acceptance',acceptance)));
        }
        const removed=Object.keys(decisions).filter(key=>!rows.some(r=>r.key===key));
        if(removed.length)sub.body.prepend(el('p','Evidence removed: '+removed.map(k=>decisions[k].name||k).join(', ')));
        sub.body.append(action('Insert or refresh tables',()=>{
          for(const [key,role,reason,acceptance] of controls)decisions[key]={role:role.value,reason:reason.value,acceptance:acceptance.value,name:rows.find(r=>r.key===key).name};
          Object.assign(doc,{decisions,systems,scopeObjects:objectKeys,scopeViews:selected.map(s=>s.id)});
          const text=start+'\n\n'+inventoryMarkdown(rows,decisions)+'\n\n'+end;
          const source=editor.getMarkdown(),a=source.indexOf(start),b=source.indexOf(end,a);
          if(a>=0&&b>=a)editor.setMarkdown(source.slice(0,a)+text+source.slice(b+end.length));else insert(text);
          dirty=true;sub.dialog.close();
        }));
      }));
    }
    async function cite(){
      const other=(entry.data.documents??[]).filter(d=>d.id!==doc.id);
      if(!other.length)throw new Error('Create another project document to cite.');
      const sub=surface('Cite project document'),target=control('Document',other[0].id,other.map(d=>[d.id,d.section+' / '+d.title]));
      const rule=el('select',null,{'aria-label':'Rule'}),revision=el('select',null,{'aria-label':'Revision'}),relation=control('Relationship','Cites',['Cites','Applies rule','Requests exception','Supersedes']);
      function selectRevision(){
        const d=other.find(d=>d.id===target.value),source=revision.value==='draft'?d:d.revisions.find(r=>r.number===Number(revision.value));
        rule.replaceChildren(el('option','Whole document',{value:''}),...(source?.rules??[]).map(r=>el('option',r.id+' · '+r.text,{value:r.id})));
      }
      function selectTarget(){
        const d=other.find(d=>d.id===target.value);
        revision.replaceChildren(...[...d.revisions].reverse().map(r=>el('option','Revision '+r.number,{value:r.number})),el('option','Draft',{value:'draft'}));selectRevision();
      }
      target.onchange=selectTarget;revision.onchange=selectRevision;selectTarget();
      sub.body.append(field('Document',target),field('Revision',revision),field('Rule',rule),field('Relationship',relation),action('Insert citation',()=>{
        const d=other.find(d=>d.id===target.value),version=Number(revision.value)||0;
        if(relation.value==='Requests exception'&&index!==1)throw new Error('Record exception requests in an ADR with an owner and review date.');
        const source=d.revisions.find(r=>r.number===version)??d;
        const citation={id:d.id,version,relation:relation.value,rule:rule.value,title:source.title,body:source.body,ruleText:source.rules?.find(r=>r.id===rule.value)?.text};
        doc.citations.push(citation);
        insert('['+source.title+' '+(version?'v'+version:'(draft)')+' '+rule.value+'](#document-'+d.id+')');sub.dialog.close();
      }));
    }
    async function download(format,revision){
      const source=structuredClone(revision??(read(),doc));
      if(source.rules?.length)source.body+='\n\n## Rules\n\n'+source.rules.map(r=>'- **'+r.id+'** ('+r.strength+') '+r.text).join('\n');
      await api.saveFile(await exportDocument(format,source,assets),api.filename(source.title)+(revision?'-v'+revision.number:'')+'.'+format.toLowerCase());
    }
    draftEditors.set(dialog,{dirty:()=>dirty,save:persist,refresh:async snapshot=>{
      entry=structuredClone(snapshot);
      const saved=entry.data.documents?.find(d=>d.id===doc.id);
      if(saved)await edit(saved);
    }});
    if(index===2){
      const rules=el('div');body.insertBefore(rules,tools);
      doc.rules??=[];
      const renderRules=()=>{
        rules.replaceChildren();
        for(const r of doc.rules){
          const mode=control('Rule strength',r.strength,['Required','Recommended']),text=control('Rule text',r.text);
          mode.onchange=()=>{r.strength=mode.value;dirty=true};text.oninput=()=>{r.text=text.value;dirty=true};
          rules.append(bar(el('code',r.id),mode,text,action('Remove rule',()=>{doc.rules=doc.rules.filter(other=>other!==r);dirty=true;renderRules()})));
        }
        rules.append(action('Add rule',()=>{doc.rules.push({id:'R-'+id().slice(0,8),strength:'Required',text:''});dirty=true;renderRules()}));
      };renderRules();
    }
    tools.append(action('Insert diagram',insertView),action('Generate scope',generate),action('Cite document',cite));
    footer.append(action('Apply draft to project',persist),action('Issue revision',async()=>{
      read();
      if(doc.citations.some(c=>c.relation==='Requests exception')&&doc.status==='Accepted'&&(!doc.owner||!doc.review))throw new Error('An accepted exception needs an owner and review date.');
      await refreshFigures();
      const {revisions,...snapshot}=doc;
      const issued={...structuredClone(snapshot),number:revisions.length+1,issued:new Date().toISOString()};
      const next={...doc,revisions:[...revisions,issued]};
      await save({...entry.data,assets,documents:[...(entry.data.documents??[]).filter(d=>d.id!==doc.id),next]});
      await edit(next);
    }),...['DOCX','PDF'].map(f=>action('Export '+f,()=>download(f))),action('Back to list',()=>{if(dialog.permitClose())list()}));
    for(const r of doc.revisions)history.append(bar(el('span','Revision '+r.number+' · '+r.issued.slice(0,10)),...['DOCX','PDF'].map(f=>action(f,()=>download(f,r)))));
    const citations=el('div');
    for(const c of doc.citations)citations.append(action((c.relation||'Cites')+' · '+c.title+(c.version?' v'+c.version:' (draft)')+' '+c.rule,()=>{
      const sub=surface(c.title);sub.body.append(el('p',c.ruleText||''),el('pre',c.body));
    }));
    history.append(citations);
    const refs=(entry.data.documents??[]).filter(d=>d.citations?.some(c=>c.id===doc.id));
    for(const d of refs)for(const c of d.citations.filter(c=>c.id===doc.id))history.append(action(d.title+' · '+(c.relation||'Cites')+' '+(c.rule||'')+' · v'+c.version+' · '+d.status,()=>openDocuments(api,d.section,d.id)));
  }
  if(selected)await edit(entry.data.documents?.find(d=>d.id===selected));else list();
}
