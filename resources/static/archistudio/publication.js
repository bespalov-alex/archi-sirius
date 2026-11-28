import {bounds,drawing,normalize} from './diagram.js';
import {systemRef} from './inventories.js';
import {el} from './library-ui.js';
import {svg,title} from './notation.js';

// Native details/summary elements keep the publication interactive without runtime dependencies.
export function publishViews(projectName,views){
  const root=el('html',null,{lang:'en'}),head=el('head'),body=el('body');
  head.append(el('meta',null,{charset:'utf-8'}),el('meta',null,{name:'viewport',content:'width=device-width, initial-scale=1'}),el('title',projectName));
  const style=el('style',`body{font:16px/1.5 system-ui,sans-serif;color:#192e48;margin:2rem auto;padding:0 1rem;max-width:96rem}
    h1,h2{letter-spacing:-.025em}nav,section{padding:1rem 0;border-bottom:1px solid #cad4df}a{color:#245593}nav a{display:block}
    section>svg{max-height:78vh;width:100%;background:white}details{margin:.4rem 0}summary{cursor:pointer}
    dl{display:grid;grid-template-columns:max-content 1fr;gap:.25rem 1rem}dd{margin:0;white-space:pre-wrap}
    article:target{outline:2px solid #6685b2}svg [data-node],svg [data-link]{cursor:pointer}@media print{nav,button{display:none}section{break-before:page}}`);
  head.append(style);root.append(head,body);body.append(el('h1',projectName));
  const nav=el('nav',null,{'aria-label':'Views'});body.append(nav);
  for(const original of views){
    const sheet=normalize(structuredClone(original)),section=el('section',null,{id:'view-'+sheet.id});
    const name=sheet.modelName+' / '+sheet.name;
    nav.append(el('a',name,{href:'#'+section.id}));section.append(el('h2',name),el('p',sheet.documentation));
    const b=bounds(sheet.nodes),image=svg('svg',{viewBox:[b.x-80,b.y-80,b.width+160,b.height+160].join(' '),'aria-label':name},drawing(sheet));
    // Scope SVG definitions so figures with shared imported IDs cannot resolve another view's marker.
    const ids=new Map([...image.querySelectorAll('[id]')].map(n=>[n.id,sheet.id+'-'+n.id]));
    for(const n of image.querySelectorAll('*')){
      if(n.id)n.id=ids.get(n.id);
      for(const attr of ['marker-start','marker-end','clip-path','filter'])if(n.hasAttribute(attr)){
        n.setAttribute(attr,n.getAttribute(attr).replace(/url\(#([^)]+)\)/g,(old,key)=>ids.has(key)?'url(#'+ids.get(key)+')':old));
      }
    }
    const items=[...sheet.nodes,...sheet.links],objects=new Map(items.map(i=>[i.id,i]));
    section.append(image);
    for(const item of items){
      const id='object-'+sheet.id+'-'+item.id,row=el('article',null,{id}),details=el('details'),dl=el('dl');
      details.append(el('summary',(item.name||title(item.kind))+' · '+title(item.kind)),dl);
      const add=(k,v)=>{if(v!==null&&v!==undefined&&v!=='')dl.append(el('dt',k),el('dd',typeof v==='object'?JSON.stringify(v):v))};
      add('Description',item.documentation);add('Parent',objects.get(item.parent)?.name);add('Source',objects.get(item.source)?.name);add('Destination',objects.get(item.target)?.name);
      const ref=systemRef(item);if(ref)for(const [k,v] of Object.entries(ref))add(k,v);
      for(const p of item.details?.properties??[])if(p.key!=='catalog.system')add(p.key,p.value);
      row.append(details);section.append(row);
    }
    for(const group of image.querySelectorAll('[data-node],[data-link]')){
      const target='object-'+sheet.id+'-'+(group.dataset.node||group.dataset.link);
      const anchor=svg('a',{href:'#'+target});group.replaceWith(anchor);anchor.append(group);
    }
    body.append(section);
  }
  body.append(el('script',"function reveal(){const row=document.getElementById(location.hash.slice(1));const details=row?.querySelector('details');if(details)details.open=true}addEventListener('hashchange',reveal);reveal()"));
  return new Blob(['<!doctype html>\n'+root.outerHTML],{type:'text/html'});
}
