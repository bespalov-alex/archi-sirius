import {svg} from './svg.js';

// Use SVG text and rules so both the editor and image exports draw the same card.
export function documentCard(group,node,doc,fill,stroke){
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
    for(const line of (doc?.body??'').split(/\r?\n/)){
      if(dy>height+14)break;
      if(/^\s*\|/.test(line)){
        const cells=line.trim().replace(/^\||\|$/g,'').split('|');
        if(cells.every(c=>/^\s*:?-{2,}:?\s*$/.test(c)))continue;
        cells.forEach((cell,i)=>text(cell.trim(),7+i*width/cells.length,dy));dy+=18;
      }else{
        const value=line.replace(/^#{1,6}\s+/,'').replace(/\*\*|__/g,'');
        const length=Math.max(1,Math.floor((width-14)/7));
        for(let start=0;start<Math.max(1,value.length)&&dy<height+14;start+=length){text(value.slice(start,start+length),7,dy,line.startsWith('#'));dy+=16}
      }
    }
  }
  return group;
}
