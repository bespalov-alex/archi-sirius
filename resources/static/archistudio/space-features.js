import {t} from './i18n.js';
import {el,field,control,action,bar,surface} from './library-ui.js';
import {drawing,bounds} from './diagram.js';
import {svg,title} from './notation.js';

export function entityFields(node,commit){
  const root=el('fieldset');root.append(el('legend',t('space.columns')));
  let rows=structuredClone(node.details?.attributes?.columns??[]);
  const write=()=>commit({columns:structuredClone(rows)});
  function refresh(){
    root.querySelectorAll('.entity-column').forEach(e=>e.remove());
    for(const r of rows){
      const name=control(t('name'),r.name),type=control(t('space.datatype'),r.type);
      const key=control(t('space.key'),r.key??'',['','PK','FK','PK/FK','UNIQUE']);
      name.onchange=()=>{r.name=name.value;write()};type.onchange=()=>{r.type=type.value;write()};
      key.onchange=()=>{r.key=key.value;write()};
      const row=bar(name,type,key,action(t('delete'),()=>{rows=rows.filter(x=>x.id!==r.id);write();refresh()}));
      row.classList.add('entity-column');root.append(row);
    }
  }
  root.append(action(t('space.add.column'),()=>{rows.push({id:crypto.randomUUID(),name:t('space.column'),type:'',key:''});write();refresh()}));refresh();return root;
}
export function cardinalities(link,save){
  const row=el('fieldset');row.append(el('legend',t('space.cardinality')));
  for(const side of ['source','target']){
    const item=control(t('space.'+side),link.details?.attributes?.[side]??'1',['0..1','1','0..*','1..*']);
    item.onchange=()=>save({[side]:item.value});row.append(field(t('space.'+side),item));
  }
  return row;
}

const key=n=>n.family?(n.concept||n.externalId||n.id):(n.externalId||n.id);
export function references(sheets,docs,ids,depth){
  const edges=new Map(),nodes=new Map(),uses=new Map();
  for(const sheet of sheets){
    const all=new Map([...sheet.nodes,...sheet.links].map(n=>[n.id,n]));
    for(const item of all.values()){
      const id=key(item);
      if(!nodes.has(id))nodes.set(id,item);
      if(sheet.externalId!=='archi-sirius:inventory'){
        if(!uses.has(id))uses.set(id,[]);
        uses.get(id).push({sheet,item});
      }
      if(!item.family&&all.has(item.source)&&all.has(item.target))
        edges.set(id,{id,item,from:key(all.get(item.source)),to:key(all.get(item.target)),owner:sheet.modelName});
    }
  }
  const visited=new Set(ids),found=new Map();let frontier=new Set(ids);
  for(let distance=1;distance<=depth&&frontier.size;distance++){
    const next=new Set();
    for(const e of edges.values()){
      if(![e.id,e.from,e.to].some(id=>frontier.has(id)))continue;
      if(!found.has(e.id))found.set(e.id,{...e,distance});
      for(const id of [e.from,e.to,e.id])if(!visited.has(id)){visited.add(id);next.add(id)}
    }
    frontier=next;
  }
  const mentions=new Map();
  for(const doc of docs){
    const refs=new Set([...(doc.views??[]).map(v=>v.id),...(doc.scopeViews??[]),...(doc.scopeObjects??[]).map(v=>v.slice(v.indexOf('/')+1))]);
    for(const match of (doc.body??'').matchAll(/archisirius:\/\/(?:node|canvas|document|file)\/([^\s)#]+)/g))refs.add(match[1]);
    for(const c of doc.citations??[])if(c.id)refs.add(c.id);
    for(const id of refs){if(!mentions.has(id))mentions.set(id,[]);mentions.get(id).push(doc)}
  }
  return {edges:[...found.values()],allEdges:edges,nodes,uses,mentions};
}

export function analysisScene(result,selection){
  const ids=new Set([...selection,...result.edges.map(e=>e.id)]),pending=[...ids],links=[];
  while(pending.length){
    const id=pending.pop(),edge=result.allEdges.get(id);
    if(!edge)continue;
    links.push({...edge.item,id,source:edge.from,target:edge.to,route:null});
    for(const endpoint of [edge.from,edge.to])if(!ids.has(endpoint)){ids.add(endpoint);pending.push(endpoint)}
  }
  const nodes=[...ids].filter(id=>result.nodes.get(id)?.family).map((id,i)=>({
    ...result.nodes.get(id),id,parent:null,x:i%4*200,y:Math.floor(i/4)*120,width:150,height:70
  }));
  return {nodes,links,appearance:{captions:true,mode:'classic',routing:'straight'}};
}

export function analysisPanel(context){
  const panel=el('section',null,{class:'space-analysis'}),head=el('header'),depth=control(t('space.depth'),'1');
  depth.type='number';depth.min='1';depth.max='100';const body=el('div');let result;
  function refresh(){
    const c=context();result=references(c.sheets,c.docs,c.ids,Math.min(100,Math.max(1,Number(depth.value)||1)));
    body.replaceChildren();
    const table=el('table'),header=table.createTHead().insertRow();for(const k of ['name','space.type','space.source','space.target','space.depth','space.space','space.canvases','space.documents'])header.append(el('th',t(k)));
    const rows=table.createTBody();
    const add=(id,label,type,from='',to='',distance='',owner='')=>{
      const row=rows.insertRow();for(const value of [label,type,from,to,distance,owner])row.insertCell().textContent=value;
      const views=row.insertCell(),docs=row.insertCell();
      for(const {sheet,item} of result.uses.get(id)??[])views.append(action(sheet.name,()=>c.goto(sheet,item)));
      for(const doc of result.mentions.get(id)??[])docs.append(action(doc.title,()=>c.openDoc(doc)));
    };
    for(const id of c.ids){const n=result.nodes.get(id);if(!result.edges.some(e=>e.id===id))add(id,n?.name??id,title(n?.kind))}
    for(const e of result.edges)add(e.id,e.item.name||title(e.item.kind),title(e.item.kind),result.nodes.get(e.from)?.name,result.nodes.get(e.to)?.name,e.distance,e.owner);
    const included=new Set([...c.ids,...result.edges.map(e=>e.id)]);
    for(const id of new Set(result.edges.flatMap(e=>[e.from,e.to]))){
      if(included.has(id))continue;
      const n=result.nodes.get(id);if(n)add(id,n.name||title(n.kind),title(n.kind));
    }
    body.append(table);
  }
  const preview=()=>{
    const scene=analysisScene(result,context().ids),frame=bounds(scene.nodes);
    const plot=svg('svg',{viewBox:[frame.x-20,frame.y-20,Math.max(120,frame.width+40),Math.max(100,frame.height+40)].join(' '),width:'100%'});plot.append(drawing(scene));surface(t('space.analysis.view')).body.append(plot);
  };
  depth.oninput=refresh;head.append(el('strong',t('space.references')),action(t('close'),()=>panel.remove()));panel.append(head,bar(field(t('space.depth'),depth),action(t('space.analysis.view'),preview)),body);document.body.append(panel);
  head.onpointerdown=e=>{if(e.target.closest('button'))return;const rect=panel.getBoundingClientRect();head.setPointerCapture(e.pointerId);head.onpointermove=m=>{panel.style.left=rect.left+m.clientX-e.clientX+'px';panel.style.top=rect.top+m.clientY-e.clientY+'px'};head.onpointerup=head.onpointercancel=()=>head.onpointermove=null};
  refresh();return ()=>{if(panel.isConnected)refresh();return panel.isConnected};
}
