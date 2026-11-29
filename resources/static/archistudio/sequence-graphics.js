import {svg} from './svg.js';

let atlas,loading;
export async function loadSequenceIcons(){
  if(atlas)return atlas;
  loading??=fetch(new URL('./vendor/sequence-icons.json',import.meta.url)).then(r=>{if(!r.ok)throw Error(r.statusText);return r.json()}).then(a=>{atlas=a;document.dispatchEvent(new Event('sequenceicons'));return atlas}).catch(()=>{loading=null});
  return loading;
}
const aliases={browser:'web',ai:'brain',balancer:'scale-balance',boundary:'vector-line',client:'monitor',control:'cog',datalake:'database',email:'email-outline',entity:'circle-outline',gateway:'router-network',identity:'account-key',lambda:'lambda',queue:'tray-full',server:'server',topic:'broadcast',storage:'harddisk',user:'account',usergroup:'account-group',worker:'account-hard-hat',kubernetes:'kubernetes',service:'application',globe:'earth'};
export function sequenceGlyph(n,fallback){
  const m=n.details?.sequence??{},icon=m.icon||'server';
  if(m.statement==='image' && /^data:image\/(png|jpeg|gif|webp);base64,/i.test(icon))return svg('svg',{viewBox:'0 0 24 24'},svg('image',{width:24,height:24,href:icon}));
  if(!atlas){loadSequenceIcons();return fallback}
  let code=icon.toLowerCase(),group=m.statement;
  if(group==='icon'||!group){code=atlas.names[aliases[code]??code];group='materialdesignicons'}
  if(group==='materialdesignicons'&&code?.length===4)code='f0'+code.slice(1);
  const data=atlas[group]?.[code];
  if(!data)return fallback;
  return svg('svg',{viewBox:'0 0 '+data[0]+' '+data[1]},...([data[2]].flat().map(d=>svg('path',{d,fill:'#253a58'}))));
}

// Only SVG text and an allow-list of styling attributes are constructed.
export function richRuns(text){
  const parts=String(text).split(/(\\[+*/"-]|\\n|\*\*|\/\/|\+\+|--|""|<\/?(?:color|size|align|position|wordwrap|link)(?::[^>]+)?>)/gi);
  const style={},runs=[];let big=0;
  for(const part of parts){
    if(!part)continue;
    if(['**','//','""'].includes(part)){
      const [key,value]={'**':['font-weight','bold'],'//':['font-style','italic'],'""':['font-family','monospace']}[part];if(style[key])delete style[key];else style[key]=value;continue;
    }
    if(part==='++'||part==='--'){const sign=part==='++'?1:-1;big=big===sign?0:sign;if(big)style['font-size']=big>0?'1.2em':'.85em';else delete style['font-size'];continue}
    const tag=part.match(/^<(\/?)(color|size|link|align|position|wordwrap)(?::([^>]+))?>$/i);
    if(tag){const key={color:'fill',size:'font-size',link:'href'}[tag[2].toLowerCase()];if(!key)continue;
      if(tag[1])delete style[key];
      else if(key==='fill' && /^[#\w]+$/.test(tag[3]))style[key]=tag[3].replace(/^#(?=[a-z]+$)(?![a-f]{3}$|[a-f]{6}$)/i,'');
      else if(key==='font-size' && Number(tag[3])>0)style[key]=Math.min(96,Number(tag[3]));
      else if(key==='href' && /^https?:\/\//i.test(tag[3]))style[key]=tag[3];continue;
    }
    runs.push({text:part==='\\n'?'\n':part.replace(/^\\([+*/"-])$/,'$1'),style:{...style}});
  }
  return runs;
}
export function decorateSequence(group,item){
  const m=item.details?.sequence;if(!m?.rich||m.baseName!==(item.details.label??item.name))return;
  const runs=richRuns(m.rich);if(!runs.some(r=>Object.keys(r.style).length))return;
  const plain=runs.map(r=>r.text).join('');let start=0;
  for(const span of group.querySelectorAll('text > tspan')){
    const line=span.textContent,at=plain.indexOf(line,start);if(!line||at<0)continue;
    span.replaceChildren();let offset=0;
    for(const run of runs){
      const lo=Math.max(0,at-offset),hi=Math.min(run.text.length,at+line.length-offset);
      if(lo<hi){
        const {href,...attrs}=run.style,part=svg('tspan',attrs);
        part.textContent=run.text.slice(lo,hi);
        span.append(href?svg('a',{href,target:'_blank',rel:'noopener noreferrer'},part):part);
      }
      offset+=run.text.length;
    }
    start=at+line.length;
  }
}
