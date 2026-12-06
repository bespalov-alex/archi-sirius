// The text is the ordered interchange representation. Line bindings associate
// editable occurrences with statements without using repository-specific IDs.
import {t} from './i18n.js';
import {lifeline,message,timeBase} from './geometry.js';

export const participants={participant:'Lifeline',rparticipant:'SequenceRounded',actor:'SequenceActor',boundary:'SequenceBoundary',control:'SequenceControl',entity:'SequenceEntity',database:'SequenceDatabase',icon:'SequenceIcon',image:'SequenceIcon',materialdesignicons:'SequenceIcon',fontawesome6solid:'SequenceIcon',fontawesome6regular:'SequenceIcon',fontawesome6brands:'SequenceIcon'};
const fragment=/^(alt|opt|loop|par|break|critical|ref|seq|strict|neg|ignore|consider|assert|region|group|expandable[+-]?)(?=[\s#;:]|$)/i;
const directives=/^(autonumber|space|entryspacing|participantspacing|linear|parallel|bottomparticipants|autoactivation|activecolor|fontfamily|lifelinestyle|style|\w+style)\b/i;
const labelOf=o=>o.details?.label??o.name??'';
const meta=o=>o?.details?.sequence??{};
const uid=()=>crypto.randomUUID();
const escapeLine=s=>String(s??'').replace(/\r?\n/g,'\\n');
const rawName=s=>s.replace(/\\n/g,'\n');
const numeric=(s,fallback)=>Number.isFinite(parseFloat(s))?parseFloat(s):fallback;
const statementFor=k=>k==='SequenceQueue'?'icon':k==='SequenceCollections'?'materialdesignicons':Object.keys(participants).find(key=>participants[key]===k)??'participant';
const arrows={SynchronousMessage:'->',AsynchronousMessage:'->>',ReturnMessage:'-->',CreateMessage:'->*',DestroyMessage:'->'};
const plain=s=>rawName(s).replace(/<\/?(?:color|size|align|position|wordwrap|link)(?::[^>]+)?>/gi,'').replace(/(?<!\\)(\*\*|\/\/|\+\+|--|"")/g,'').replace(/\\([+*/"-])/g,'$1');
const colorNames={black:'000000',white:'ffffff',red:'ff0000',blue:'0000ff',green:'008000',lightgreen:'90ee90',lightblue:'add8e6',orange:'ffa500',yellow:'ffff00',salmon:'fa8072',pink:'ffc0cb',grey:'808080',gray:'808080',violet:'ee82ee'};
function color(s){
  if(!s)return null;
  const v=s.toLowerCase().replace(/^#/,'');
  if(colorNames[v])return '#'+colorNames[v];
  if(/^[a-f\d]{6}$/i.test(v))return '#'+v;
  if(/^[a-f\d]{3}$/i.test(v))return '#'+[...v].map(c=>c+c).join('');
  if(globalThis.CSS?.supports('color',v)){
    const ctx=document.createElement('canvas').getContext('2d');ctx.fillStyle=v;return ctx.fillStyle;
  }
  return null;
}
function paint(item,style='',rich=''){
  const colors=[...style.matchAll(/(?<!#)#(?!#)([\da-z]+)/gi)].map(m=>color(m[1])).filter(Boolean);
  if(colors.length && item.family)item.style={...item.style,fill:colors[0]};
  const width=style.match(/[;:]([\d.]+)/);
  if(colors.length||width||/dashed|dotted|solid/.test(style)){
    item.details.line={color:colors[item.family?1:0]??null,width:width?Math.min(12,Math.max(.5,+width[1])):null,pattern:style.match(/dashed|dotted|solid/)?.[0]??null};
  }
  const size=rich.match(/<size:(\d+)>/i),ink=rich.match(/<color:([^>]+)>/i);
  item.details.text={...item.details.text,...(size?{size:Math.max(8,Math.min(64,+size[1]))}:{}),...(ink?{ink:color(ink[1])}:{}),
    ...(rich.startsWith('**')?{bold:true}:{}),...(rich.startsWith('//')?{italic:true}:{}),...(rich.startsWith('""')?{font:'mono'}:{})};
}
function readMessage(row){
  // A style inside the arrow can contain colons. Consume the entire arrow
  // before splitting off the message body.
  const m=row.match(/^(.+?)(\(\d+(?:\.\d+)?\))?\s*((?:<{1,2}|x)?(?:-+(?:\[[^\]]*\]|#[\w]+(?::[\d.]+)?|:[\d.]+)?-*(?:>{1,2}|x)?|(?:#[\w]+(?::[\d.]+)?|\[[^\]]*\])-+))\s*(\(\d+(?:\.\d+)?\))?([*+]?)([^:]+?)\s*:\s*(.*)$/i);
  if(!m||!/[<>x]/i.test(m[3]))return null;
  return {a:m[1].trim(),b:m[6].trim(),op:m[3],lag:numeric((m[2]||m[4]||'').slice(1),0),mark:m[5],body:m[7],reverse:/^(<|x)/i.test(m[3])&&!m[3].includes('>')};
}
export function readSequence(source,fallback='Sequence diagram'){
  const nodes=[],links=[],people=new Map(),stack=[],activations=new Map(),owned=new Set(),styles=new Map(),lifelines=new Map(),activeColors=new Map();
  let tick=112,spacing=48,gap=224,line=0,titleLine=-1,name=fallback,number=null,auto=false,parallel=false,linear=false,bottom=false,font='',lastY=tick;
  const lines=source.replace(/^\uFEFF/,'').split(/\r\n|\n|\r/);
  function node(kind,label,x,y,width,height,more={},bind=true){
    const id=uid(),data={...more,baseName:label,baseKind:kind,baseY:String(y)};
    if(bind){data.line=String(line);owned.add(line)}
    const n={id,concept:id,kind,family:'sequence',name:label,documentation:'',externalId:'',presentation:'',parent:null,x,y,width,height,details:{sequence:data}};
    if(label.length>250){n.name=label.slice(0,250);n.details.label=label}
    if(font)n.details.text={font};nodes.push(n);return n;
  }
  function person(alias,kind='Lifeline',label=alias,bind=false,fields={}){
    alias=alias.trim();if(people.has(alias))return people.get(alias);
    const gate=alias==='['||alias===']';
    const n=node(gate?'SequenceGate':kind,gate?'':label,48+people.size*gap,40,gate?16:152,320,{alias,...fields},bind);
    people.set(alias,n);return n;
  }
  function step(amount=spacing){lastY=tick;if(!parallel)tick+=amount}
  function styled(item,token,style,rich){
    const named=style.match(/##([\w.-]+)/)?.[1];paint(item,[styles.get(token+'style'),styles.get(named),style].filter(Boolean).join(' '),rich);
  }
  function activation(alias,open,bind=true,style=''){
    const p=person(alias),list=activations.get(alias)??[];activations.set(alias,list);
    if(open){
      const n=node('Activation','',p.x+p.width/2-9+list.length*8,lastY,18,24,{alias,generated:bind?'':'auto',statement:'activate'},bind);
      n.parent=p.id;paint(n,style||activeColors.get(alias)||activeColors.get('')||'');list.push(n);
    }else if(list.length){
      const n=list.pop();n.height=Math.max(16,tick-n.y);if(bind && meta(n).generated!=='auto'){meta(n).end=String(line);owned.add(line)}
    }
  }
  for(line=0;line<lines.length;line++){
    const row=lines[line].trim();
    if(!row||row.startsWith('//')||row.startsWith('#')||/^@sequence$/i.test(row))continue;
    const token=row.match(/^[\w+-]+/)?.[0].toLowerCase()??'',rest=row.slice(token.length).trim();
    if(token==='title'){name=plain(rest);titleLine=line;continue}
    if(Object.hasOwn(participants,token)){
      const icon=['icon','image','materialdesignicons','fontawesome6solid','fontawesome6regular','fontawesome6brands'].includes(token);
      let decl=rest,extra='';
      if(icon){extra=decl.split(/\s+/,1)[0];decl=decl.slice(extra.length).trim()}
      decl=decl.replace(/^(?:#[\w]+(?::[\d.]+)?|:[\d.]+)\s+/,'');
      const m=decl.match(/^(?:"((?:\\.|[^"])*)"|(.+?))(?:\s+as\s+([^\s#;]+))?((?:\s*[#;].*)?)$/i);
      if(!m)throw new Error(t('sequence.unsupported.line',line+1));
      const raw=(m[1]??m[2]).trim(),alias=m[3]??raw;
      const kind=token==='icon'&&extra==='queue'?'SequenceQueue':token==='materialdesignicons'&&extra.toLowerCase()==='f0639'?'SequenceCollections':participants[token];
      const p=person(alias,kind,plain(raw),true,{statement:token,icon:extra});
      Object.assign(meta(p),{line:String(line),alias,statement:token,icon:extra,rich:raw,baseName:plain(raw),baseKind:kind});
      owned.add(line);p.kind=kind;p.name=plain(raw).slice(0,250);if(plain(raw).length>250)p.details.label=plain(raw);
      styled(p,'participant',m[4],raw);continue;
    }
    if(/^end$/i.test(row)){
      const group=stack.pop();if(!group)throw new Error(t('sequence.orphan',line+1,'end'));
      meta(group).end=String(line);owned.add(line);
      if(group.kind==='SequenceGroup'){
        const members=[...people.values()].slice(Number(meta(group).startIndex));
        if(members.length){group.x=members[0].x-20;group.width=members.at(-1).x+members.at(-1).width-group.x+20}
      }else{group.height=Math.max(52,tick-group.y);step(20)}continue;
    }
    const note=row.match(/^(note|rbox|abox|box|ref)\s+(over|left of|right of)\s+(.+?):\s*(.*)$/i);
    if(note){
      const [,what,where,spec,body]=note,names=spec.replace(/\s*[#;].*$/,'').split(',').map(s=>s.trim());
      const actors=names.map(n=>person(n));
      const left=Math.min(...actors.map(p=>p.x)),right=Math.max(...actors.map(p=>p.x+p.width));
      const width=Math.max(152,right-left),x=where==='left of'?left-width-12:where==='right of'?right+12:left;
      const n=node(what==='note'?'SequenceNote':what==='ref'?'SequenceReference':'SequenceBox',plain(body),x,tick,width,64,{statement:what,where,targets:names.join(','),rich:body});
      styled(n,what,spec.slice(names.join(',').length),body);step(80);continue;
    }
    if(token==='else'){
      if(!stack.length)throw new Error(t('sequence.orphan',line+1,'else'));
      node('SequenceBranch',plain(rest),stack.at(-1).x,tick,Math.max(224,people.size*gap),30,{statement:'else',rich:rest});step(38);continue;
    }
    if(fragment.test(row)||token==='participantgroup'||token==='frame'){
      const group=token==='participantgroup',start=group?8:tick;
      const label=row.slice(token.length).trim().replace(/^(?:[#;]\S*\s+)*/,'');
      const n=node(group?'SequenceGroup':'InteractionFrame',token==='group'||group||token==='frame'?plain(label):token+' '+plain(label),24,start,Math.max(224,people.size*gap),group?84:96,{statement:token,startIndex:String(people.size),rich:label});
      styled(n,token,row.slice(token.length),label);
      if(token!=='frame')stack.push(n);if(!group)step(32);continue;
    }
    const divider=row.match(/^==(.*?)==(.*)$/);
    if(divider){const n=node('SequenceDivider',plain(divider[1]),24,tick,Math.max(224,people.size*gap),28,{statement:'divider',rich:divider[1]});paint(n,divider[2]);step();continue}
    if(/^(activate|deactivate|deactivateafter)$/i.test(token)){
      const [alias,...options]=rest.split(/\s+/);
      if(token==='deactivateafter')step();
      activation(alias,token==='activate',true,options.join(' '));continue;
    }
    if(/^(create|destroy|destroyafter|destroysilent)$/.test(token)){
      const alias=rest.split(/\s+/)[0],p=person(alias);
      if(token==='create')p.y=tick;
      else meta(p).destroyAt=String(tick+(token==='destroyafter'?spacing:0));
      node('SequenceLifetime',token,p.x+p.width/2-10,tick,20,20,{statement:token,alias});
      if(token!=='destroysilent')step();continue;
    }
    if(directives.test(row)){
      const args=rest.split(/\s+/);
      switch(token){
        case 'space':tick=Math.max(92,tick+numeric(rest,1)*spacing);break;
        case 'entryspacing':spacing=Math.max(8,48*numeric(rest,1));break;
        case 'participantspacing':gap=Math.max(176,168+numeric(rest,56));break;
        case 'parallel':parallel=!/^off$/i.test(rest);break;
        case 'linear':linear=!/^off$/i.test(rest);break;
        case 'autonumber':number=rest==='off'?null:numeric(rest,1);break;
        case 'autoactivation':auto=rest==='on';break;
        case 'fontfamily':font=rest;break;
        case 'bottomparticipants':bottom=rest!=='off';break;
        case 'style':{const m=rest.match(/^([^#;\s]+)\s*(.*)$/);if(m)styles.set(m[1],m[2]);break}
        case 'lifelinestyle':case 'activecolor':{
          const hasName=!/^[#;]/.test(rest);(token==='activecolor'?activeColors:lifelines).set(hasName?args[0]:'',hasName?args.slice(1).join(' '):rest);break
        }
        default:styles.set(token,rest);
      }
      continue;
    }
    const msg=readMessage(row);
    if(!msg)throw new Error(t('sequence.unsupported.line',line+1));
    const a=person(msg.a),b=person(msg.b),[from,to]=msg.reverse?[b,a]:[a,b];
    const clean=msg.op.replace(/\[[^\]]*\]|#[\w]+(?::[\d.]+)?|:[\d.]+/g,'');
    const kind=msg.mark==='*'?'CreateMessage':clean.includes('--')?'ReturnMessage':/[<>]{2}/.test(clean)?'AsynchronousMessage':'SynchronousMessage';
    if(msg.mark==='*')to.y=Math.max(40,tick-40);
    const id=uid(),messageName=plain(msg.body),offset=tick-timeBase(from,to);
    const data={line:String(line),op:msg.op,statement:'message',rich:msg.body,baseName:messageName,baseKind:kind,from:meta(from).alias,to:meta(to).alias,reverse:String(msg.reverse),lag:String(msg.lag),mark:msg.mark,baseY:String(tick),baseOffset:String(offset)};
    if(number!=null)data.number=String(number++);
    const l={id,source:from.id,target:to.id,kind,name:messageName,documentation:'',externalId:id,nested:false,details:{sequence:data},route:{points:[],messageOffset:offset,free:true}};
    styled(l,'message',msg.op.replace(/x$/i,''),msg.body);links.push(l);owned.add(line);lastY=tick;
    if(auto||msg.mark==='+')activation(auto&&kind==='ReturnMessage'?meta(from).alias:meta(to).alias,kind!=='ReturnMessage',false);
    step(linear?Math.max(20,Math.abs(from.x-to.x)*.16):spacing);
  }
  if(stack.length)throw new Error(t('sequence.unclosed',+meta(stack.at(-1)).line+1));
  const extent=Math.max(tick,lastY,...links.map(l=>Number(meta(l).baseY)+Number(meta(l).lag)*spacing))+64;
  for(const p of people.values()){
    p.height=Math.max(48,Number(meta(p).destroyAt??extent)-p.y);
    if(bottom)meta(p).bottom='true';
    const style=lifelines.get(meta(p).alias)??lifelines.get('');if(style)meta(p).lifelineStyle=style;
  }
  for(const f of nodes.filter(n=>['SequenceBranch','SequenceDivider','InteractionFrame'].includes(n.kind)))f.width=Math.max(232,people.size*gap);
  return {format:'archi-sirius',version:1,sheets:[{id:uid(),modelId:uid(),archimateVersion:"3.2",name,modelName:name,nodes,links,folders:[],documentation:'',externalId:'',readOnly:false,
    appearance:{mode:'classic',captions:true,grid:true,orthogonal:true,spacing:44,routing:'smooth'},
    details:{sequence:{source,baseName:name,titleLine:String(titleLine),owned:[...owned].join(',')}}}]};
}

export const snippets=[
  'participant "New participant" as P','actor User','database DB','boundary API','control Controller','entity Record','rparticipant Client','icon queue Queue',
  'P->DB:request','DB-->>P:result','P->(2)DB:delayed','[->P:incoming','P-xDB:failure','create DB','destroy DB','activate P\nP->DB:call\ndeactivate P',
  'alt condition\nP->DB:read\nelse alternative\nP->DB:write\nend','loop condition\nP->P:repeat\nend','par branch\nP->DB:read\nelse branch\nDB->P:notify\nend','expandable+ details\nP->DB:request\nend',
  'note over P,DB:note','note left of P:note','rbox over P:box','abox over P:box','ref over P,DB:interaction','==stage==','participantgroup Team\nparticipant Worker\nend',
  'autonumber 1','autoactivation on','fontfamily mono','space 2','participantspacing equal','entryspacing 1','lifelinestyle #gray;2;dashed','bottomparticipants','linear','parallel','frame Interaction','style warning #yellow #red;2;dashed'
];

export function sequenceText(sheet){
  const binding=meta(sheet),hasSource=typeof binding.source==='string';
  const source=binding.source??'',eol=source.match(/\r\n|\n|\r/)?.[0]??'\n';
  const rows=hasSource?source.split(/\r\n|\n|\r/):[];
  const owned=new Set((binding.owned??'').split(',').filter(Boolean).map(Number)),keep=new Map(),add=[];
  const people=sheet.nodes.filter(lifeline).sort((a,b)=>a.x-b.x);
  const aliases=new Map(),taken=new Set();
  for(const n of people){
    let alias=meta(n).alias;
    if(!alias||taken.has(alias)){let i=aliases.size+1;while(taken.has('P'+i))i++;alias='P'+i}
    taken.add(alias);aliases.set(n.id,alias);
  }
  const index=new Map(sheet.nodes.map(n=>[n.id,n]));
  const participant=id=>aliases.get(id)??aliases.get(index.get(id)?.parent);
  const times=[];
  for(const n of [...sheet.nodes,...sheet.links]){
    const m=meta(n);
    if(m.line!=null&&m.baseY!=null&&!lifeline(n))times.push({line:Number(m.line),y:Number(m.baseY)});
  }
  times.sort((a,b)=>a.y-b.y||a.line-b.line);
  function put(line,value,y,rank=1){
    if(line!=null && !keep.has(+line)){keep.set(+line,value??rows[line]);return}
    if(value==null)return;
    const place=times.find(t=>t.y>y)?.line??rows.length;
    add.push({place,value,y,rank});
  }
  const lineFor=(m)=>hasSource?m.line:null;
  function event(o,value,y){
    const m=meta(o),line=lineFor(m);
    if(line!=null && m.baseY!=null && Math.abs(y-Number(m.baseY))>1 && times.some(t=>t.line!==+line&&t.y>Math.min(y,+m.baseY)&&t.y<Math.max(y,+m.baseY))){
      put(null,value??rows[line],y);
    }else put(line,value,y);
  }
  if(binding.titleLine!=null && +binding.titleLine>=0){if(sheet.name!==binding.baseName)keep.set(+binding.titleLine,'title '+escapeLine(sheet.name))}
  else if(!hasSource||sheet.name!==binding.baseName)add.push({place:0,value:'title '+escapeLine(sheet.name),y:-Infinity,rank:-1});
  for(const p of people){
    const m=meta(p),alias=aliases.get(p.id),name=labelOf(p);
    if(p.kind==='SequenceGate')continue;
    if(hasSource && m.line==null && m.alias===alias && m.baseName===name && p.kind===m.baseKind)continue;
    const token=m.statement && p.kind===m.baseKind?m.statement:statementFor(p.kind);
    const glyph=p.kind==='SequenceQueue'?'queue':p.kind==='SequenceCollections'?'F0639':p.kind==='SequenceIcon'?m.icon||'server':'';
    let value=token+' '+(glyph?glyph+' ':'')+'"'+escapeLine(name).replaceAll('"','\\"')+'" as '+alias;
    if(lineFor(m)!=null && name!==m.baseName && p.kind===m.baseKind && alias===m.alias && m.rich){
      const original=rows[m.line],at=original.indexOf(m.rich,token.length);
      if(at>=0 && /\s+as\s+/i.test(original))value=original.slice(0,at)+escapeLine(name).replaceAll('"','\\"')+original.slice(at+m.rich.length);
    }
    if(lineFor(m)!=null)put(m.line,name===m.baseName&&p.kind===m.baseKind&&alias===m.alias?null:value,-Infinity);
    else add.push({place:hasSource?(times[0]?.line??rows.length):0,value,y:-1e9,rank:0});
  }
  for(const n of sheet.nodes.filter(n=>n.family==='sequence'&&!lifeline(n))){
    const m=meta(n);if(m.generated==='auto')continue;
    const name=labelOf(n),unchanged=name===m.baseName&&n.kind===m.baseKind;
    let stmt=m.statement,targets=m.targets;
    const nearest=people.filter(p=>p.kind!=='SequenceGate').sort((a,b)=>Math.abs(a.x-n.x)-Math.abs(b.x-n.x))[0];
    const alias=participant(n.parent)??m.alias??aliases.get(nearest?.id)??'P1';
    let value;
    if(n.kind==='Activation'){value='activate '+alias;if(m.end!=null)put(m.end,null,n.y+n.height,2);else if(lineFor(m)==null)put(null,'deactivate '+alias,n.y+n.height,2)}
    else if(n.kind==='InteractionFrame'||n.kind==='SequenceGroup'){
      stmt=stmt??(n.kind==='SequenceGroup'?'participantgroup':fragment.exec(name)?.[1]??'group');
      value=name.startsWith(stmt+' ')?escapeLine(name):stmt+' '+escapeLine(name);
      if(stmt!=='frame')put(hasSource?m.end:null,'end',n.y+n.height,3);
    }else if(n.kind==='SequenceBranch')value='else '+escapeLine(name);
    else if(n.kind==='SequenceDivider')value='=='+escapeLine(name)+'==';
    else if(n.kind==='SequenceLifetime')value=(stmt??'destroy')+' '+alias;
    else {
      const token=n.kind==='SequenceReference'?'ref':n.kind==='SequenceBox'?(stmt??'box'):'note';
      value=token+' '+(m.where??'over')+' '+(targets??alias)+': '+escapeLine(name);
    }
    event(n,lineFor(m)!=null&&unchanged?null:value,n.y);
  }
  for(const [i,l] of sheet.links.filter(l=>message(l.kind)).entries()){
    const a=participant(l.source),b=participant(l.target);
    if(!a||!b)continue;
    const from=index.get(l.source),to=index.get(l.target),m=meta(l),name=labelOf(l);
    const y=timeBase(from,to)+(l.route?.messageOffset??(i*44+22));
    const preserved=m.baseKind===l.kind&&!!m.op,rev=preserved&&m.reverse==='true',op=preserved?m.op:arrows[l.kind];
    let value=(rev?b:a)+op+(preserved&&+m.lag?'('+m.lag+')':'')+(preserved?m.mark??'':'')+(rev?a:b)+': '+escapeLine(name);
    if(l.kind==='DestroyMessage')value+=eol+'destroy '+b;
    if(lineFor(m)!=null&&preserved&&m.from===a&&m.to===b){
      if(name===m.baseName)value=null;
      else{const original=rows[m.line];value=original.slice(0,original.length-(m.rich??'').length)+escapeLine(name)}
    }
    event(l,value,y);
  }
  add.sort((a,b)=>a.place-b.place||a.y-b.y||a.rank-b.rank);
  const out=[];
  let next=0;
  for(let i=0;i<=rows.length;i++){
    while(next<add.length&&add[next].place===i)out.push(add[next++].value);
    if(i<rows.length&&(keep.has(i)||!owned.has(i)))out.push(keep.get(i)??rows[i]);
  }
  return out.join(eol)+(hasSource?'':eol);
}

// Rebind stable occurrences when applying edits made in the source window.
// Cross-notation objects and their surviving endpoints retain their identity.
export function applySequence(sheet,text){
  if(text===sequenceText(sheet))return sheet;
  const incoming=readSequence(text,sheet.name).sheets[0],previous=[...sheet.nodes,...sheet.links].filter(o=>o.family==='sequence'||message(o.kind));
  const ids=new Map(),used=new Set(),mapping=new Map();
  const nativePeople=sheet.nodes.filter(lifeline).sort((a,b)=>a.x-b.x);
  const replacements=[...incoming.nodes,...incoming.links];
  for(const o of replacements){
    const m=meta(o);
    const possible=previous.filter(p=>!used.has(p.id)&&p.kind===o.kind);
    const same=possible.find(p=>lifeline(o)&&meta(p).alias===m.alias)??possible.find(p=>meta(p).baseName===m.baseName && meta(p).statement===m.statement)??possible.find(p=>m.line!=null&&meta(p).line===m.line)??possible.find(p=>labelOf(p)===labelOf(o)&&(!o.source||(ids.get(o.source)===p.source&&ids.get(o.target)===p.target)));
    const nativeIndex=/^P([1-9]\d*)$/.exec(m.alias??'');
    const native=lifeline(o)&&nativeIndex?nativePeople[Number(nativeIndex[1])-1]:null;
    const match=same??(native&&!used.has(native.id)&&!meta(native).alias?native:null);
    if(!match)continue;
    used.add(match.id);ids.set(o.id,match.id);mapping.set(o,match);
  }
  for(const o of replacements){
    const old=mapping.get(o);if(old){o.id=old.id;o.externalId=old.externalId;o.documentation=old.documentation;if(o.family)o.concept=old.concept;
      o.details={...old.details,...o.details,properties:old.details?.properties,folder:old.details?.folder};
      if(o.details.label!=null && old.details?.label!=null && o.details.label===old.details.label && meta(o).baseName!==meta(old).baseName)delete o.details.label;
    }
    for(const prop of ['parent','source','target'])if(ids.has(o[prop]))o[prop]=ids.get(o[prop]);
  }
  const removed=new Set(previous.filter(o=>!used.has(o.id)).map(o=>o.id));
  const otherLinks=sheet.links.filter(o=>!message(o.kind));
  if(otherLinks.some(l=>removed.has(l.source)||removed.has(l.target))||sheet.nodes.some(n=>n.family!=='sequence'&&removed.has(n.parent)))throw new Error(t('sequence.external.references'));
  return {...sheet,name:incoming.name,details:{...sheet.details,sequence:incoming.details.sequence},nodes:[...sheet.nodes.filter(n=>n.family!=='sequence'),...incoming.nodes],links:[...otherLinks,...incoming.links]};
}
