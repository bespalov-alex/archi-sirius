import {svg} from './svg.js';

// Node uses the diagram and excerpt helpers for exchange and layout checks.
// Only browser rendering needs the bundled Markdown parser and DOM sanitizer.
const markdownFragment=typeof document==='undefined'?null:(await import('./vendor/markdown.js')).markdownFragment;

// Use SVG text and rules so both the editor and image exports draw the same card.
export function documentCard(group,node,doc,fill,stroke,figure){
  const {x,y,width,height}=node;
  const clip='card-'+node.id;
  group.append(svg('rect',{x,y,width,height,rx:5,fill,stroke}),svg('clipPath',{id:clip},svg('rect',{x:x+1,y:y+1,width:Math.max(0,width-2),height:Math.max(0,height-2)})));
  const body=svg('g',{'clip-path':'url(#'+clip+')','pointer-events':'none',fill:'#19324f','font-size':12});
  group.append(body);
  function text(value,dx,dy,bold=false){
    const label=svg('text',{x:x+dx,y:y+dy,'font-weight':bold?650:400});
    label.textContent=value;body.append(label);
  }
  text(doc?.title??node.name,7,17,true);body.append(svg('path',{d:'M'+x+' '+(y+24)+'h'+width,stroke}));
  let dy=40;
  if(node.family==='erd'){
    for(const column of node.details?.attributes?.columns??[]){text([column.key,column.name,column.type].filter(Boolean).join('   '),7,dy,!!column.key);dy+=17}
  }else{
    const block=markdownBlocks(doc?.body).find(b=>b.id===node.details?.attributes?.blockId);
    drawMarkdown(body,block?.text??doc?.body??'',x+7,y+32,Math.max(1,width-14),y+height,figure);

  }
  return group;
}

export function markdownBlocks(body=''){
  const blocks=[];
  for(const match of (body??'').matchAll(/^<!-- block:([a-zA-Z0-9_-]+) -->[ \t]*\r?\n([\s\S]*?)(?=^<!-- block:|(?![\s\S]))/gm)){
    blocks.push({id:match[1],text:match[2],name:match[2].trim().split('\n')[0]?.slice(0,70)||match[1]});
  }
  return blocks;
}

// Parsing only on text changes keeps pan and drag operations independent of document length.
const fragments=new Map();
function drawMarkdown(group,source,x,top,width,bottom,figure){
  if(!fragments.has(source)){
    if(fragments.size>=32)fragments.delete(fragments.keys().next().value);
    fragments.set(source,markdownFragment(source));
  }
  let y=top;
  const measure=drawMarkdown.measure??=document.createElement('canvas').getContext('2d');
  function paragraph(element,left,available,size=12,prefix='',bold=false){
    let used=0,line=null;
    function newline(){line=null;used=0;y+=size+4}
    function add(value,style){
      const font=style.code?'monospace':'sans-serif';
      measure.font=(style.italic?'italic ':'')+(style.bold?'bold ':'')+size+'px '+font;
      for(let word of value.split(/(\s+)/u)){
        if(y>bottom)return;
        if(!word)continue;
        const space=/^\s+$/u.test(word);
        if(space){if(!used)continue;word=' '}
        const length=measure.measureText(word).width;
        if(used&&used+length>available){newline();if(space)continue}
        if(!line){line=svg('text',{x:left,y:y+size,'font-size':size,'xml:space':'preserve'});group.append(line)}
        const span=svg('tspan',{'font-weight':style.bold?700:400,'font-style':style.italic?'italic':'normal','font-family':font});
        if(style.decoration)span.setAttribute('text-decoration',style.decoration);
        if(style.link)span.setAttribute('fill','#305cab');
        if(style.highlight)group.insertBefore(svg('rect',{x:left+used,y,width:length,height:size+3,fill:'#ffeb81'}),line);
        span.textContent=word;line.append(span);used+=length;
      }
    }
    function inline(node,style){
      if(node.nodeType===3){add(node.textContent,style);return}
      if(node.nodeType!==1||['OL','UL'].includes(node.tagName))return;
      const tag=node.tagName;
      if(tag==='BR'){newline();return}
      if(tag==='IMG'){
        const image=figure?.(node.getAttribute('src')??'');
        if(!image){add(node.getAttribute('alt')||'▧',style);return}
        if(used)newline();
        const w=Math.min(image.width??available,available),h=w*(image.height??80)/(image.width??available);
        group.append(svg('image',{x:left,y,width:w,height:h,href:image.data}));y+=h;return;
      }
      if(tag==='INPUT'){add(node.checked?'☑ ':'☐ ',style);return}
      const next={bold:style.bold||['B','STRONG','TH'].includes(tag),italic:style.italic||['EM','I'].includes(tag),
        code:style.code||tag==='CODE',highlight:style.highlight||tag==='MARK',link:style.link||tag==='A',decoration:['S','DEL','STRIKE'].includes(tag)?'line-through':['U','A'].includes(tag)?'underline':style.decoration};
      for(const child of node.childNodes)inline(child,next);
    }
    if(prefix)add(prefix,{bold});
    inline(element,{bold});newline();
  }
  function visit(element,left,available){
    if(y>bottom||element.nodeType!==1)return;
    if(element.tagName==='TABLE'){
      for(const row of element.rows){
        if(y>bottom)break;
        const start=y,cellWidth=available/Math.max(row.cells.length,1);let end=start;
        Array.from(row.cells).forEach((cell,index)=>{
          y=start;paragraph(cell,left+cellWidth*index,Math.max(1,cellWidth-6),12,'',cell.tagName==='TH');end=Math.max(end,y);
        });y=end;group.append(svg('path',{d:'M'+left+' '+y+'h'+available,stroke:'#ced7df'}));y+=2;
      }
    }else if(['UL','OL'].includes(element.tagName)){
      [...element.children].forEach((li,index)=>{
        if(y>bottom)return;
        paragraph(li,left,available,12,element.tagName==='OL'?((Number(element.getAttribute('start')??1)+index)+'. '):'• ');
        for(const sub of li.children)if(['UL','OL'].includes(sub.tagName))visit(sub,left+12,available-12);
      });
    }else if(element.tagName==='HR'){
      group.append(svg('path',{d:'M'+left+' '+(y+4)+'h'+available,stroke:'currentColor'}));y+=10;
    }else if(element.tagName==='PRE'){
      for(const value of element.textContent.trimEnd().split('\n')){
        const code=document.createElement('code');code.textContent=value;paragraph(code,left,available);
      }
    }else if(element.tagName==='BLOCKQUOTE'){
      const start=y;for(const child of element.children)visit(child,left+8,available-8);
      group.append(svg('path',{d:'M'+left+' '+start+'V'+y,stroke:'#8494a4','stroke-width':2}));
    }else{
      const heading=/^H[1-6]$/.test(element.tagName);
      paragraph(element,left,available,heading?Math.max(13,20-Number(element.tagName[1])):12,'',heading);
    }
    y+=2;
  }
  for(const element of fragments.get(source).children)visit(element,x,width);
}
