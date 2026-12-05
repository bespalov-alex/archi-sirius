// Build an exchange document from model concepts and their view occurrences.
// Source XML supplies language alternatives, schema extensions and organization trees.
import {notation} from './notation.js';
import {isInventory,isAnnotation} from './model-operations.js';
import {exchangeStyle} from './interchange.js';

const ns='http://www.opengroup.org/xsd/archimate/3.0/';
const xsi='http://www.w3.org/2001/XMLSchema-instance';
const direct=(parent,name)=>Array.from(parent?.children??[]).filter(e=>e.localName===name);
const first=(parent,name)=>direct(parent,name)[0];
const integer=n=>String(Math.max(0,Math.round(n??0)));
const parse=xml=>new DOMParser().parseFromString(xml,'application/xml');
const serialize=doc=>new XMLSerializer().serializeToString(doc);
function identifier(prefix,key){
  return /^[A-Za-z_][\w.-]*$/.test(key??'')?key:prefix+'-'+Array.from(String(key??'')).map(c=>/[\w.-]/.test(c)?c:'_'+c.codePointAt(0).toString(16)+'_').join('');
}
function sourceXml(sheets,format){
  return sheets.find(s=>isInventory(s)&&s.details?.exchange?.format===format)?.details.exchange.sourceXml;
}
export function exchangeDocument(sheets,selection=null){
  const raw=sourceXml(sheets,'exchange');
  const doc=parse(raw||'<model xmlns="'+ns+'" xmlns:xsi="'+xsi+'"/>'),root=doc.documentElement;
  const make=name=>doc.createElementNS(root.namespaceURI,name);
  const originals=new Map(Array.from(doc.querySelectorAll('[identifier]'),e=>[e.getAttribute('identifier'),e]));
  const generated=new Map(),used=new Set();
  function idFor(key,hint,prefix){
    if(generated.has(key))return generated.get(key);
    let id=identifier(prefix,hint),i=2;
    const base=id;
    while(used.has(id))id=base+'-'+i++;
    used.add(id);generated.set(key,id);return id;
  }
  function object(tag,id){
    const old=originals.get(id);
    const e=old?.localName===tag?old.cloneNode(true):make(tag);
    e.setAttribute('identifier',id);return e;
  }
  function text(e,key,value,required=false){
    let node=first(e,key);
    if(!node&&(required||value)){node=make(key);const follow=key==='documentation'?Array.from(e.children).find(c=>!['name','label','documentation'].includes(c.localName)):e.firstElementChild;e.insertBefore(node,follow??null)}
    if(node && value!=null && node.textContent!==value)node.textContent=value;
  }
  const model=sheets[0],views=sheets.filter(s=>!isInventory(s)&&(!selection||s.id===selection));
  const included=selection?views:[...views,...sheets.filter(isInventory)];
  root.setAttribute('identifier',idFor('model',root.getAttribute('identifier')||model.modelId,'model'));
  text(root,'name',model.modelName,true);
  const elements=make('elements'),relationships=make('relationships'),diagrams=make('diagrams');
  const defs=first(root,'propertyDefinitions')?.cloneNode(true)??make('propertyDefinitions');
  const propDefs=new Map(direct(defs,'propertyDefinition').map(d=>[d.getAttribute('identifier'),d]));
  const semantic=new Map(),folders=[];
  function properties(e,item){
    const old=first(e,'properties');
    const list=make('properties');
    for(const {key,value} of item.details?.properties??[]){
      if(['accessType','modifier','isDirected'].includes(key)&&e.localName==='relationship'){
        e.setAttribute(key,value);continue;
      }
      let id=direct(old,'property').map(p=>p.getAttribute('propertyDefinitionRef'))
        .find(ref=>first(propDefs.get(ref),'name')?.textContent===key)??key;
      if(!propDefs.has(id))id=Array.from(propDefs).find(([,d])=>first(d,'name')?.textContent===key)?.[0]??id;
      if(!propDefs.has(id)){
        id=identifier('property','property-'+key);
        if(!propDefs.has(id)){
          const def=make('propertyDefinition');def.setAttribute('identifier',id);def.setAttribute('type','string');text(def,'name',key,true);defs.append(def);propDefs.set(id,def);
        }
      }
      const p=direct(old,'property').find(p=>p.getAttribute('propertyDefinitionRef')===id)?.cloneNode(true)??make('property');
      p.setAttribute('propertyDefinitionRef',id);text(p,'value',value,true);list.append(p);
    }
    if(list.children.length){if(old)old.replaceWith(list);else e.append(list)}else old?.remove();
  }
  const refsBySheet=new Map();
  for(const sheet of included){
    const refs=new Map();refsBySheet.set(sheet,refs);
    for(const n of sheet.nodes.filter(n=>notation(n.family)==='archimate'&&!isAnnotation(n))){
      const key='element/'+(n.concept||n.externalId||n.id),id=idFor(key,n.externalId||n.concept||n.id,'element');refs.set(n.id,id);
      if(semantic.has(id))continue;
      const e=object('element',id);e.setAttributeNS(xsi,'xsi:type',n.kind);text(e,'name',n.name,true);text(e,'documentation',n.documentation);properties(e,n);
      elements.append(e);semantic.set(id,e);folders.push([id,n.details?.folder]);
    }
    let pending=sheet.links;
    while(pending.length){
      const next=[];
      for(const l of pending){
        if(l.details?.exchange?.graphicalLine)continue;
        if(!refs.has(l.source)||!refs.has(l.target)){next.push(l);continue}
        const key='relationship/'+(l.externalId||l.id), id=idFor(key,l.externalId||l.id,'relationship');
        refs.set(l.id,id);if(semantic.has(id))continue;
        const e=object('relationship',id);e.setAttributeNS(xsi,'xsi:type',l.kind);e.setAttribute('source',refs.get(l.source));e.setAttribute('target',refs.get(l.target));
        text(e,'name',l.name);text(e,'documentation',l.documentation);properties(e,l);relationships.append(e);semantic.set(id,e);folders.push([id,l.details?.folder]);
      }
      if(next.length===pending.length)break;pending=next;
    }
  }
  for(const s of views){
    const id=idFor('view/'+s.id,s.externalId||s.id,'view'),v=object('view',id),refs=refsBySheet.get(s);
    v.setAttributeNS(xsi,'xsi:type','Diagram');text(v,'name',s.name,true);text(v,'documentation',s.documentation);
    for(const c of [...direct(v,'node'),...direct(v,'connection')])c.remove();
    folders.push([id,s.details?.folder,true]);
    const nodes=s.nodes.filter(n=>refs.has(n.id)||isAnnotation(n)),index=new Map(nodes.map(n=>[n.id,n]));
    const placed=new Map(),entities=new Map();
    const dx=-Math.min(0,...nodes.map(n=>n.x)),dy=-Math.min(0,...nodes.map(n=>n.y));
    function graphical(tag,item){
      const oid=idFor(s.id+'/'+item.id,item.details?.exchange?.id||'occ-'+item.id,tag),e=object(tag,oid);
      for(const key of ['node','sourceAttachment','bendpoint','targetAttachment'])for(const c of direct(e,key))c.remove();
      const style=exchangeStyle(item),old=first(e,'style');
      if(style){
        const fresh=doc.importNode(parse('<root xmlns="'+ns+'">'+style+'</root>').documentElement.firstElementChild,true);
        if(old){
          for(const attr of fresh.attributes)old.setAttribute(attr.name,attr.value);
          for(const part of fresh.children){const prior=first(old,part.localName),copy=part.cloneNode(true);
            if(prior && part.localName==='font' && Math.round(Number(prior.getAttribute('size')))===Number(copy.getAttribute('size')) && prior.hasAttribute('size'))copy.setAttribute('size',prior.getAttribute('size'));
            if(prior)prior.replaceWith(copy);else old.append(copy)}
        }else e.insertBefore(fresh,first(e,'viewRef')??null);
      }
      const label=item.details?.label??(isAnnotation(item)?item.name:null);
      if(label!=null)text(e,'label',label,isAnnotation(item));
      text(e,'documentation',item.details?.exchange?.documentation);
      placed.set(item.id,oid);entities.set(item.id,e);return e;
    }
    for(const n of nodes){
      const e=graphical('node',n),type=isAnnotation(n)?(n.kind==='Note'?'Label':'Container'):'Element';
      e.setAttributeNS(xsi,'xsi:type',type);if(type==='Element')e.setAttribute('elementRef',refs.get(n.id));
      for(const [k,val] of Object.entries({x:n.x+dx,y:n.y+dy,w:Math.max(1,n.width),h:Math.max(1,n.height)}))e.setAttribute(k,integer(val));
    }
    for(const n of nodes)(entities.get(n.parent)??v).append(entities.get(n.id));
    let pending=s.links;
    while(pending.length){
      const next=[];
      for(const l of pending){
        if(!placed.has(l.source)||!placed.has(l.target)){next.push(l);continue}
        const e=graphical('connection',l),rel=refs.get(l.id);
        e.setAttributeNS(xsi,'xsi:type',rel?'Relationship':'Line');
        if(rel)e.setAttribute('relationshipRef',rel);else e.removeAttribute('relationshipRef');
        e.setAttribute('source',placed.get(l.source));e.setAttribute('target',placed.get(l.target));
        function point(tag,p){const c=make(tag);c.setAttribute('x',integer(p.x+dx));c.setAttribute('y',integer(p.y+dy));e.append(c)}
        function attachment(end){
          const a=l.route?.[end],n=index.get(l[end]);if(!a||!n)return;
          const horizontal=['top','bottom'].includes(a.side);
          point(end+'Attachment',{x:n.x+n.width*(horizontal?a.ratio:Number(a.side==='right')),y:n.y+n.height*(horizontal?Number(a.side==='bottom'):a.ratio)});
        }
        attachment('source');for(const p of l.route?.points??[])point('bendpoint',p);attachment('target');v.append(e);
      }
      if(next.length===pending.length)break;pending=next;
    }
    diagrams.append(v);
  }
  const order=['name','documentation','properties','metadata','elements','relationships','organizations','propertyDefinitions','views'];
  function replace(name,el){
    const old=first(root,name);if(old){if(el?.children.length)old.replaceWith(el);else old.remove()}
    else if(el?.children.length)root.insertBefore(el,Array.from(root.children).find(c=>order.indexOf(c.localName)>order.indexOf(name))??null);
  }
  replace('elements',elements);replace('relationships',relationships);replace('propertyDefinitions',defs);
  const viewRoot=first(root,'views')?.cloneNode(true)??make('views'),previous=first(viewRoot,'diagrams');
  if(previous)previous.remove();if(diagrams.children.length)viewRoot.append(diagrams);replace('views',viewRoot);
  const live=new Set(Array.from(root.querySelectorAll('[identifier]'),e=>e.getAttribute('identifier')));
  for(const e of root.querySelectorAll('item[identifierRef],viewRef[ref]'))if(!live.has(e.getAttribute('identifierRef')??e.getAttribute('ref')))e.remove();
  for(const e of root.querySelectorAll('[conceptRef]'))if(!live.has(e.getAttribute('conceptRef')))e.removeAttribute('conceptRef');
  let org=first(root,'organizations');
  const pathFor=entry=>{
    const path=[];
    for(let p=entry.parentElement;p?.localName==='item';p=p.parentElement){
      const label=first(p,'label');if(label)path.unshift(label.textContent);
    }
    return path;
  };
  function folderAt(path,base){
    let branch=base;
    for(const part of path){
      let child=direct(branch,'item').find(e=>!e.hasAttribute('identifierRef')&&first(e,'label')?.textContent===part);
      if(!child){child=make('item');text(child,'label',part,true);branch.append(child)}
      branch=child;
    }
    return branch;
  }
  for(const [id,path,isView] of folders){
    if(!path)continue;
    const entry=Array.from(root.querySelectorAll('item[identifierRef]')).find(e=>e.getAttribute('identifierRef')===id);
    const previous=entry?pathFor(entry):[];
    const prefix=isView && previous[0]?.toLowerCase()==='views' ? previous.slice(0,1) : [];
    const next=[...prefix,...path];
    if(JSON.stringify(next)===JSON.stringify(previous))continue;
    org??=make('organizations');
    const branch=folderAt(next,entry?.closest('organizations')??org);
    const item=entry??make('item');item.setAttribute('identifierRef',id);branch.append(item);
  }
  if(!selection){
    for(const sheet of included)for(const folder of sheet.folders??[]){
      if(!['archimate','views'].includes(folder.section)||!folder.path?.length)continue;
      const path=folder.section==='views'?['Views',...folder.path]:folder.path;
      // Keep the original organization and position for existing folders, including empty ones.
      const present=Array.from(root.querySelectorAll('organizations item > label')).some(label=>
        JSON.stringify([...pathFor(label.parentElement),label.textContent])===JSON.stringify(path));
      if(!present){org??=make('organizations');folderAt(path,org)}
    }
  }
  if(org&&!org.parentElement)replace('organizations',org);
  return serialize(doc);
}

