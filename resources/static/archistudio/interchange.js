import {t} from './i18n.js';
import {isAnnotation,diagramOnlyIds} from './model-operations.js';
import { notation, tone } from './notation.js';
import {lifeline, message, participant, linkGeometry} from './geometry.js';
import { caption } from './diagram.js';

const xml = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
export {sequenceText,readSequence} from './sequence.js';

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
  const line=item.details?.line??{},font={...item.style,...item.details?.text};
  const flags=['bold','italic','underline','strike'].reduce((v,k,i)=>v+(font[k]?2**i:0),0);
  const pairs={strokeColor:line.color,strokeWidth:line.width,opacity:line.opacity==null?null:Math.round(line.opacity*100),
    dashed:line.pattern?Number(line.pattern!=='solid'):null,fontColor:font.ink,fontSize:font.size,fontFamily:font.font,
    fontStyle:flags||null,align:font.horizontal,verticalAlign:font.vertical,labelBackgroundColor:font.background??'none',labelWidth:font.placement?.width,
    labelPosition:['left','right'].includes(font.placement?.side)?font.placement.side:null,
    verticalLabelPosition:['top','bottom'].includes(font.placement?.side)?font.placement.side:null};
  return Object.entries(pairs).filter(([,value])=>value!=null).map(([name,value])=>';'+name+'='+String(value).replaceAll(';','')).join('');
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
  const heads={SequenceActor:'umlActor',SequenceRounded:'rectangle',SequenceBoundary:'umlBoundary',SequenceControl:'umlControl',SequenceEntity:'umlEntity',SequenceDatabase:'seqDatabase',SequenceQueue:'seqQueue',SequenceCollections:'seqCollections'};
  const sequenceShapes={InteractionFrame:'shape=umlFrame',SequenceGroup:'shape=umlFrame',SequenceBranch:'shape=line;dashed=1',SequenceDivider:'shape=line',SequenceLifetime:'shape=umlDestroy',SequenceNote:'shape=note',SequenceReference:'shape=umlFrame',SequenceBox:'rounded=0',Activation:'rounded=0'};
  const binding=item=>[['studioSequence',item.details?.sequence],['studioAttributes',item.details?.attributes]]
    .filter(([,value])=>value!=null).map(([name,value])=>' '+name+'="'+xml(JSON.stringify(value))+'"').join('');
  const lifelineStyle=n=>'shape=umlLifeline;perimeter=lifelinePerimeter;container=1;size=48;portConstraint=eastwest'+(n.details?.sequence?.bottom==='true'?';lifelineMirror=1':'')+(heads[n.kind]?';participant='+heads[n.kind]:'');
  const taskMarkers={Task:'abstract',UserTask:'user',ServiceTask:'service',ManualTask:'manual',SendTask:'send',ReceiveTask:'receive',BusinessRuleTask:'businessRule',ScriptTask:'script'};
  const placement=n=>n.details?.text?.placement;
  const placementAttr=n=>placement(n)?' studioLabelPlacement="'+xml(JSON.stringify(placement(n)))+'"':'';
  const offset=n=>placement(n)?.dx!=null || placement(n)?.dy!=null ? '<mxPoint as="offset" x="'+(placement(n).dx??0)+'" y="'+(placement(n).dy??0)+'"/>' : '';
  const bpmnShape=n=>taskMarkers[n.kind]?'shape=mxgraph.bpmn.task;taskMarker='+taskMarkers[n.kind]:n.kind==='TextAnnotation'?'shape=mxgraph.flowchart.annotation_2':null;
  const shape=n=>notation(n.family)==='archimate'?'shape=mxgraph.archimate3.application;appType='+(icons[n.kind]??layerIcons[n.kind.replace(/^(Business|Application|Technology)/,'')]??n.kind[0].toLowerCase()+n.kind.slice(1))+';archiType=square':
    lifeline(n)?lifelineStyle(n):sequenceShapes[n.kind]??({Ellipse:'ellipse',Diamond:'rhombus',Cylinder:'shape=cylinder',Pool:'swimlane',Lane:'swimlane'}[n.kind]??(n.family==='event'?'ellipse':n.family==='gateway'?'rhombus':'rounded=1'));
  const direction=n=>n.details?.text?.orientation ? ';horizontal='+(n.details.text.orientation==='vertical'?'0':'1') : '';
  const vertices=sheet.nodes.map(n=>{
    const parent=nodes.get(n.parent);
    const raw=n.details?.properties?.find(p=>p.key==='drawio.style')?.value??'';
    const stencil=bpmnShape(n);
    const style=stencil ? raw+';'+stencil : raw||shape(n);
    return '<mxCell id="'+ids.get(n.id)+'"'+binding(n)+placementAttr(n)+' studioKind="'+xml(n.kind)+'" value="'+xml(caption(n)).replaceAll('\n','&#10;')+'" parent="'+(ids.get(n.parent)??'1')+'" vertex="1" style="'+xml(style+';whiteSpace=wrap;fillColor='+(n.style?.fill??tone(n.family,n.kind)[0])+direction(n)+drawioPaint(n))+'"><mxGeometry as="geometry" x="'+(n.x-(parent?.x??0))+'" y="'+(n.y-(parent?.y??0))+'" width="'+n.width+'" height="'+n.height+'">'+offset(n)+'</mxGeometry></mxCell>';
  });
  let messageIndex=0;
  const edges=sheet.links.map(l=>{
    const from=nodes.get(l.source),to=nodes.get(l.target);
    let points=l.route?.points??[],style=l.details?.properties?.find(p=>p.key==='drawio.style')?.value??('edgeStyle=orthogonalEdgeStyle;endArrow='+(l.kind==='Association'?'none':'block'));
    if(message(l.kind)&&participant(from)&&participant(to)){
      const path=linkGeometry(l,from,to,false,0,messageIndex++,sheet.nodes).points;
      const start=path[0],end=path.at(-1),op=l.details?.sequence?.op??'';
      const head=/x/i.test(op)?'cross':/[<>]{2}/.test(op)||['AsynchronousMessage','ReturnMessage'].includes(l.kind)?'open':'block';
      style='edgeStyle=sequenceEdgeStyle;curved=0;rounded=0;endArrow='+head+
        ';dashed='+(l.kind==='ReturnMessage'||op.includes('--')?'1':'0')+
        ';startArrow='+(op.includes('<')&&op.includes('>')?head:'none')+
        ';exitPerimeter=0;entryPerimeter=0;exitX='+((start.x-from.x)/from.width)+';exitY='+((start.y-from.y)/from.height)+
        ';entryX='+((end.x-to.x)/to.width)+';entryY='+((end.y-to.y)/to.height);
      if(l.kind==='CreateMessage'||l.kind==='DestroyMessage')style+=';sequence'+(l.kind==='CreateMessage'?'Create':'Destroy')+'=1';
      points=path.slice(1,-1);
    }
    return '<mxCell id="'+ids.get(l.id)+'"'+binding(l)+placementAttr(l)+' value="'+xml(caption(l)).replaceAll('\n','&#10;')+'" studioKind="'+xml(l.kind)+'" parent="1" edge="1" source="'+ids.get(l.source)+'" target="'+ids.get(l.target)+'" style="'+xml(style+direction(l)+drawioPaint(l))+'"><mxGeometry as="geometry" relative="1" x="'+((l.details?.text?.position??.5)*2-1)+'">'+offset(l)+'<Array as="points">'+points.map(p=>'<mxPoint x="'+p.x+'" y="'+p.y+'"/>').join('')+'</Array></mxGeometry></mxCell>';
  });
  return '<mxfile><diagram name="'+xml(sheet.name)+'"><mxGraphModel'+binding(sheet)+' studioArchimateVersion="'+xml(sheet.archimateVersion??'3.2')+'"><root><mxCell id="0"/><mxCell id="1" parent="0"/>'+vertices.join('')+edges.join('')+'</root></mxGraphModel></diagram></mxfile>';
}
