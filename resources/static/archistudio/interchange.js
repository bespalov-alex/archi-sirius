import {t} from './i18n.js';
import {isAnnotation,diagramOnlyIds} from './model-operations.js';
import { notation, tone } from './notation.js';
import { caption } from './diagram.js';

const xml = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const uid = () => crypto.randomUUID();
const arrows = { SynchronousMessage:'->', AsynchronousMessage:'->>', ReturnMessage:'-->', CreateMessage:'->', DestroyMessage:'->' };
const lineText = text => String(text).replace(/\r?\n/g,'\\n');

export function sequenceText(sheet) {
  const people = sheet.nodes.filter(n => ['Lifeline','SequenceActor'].includes(n.kind)).sort((a,b)=>a.x-b.x);
  const aliases = new Map(people.map((n,i)=>[n.id,'P'+(i+1)]));
  const lines = ['title '+lineText(sheet.name), ...people.map(n=>(n.kind==='SequenceActor'?'actor':'participant')+' "'+lineText(caption(n)).replace(/"/g,"'")+'" as '+aliases.get(n.id))];
  const participant = id => aliases.get(id) ?? aliases.get(sheet.nodes.find(n=>n.id===id)?.parent);
  const events=[];
  for(const [i,l] of sheet.links.filter(l=>arrows[l.kind]).entries()){
    const a=participant(l.source), b=participant(l.target);
    if(!a||!b)continue;
    const endpoint=id=>sheet.nodes.find(n=>n.id===id);
    const startHeight=n=>n.y+(n.kind==='Activation'?4:48);
    const y=Math.max(startHeight(endpoint(l.source)), startHeight(endpoint(l.target)))+(l.route?.messageOffset??(i*44+22));
    events.push([y,1,a+arrows[l.kind]+b+': '+lineText(caption(l))]);
  }
  for(const node of sheet.nodes){
    if(node.kind==='Activation' && aliases.has(node.parent)){
      events.push([node.y,0,'activate '+aliases.get(node.parent)],[node.y+node.height,2,'deactivate '+aliases.get(node.parent)]);
    }
    if(node.kind==='InteractionFrame'){
      const title=lineText(caption(node));
      events.push([node.y,-1,/^(alt|loop|opt|par|break|critical|group)\b/i.test(title)?title:'group '+title],[node.y+node.height,3,'end']);
    }
    if(node.kind==='SequenceNote' && people.length){
      const nearest=people.reduce((a,b)=>Math.abs(a.x-node.x)<Math.abs(b.x-node.x)?a:b);
      events.push([node.y,1,'note over '+aliases.get(nearest.id)+': '+lineText(caption(node))]);
    }
  }
  for(const [, ,line] of events.sort((a,b)=>a[0]-b[0]||a[1]-b[1]))lines.push(line);
  return lines.join('\n')+'\n';
}

export function readSequence(text, fallback) {
  const nodes=[], links=[], people=new Map();
  let name=fallback, tick=110;
  const active=new Map(), frames=[];
  const auxiliary=(kind,name,x,y,width,height,parent=null)=>{
    const id=uid(),node={id,concept:id,kind,family:'sequence',name,documentation:'',externalId:'',presentation:'',parent,x,y,width,height};
    nodes.push(node);return node;
  };
  const person=(alias,label=alias,kind='Lifeline')=>{
    if(people.has(alias)) return people.get(alias);
    const id=uid();
    const node={id,concept:id,kind,family:'sequence',name:label.replaceAll('\\n','\n'),documentation:'',externalId:'',presentation:'',
      parent:null,x:44+people.size*220,y:44,width:132,height:330};
    nodes.push(node); people.set(alias,node); return node;
  };
  for(const [i,raw] of text.replace(/^\uFEFF/,'').split(/\r?\n/).entries()) {
    const row=raw.trim();
    if(!row || row.startsWith('//') || row.startsWith('#')) continue;
    if(/^title\s+/i.test(row)) {name=row.slice(6).trim();continue}
    const decl=row.match(/^(participant|actor)\s+(?:"([^"]+)"|(.+?))(?:\s+as\s+(\S+))?$/i);
    if(decl){const label=decl[2]??decl[3];person(decl[4]??label,label,decl[1].toLowerCase()==='actor'?'SequenceActor':'Lifeline');continue}
    const action=row.match(/^(activate|deactivate)\s+(\S+)$/i);
    if(action){
      const p=person(action[2]);const stack=active.get(p.id)??[];
      if(action[1].toLowerCase()==='activate')stack.push(auxiliary('Activation','',p.x+55+stack.length*8,tick,22,44,p.id));
      else if(stack.length){const n=stack.pop();n.height=Math.max(22,tick-n.y)}
      active.set(p.id,stack);continue;
    }
    if(/^(alt|loop|opt|par|break|critical|group)\b/i.test(row)){
      frames.push(auxiliary('InteractionFrame',row,22,tick,Math.max(220,people.size*220),88));tick+=22;continue;
    }
    if(row==='end' && frames.length){const n=frames.pop();n.height=tick-n.y+22;tick+=22;continue}
    const note=row.match(/^note over ([^:]+):\s*(.*)$/i);
    if(note){auxiliary('SequenceNote',note[2],person(note[1].trim()).x,tick,154,66);tick+=66;continue}
    if(/^else\b/.test(row)&&frames.length){auxiliary('SequenceNote',row,44,tick,154,44);tick+=44;continue}
    const msg=row.match(/^(.+?)\s*(-->>|-->|->>|->|<<--|<--|<<-|<-)\s*([^:]+):\s*(.*)$/);
    if(!msg) throw new Error(t('sequence.unsupported.line', i+1));
    let a=person(msg[1].trim()), b=person(msg[3].trim());
    if(msg[2].startsWith('<')) [a,b]=[b,a];
    links.push({id:uid(),source:a.id,target:b.id,kind:msg[2].includes('--')?'ReturnMessage':msg[2].length===3?'AsynchronousMessage':'SynchronousMessage',
      name:msg[4].replaceAll('\\n','\n'),documentation:'',externalId:'',nested:false,route:{points:[],messageOffset:tick-92}});tick+=44;
  }
  for(const node of people.values())node.height=Math.max(330,tick-node.y+44);
  if(frames.length)throw new Error(t('the.file.contains.an.unclosed.fragment'));
  if(!nodes.length) throw new Error(t('the.file.contains.no.participants.or.messages'));
  return {format:'archi-sirius',version:1,sheets:[{id:uid(),modelId:uid(),modelName:name,name,documentation:'',externalId:'',readOnly:false,
    appearance:{mode:'classic',captions:true,grid:true,orthogonal:true,spacing:44,routing:'smooth'},nodes,links,folders:[]}]};
}

// The exchange schema represents opacity on colors and requires integral line widths.
export function exchangeStyle(item) {
  const line=item.details?.line??{}, fill=item.style?.fill;
  const font={...item.style,...item.details?.text};
  const fontStyle=['bold','italic','underline'].filter(k=>font[k]).join(' ');
  if (!fill && !line.color && line.width==null && line.opacity==null && !font.ink && !font.font && !font.size && !fontStyle) return '';
  const alpha=line.opacity==null?'':' a="'+Math.round(line.opacity*100)+'"';
  function color(tag,hex) {
    const rgb=hex?.match(/^#([a-f0-9]{2})([a-f0-9]{2})([a-f0-9]{2})$/i);
    return rgb?'<'+tag+['r','g','b'].map((key,i)=>' '+key+'="'+parseInt(rgb[i+1],16)+'"').join('')+alpha+'/>':'';
  }
  const fontTag=(font.ink||font.font||font.size||fontStyle||alpha)?'<font'+(font.font?' name="'+xml(font.font)+'"':'')+(font.size?' size="'+Math.max(1,Math.round(font.size*2)/2)+'"':'')+(fontStyle?' style="'+fontStyle+'"':'')+'>'+color('color',font.ink??(alpha?'#19324f':null))+'</font>':'';
  const defaults=item.family?tone(item.family,item.kind):[null,'#4c6481'];
  return '<style'+(line.width!=null?' lineWidth="'+Math.max(1,Math.round(line.width))+'"':'')+'>'+
    color('lineColor',line.color??(alpha?defaults[1]:null))+color('fillColor',fill??(alpha?defaults[0]:null))+fontTag+'</style>';
}
function drawioPaint(item) {
  const line=item.details?.line??{};
  return (line.color?';strokeColor='+line.color:'')+(line.width!=null?';strokeWidth='+line.width:'')+
    (line.opacity!=null?';opacity='+Math.round(line.opacity*100):'');
}

export function archimateXML(sheet) {
  if (sheet.archimateVersion && sheet.archimateVersion !== '3.2') throw new Error(t('choose.an.archimate.3.2.mapping.before.exporting'));
  const nodes=sheet.nodes.filter(n=>notation(n.family)==='archimate'||isAnnotation(n));
  const ids=new Map(nodes.map((n,i)=>[n.id,'v'+i]));
  const local=diagramOnlyIds(sheet), semantic=new Map(), concepts=new Map(), elements=[], relations=[], connections=[];
  for(const n of nodes.filter(n=>!local.has(n.id))){
    const key=n.concept||n.id;
    if(!concepts.has(key)){
      const id='e'+concepts.size;
      concepts.set(key,id);
      elements.push('<element identifier="'+id+'" xsi:type="'+xml(n.kind)+'"><name>'+xml(n.name)+'</name></element>');
    }
    semantic.set(n.id,concepts.get(key));
  }
  const relationships=new Map();
  let pending=sheet.links;
  while(pending.length){
    const unresolved=[];
    for(const l of pending){
      if(!ids.has(l.source)||!ids.has(l.target)){unresolved.push(l);continue}
      const id='c'+connections.length;
      let type='Line',ref='';
      if(!local.has(l.id)){
        const key=l.externalId||l.id;
        if(!relationships.has(key)){
          const rid='r'+relationships.size;
          relationships.set(key,rid);
          relations.push('<relationship identifier="'+rid+'" xsi:type="'+xml(l.kind)+'" source="'+semantic.get(l.source)+'" target="'+semantic.get(l.target)+'">'+(l.name?'<name>'+xml(l.name)+'</name>':'')+'</relationship>');
        }
        semantic.set(l.id,relationships.get(key));
        type='Relationship';ref=' relationshipRef="'+relationships.get(key)+'"';
      }
      ids.set(l.id,id);
      const label=l.details?.label || (type==='Line' && l.name);
      connections.push('<connection identifier="'+id+'" xsi:type="'+type+'"'+ref+' source="'+ids.get(l.source)+'" target="'+ids.get(l.target)+'">'+(label?'<label>'+xml(label)+'</label>':'')+exchangeStyle(l)+'</connection>');
    }
    if(unresolved.length===pending.length)break;
    pending=unresolved;
  }
  const left=Math.min(0,...nodes.map(n=>n.x)),top=Math.min(0,...nodes.map(n=>n.y));
  function draw(n){
    const type=isAnnotation(n)?(n.kind==='Note'?'Label':'Container'):'Element';
    const ref=type==='Element'?' elementRef="'+semantic.get(n.id)+'"':'';
    const label=isAnnotation(n)?(n.details?.label??n.name):n.details?.label;
    const children=nodes.filter(k=>k.parent===n.id).map(draw).join('');
    return '<node identifier="'+ids.get(n.id)+'" xsi:type="'+type+'"'+ref+' x="'+Math.round(n.x-left)+'" y="'+Math.round(n.y-top)+'" w="'+Math.round(n.width)+'" h="'+Math.round(n.height)+'">'+(label?'<label>'+xml(label)+'</label>':'')+exchangeStyle(n)+children+'</node>';
  }
  return '<model xmlns="http://www.opengroup.org/xsd/archimate/3.0/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" identifier="model"><name>'+xml(sheet.modelName)+'</name>'+
    (elements.length?'<elements>'+elements.join('')+'</elements>':'')+(relations.length?'<relationships>'+relations.join('')+'</relationships>':'')+
    '<views><diagrams><view identifier="view" xsi:type="Diagram"><name>'+xml(sheet.name)+'</name>'+nodes.filter(n=>!ids.has(n.parent)).map(draw).join('')+
    connections.join('')+'</view></diagrams></views></model>';
}

export function drawioXML(sheet) {
  const nodes=new Map(sheet.nodes.map(n=>[n.id,n]));
  const ids=new Map([...sheet.nodes,...sheet.links].map((n,i)=>[n.id,'c'+(i+2)]));
  const icons={BusinessActor:'actor',BusinessRole:'role',ApplicationComponent:'comp',BusinessObject:'passive',DataObject:'passive',
    SystemSoftware:'sysSw',CommunicationNetwork:'netw',CourseOfAction:'course',Assessment:'assess',Value:'amValue',Stakeholder:'role'};
  const layerIcons={Process:'proc',Function:'func',Service:'serv',Interaction:'interaction',Interface:'interface',Collaboration:'collab',Event:'event'};
  const shape=n=>notation(n.family)==='archimate'?'shape=mxgraph.archimate3.application;appType='+(icons[n.kind]??layerIcons[n.kind.replace(/^(Business|Application|Technology)/,'')]??n.kind[0].toLowerCase()+n.kind.slice(1))+';archiType=square':
    ({Lifeline:'shape=umlLifeline',SequenceActor:'shape=umlLifeline',InteractionFrame:'shape=umlFrame',Ellipse:'ellipse',Diamond:'rhombus',Cylinder:'shape=cylinder',Pool:'swimlane',Lane:'swimlane'}[n.kind]??(n.family==='event'?'ellipse':n.family==='gateway'?'rhombus':'rounded=1'));
  const direction=n=>n.details?.text?.orientation ? ';horizontal='+(n.details.text.orientation==='vertical'?'0':'1') : '';
  const vertices=sheet.nodes.map(n=>{
    const parent=nodes.get(n.parent);
    const raw=n.details?.properties?.find(p=>p.key==='drawio.style')?.value??shape(n);
    return '<mxCell id="'+ids.get(n.id)+'" studioKind="'+xml(n.kind)+'" value="'+xml(caption(n))+'" parent="'+(ids.get(n.parent)??'1')+'" vertex="1" style="'+xml(raw+';whiteSpace=wrap;fillColor='+(n.style?.fill??tone(n.family,n.kind)[0])+direction(n)+drawioPaint(n))+'"><mxGeometry as="geometry" x="'+(n.x-(parent?.x??0))+'" y="'+(n.y-(parent?.y??0))+'" width="'+n.width+'" height="'+n.height+'"/></mxCell>';
  });
  const edges=sheet.links.map(l=>'<mxCell id="'+ids.get(l.id)+'" value="'+xml(caption(l))+'" studioKind="'+xml(l.kind)+'" parent="1" edge="1" source="'+ids.get(l.source)+'" target="'+ids.get(l.target)+'" style="edgeStyle=orthogonalEdgeStyle;endArrow=block'+direction(l)+drawioPaint(l)+';"><mxGeometry as="geometry" relative="1"><Array as="points">'+(l.route?.points??[]).map(p=>'<mxPoint x="'+p.x+'" y="'+p.y+'"/>').join('')+'</Array></mxGeometry></mxCell>');
  return '<mxfile><diagram name="'+xml(sheet.name)+'"><mxGraphModel studioArchimateVersion="'+xml(sheet.archimateVersion??'3.2')+'"><root><mxCell id="0"/><mxCell id="1" parent="0"/>'+vertices.join('')+edges.join('')+'</root></mxGraphModel></diagram></mxfile>';
}