// Archi stores note bodies in content, nested bounds relative to their parent,
// and relationship occurrences beneath the source occurrence.
export function archiDocument(sheets){
  const model=parse(exchangeDocument(sheets)).documentElement,raw=sourceXml(sheets,'archi');
  const doc=parse(raw||'<archimate:model xmlns:archimate="http://www.archimatetool.com/archimate" xmlns:xsi="'+xsi+'" version="5.0.0"/>'),root=doc.documentElement;
  const old=new Map(Array.from(root.querySelectorAll('[id]'),e=>[e.getAttribute('id'),e]));
  const make=(tag,id,kind)=>{
    const node=old.get(id)?.localName===tag?old.get(id).cloneNode(true):doc.createElement(tag);
    node.setAttribute('id',id);node.setAttributeNS(xsi,'xsi:type','archimate:'+kind);
    return node;
  };
  for(const e of Array.from(root.querySelectorAll('folder > element')))e.remove();
  root.setAttribute('name',sheets[0].modelName);if(!root.hasAttribute('id'))root.setAttribute('id',model.getAttribute('identifier'));
  function folder(type){
    let f=direct(root,'folder').find(f=>f.getAttribute('type')===type);
    if(!f){f=doc.createElement('folder');f.setAttribute('name',type);f.setAttribute('type',type);f.setAttribute('id',identifier('folder',root.getAttribute('id')+'-folder-'+type));root.append(f)}return f;
  }
  const title=e=>first(e,'name')?.textContent??'',id=e=>e.getAttribute('identifier'),kind=e=>e.getAttributeNS(xsi,'type');
  const originalFolders=new Map();
  if(raw)for(const e of parse(raw).querySelectorAll('folder > element'))originalFolders.set(e.getAttribute('id'),e.parentElement.getAttribute('id'));
  const parent=(key,category)=>old.get(originalFolders.get(key))??folder(category);
  const families=new Map(sheets.flatMap(s=>s.nodes.map(n=>[n.externalId||identifier('element',n.concept||n.id),n.family])));
  const hexc=e=>e&&'#'+['r','g','b'].map(k=>Number(e.getAttribute(k)).toString(16).padStart(2,'0')).join('');
  for(const e of [...direct(first(model,'elements'),'element'),...direct(first(model,'relationships'),'relationship')]){
    const rel=e.localName==='relationship',n=make('element',id(e),kind(e)+(rel?'Relationship':''));n.setAttribute('name',title(e));
    if(rel)for(const k of ['source','target'])n.setAttribute(k,e.getAttribute(k));
    parent(id(e),rel?'relations':families.get(id(e))||'other').append(n);
  }
  for(const [i,v] of Array.from(model.querySelectorAll('diagrams > view')).entries()){
    const sheet=sheets.filter(s=>!isInventory(s))[i],view=make('element',id(v),'ArchimateDiagramModel');view.setAttribute('name',title(v));
    for(const n of direct(view,'child'))n.remove();
    const placed=new Map(),bounds=new Map();
    function draw(e,owner,px,py){
      const type=kind(e),n=make('child',id(e),type==='Label'?'Note':type==='Container'?'Group':'DiagramObject');
      for(const c of Array.from(n.children))if(['child','bounds','sourceConnection','content'].includes(c.localName))c.remove();
      const x=Number(e.getAttribute('x')),y=Number(e.getAttribute('y')),w=Number(e.getAttribute('w')),h=Number(e.getAttribute('h'));
      const b=doc.createElement('bounds');for(const [key,val] of Object.entries({x:x-px,y:y-py,width:w,height:h}))b.setAttribute(key,String(val));n.append(b);
      if(type==='Element')n.setAttribute('archimateElement',e.getAttribute('elementRef'));
      else if(type==='Label'){
        const item=sheet.nodes.find(item=>(item.details?.exchange?.id||'occ-'+item.id)===id(e));
        const body=doc.createElement('content');body.textContent=item?.details?.label??item?.name??first(e,'label')?.textContent??'';
        if(item?.name && item.name!==body.textContent)n.setAttribute('name',item.name);
        n.append(body);
      }else n.setAttribute('name',first(e,'label')?.textContent??'');
      const style=first(e,'style');for(const [attr,tag] of [['fillColor','fillColor'],['lineColor','lineColor']]){const c=hexc(first(style,tag));if(c)n.setAttribute(attr,c)}
      placed.set(id(e),n);bounds.set(id(e),{x:x+w/2,y:y+h/2});owner.append(n);
      for(const child of direct(e,'node'))draw(child,n,x,y);
    }
    for(const e of direct(v,'node'))draw(e,view,0,0);
    for(const e of direct(v,'connection')){
      const a=e.getAttribute('source'),b=e.getAttribute('target'),rel=e.getAttribute('relationshipRef');
      const n=make('sourceConnection',id(e),rel?'Connection':'DiagramModelConnection');
      n.setAttribute('source',a);n.setAttribute('target',b);if(rel)n.setAttribute('archimateRelationship',rel);
      const item=sheet.links.find(item=>(item.details?.exchange?.id||'occ-'+item.id)===id(e));
      const format=item?.details?.text;
      if(item){
        for(const f of direct(n,'feature'))if(['archiSiriusLabel','labelExpression'].includes(f.getAttribute('name')))f.remove();
        const feature=(key,value)=>{const f=doc.createElement('feature');f.setAttribute('name',key);f.setAttribute('value',value);n.append(f)};
        if(item.details?.label)feature('labelExpression',item.details.label);
        if(format?.position!=null || format?.placement){
          n.setAttribute('textPosition',String(Math.round(2*(format.position??.5))));
          feature('archiSiriusLabel',JSON.stringify(format));
        }else n.removeAttribute('textPosition');
      }
      for(const c of direct(n,'bendpoint'))c.remove();
      const start=bounds.get(a),end=bounds.get(b);
      if(start&&end)for(const p of direct(e,'bendpoint')){
        const x=Number(p.getAttribute('x')),y=Number(p.getAttribute('y')),c=doc.createElement('bendpoint');
        for(const [k,val] of Object.entries({startX:x-start.x,startY:y-start.y,endX:x-end.x,endY:y-end.y}))c.setAttribute(k,String(Math.round(val)));n.append(c);
      }
      (placed.get(a)??view).append(n);placed.set(id(e),n);
    }
    parent(id(v),'diagrams').append(view);
  }
  return serialize(doc);
}
