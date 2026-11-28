import {iconControl} from './icons.js';

const names = ['diagrams','palette','inspector','navigator'];
const panels = new Map();
const key = 'studio.panel-layout.v1';
let timer;
function persist() {
  const value = JSON.stringify(Object.fromEntries([...panels].map(([name,p]) => [name, {
    floating:true, collapsed:p.classList.contains('collapsed'), hidden:p.hidden, left:p.style.left,
    top:p.style.top, width:p.style.width, height:p.style.height, zIndex:p.style.zIndex
  }])));
  try { localStorage.setItem(key,value); } catch {}
  window.webkit?.messageHandlers?.preferences?.postMessage({key,value}).catch(()=>{});
}
function canvasTop() { return Math.ceil(document.getElementById('canvas-area').getBoundingClientRect().top); }
function keepVisible(panel) {
  if (panel.hidden) return;
  const top = canvasTop();
  panel.style.left = Math.max(0, Math.min(innerWidth-panel.offsetWidth, parseFloat(panel.style.left)))+'px';
  panel.style.top = Math.max(top, Math.min(innerHeight-44, parseFloat(panel.style.top)))+'px';
}
function defaults(name) {
  const left = name==='diagrams' || name==='palette', lower = name==='palette' || name==='navigator';
  const top = canvasTop()+8, space = Math.max(165,innerHeight-top-16);
  const upperHeight = Math.round(space*(left ? .46 : .60));
  const width = Math.min(name==='palette'?302:318,Math.floor(innerWidth*.34));
  return {left:(left ? 8 : innerWidth-width-8)+'px',top:(lower ? top+upperHeight+6 : top)+'px',
    width:width+'px',height:(lower ? space-upperHeight-6 : upperHeight)+'px',zIndex:'5'};
}
function collapse(panel,value) {
  panel.classList.toggle('collapsed',value);
  iconControl(panel.querySelector('[data-collapse]'),value?'expand':'collapse',value?'Expand panel':'Collapse panel')
    .setAttribute('aria-expanded',String(!value));
}
export function resetPanels() {
  for (const [name,p] of panels) {
    p.hidden=false; collapse(p,false); Object.assign(p.style,defaults(name));
  }
  persist();
}
export function togglePanel(name) {
  const p=panels.get(name);
  if (p) { p.hidden=!p.hidden; keepVisible(p); persist(); }
}
export function setupPanels() {
  let saved;
  try { saved=JSON.parse(localStorage.getItem(key)); } catch {}
  for (const name of names) {
    const p=document.querySelector('section.'+name), header=p.querySelector('.panel-header');
    panels.set(name,p);
    const fold=document.createElement('button');
    fold.dataset.collapse=''; header.append(fold);
    fold.onclick=()=>{collapse(p,!p.classList.contains('collapsed'));persist()};
    const close=iconControl(document.createElement('button'),'close','Close panel');
    header.append(close); close.onclick=()=>togglePanel(name);
    const old=saved?.[name];
    p.classList.add('floating');
    Object.assign(p.style,defaults(name));
    if (old?.floating) for (const prop of ['left','top','width','height','zIndex']) if (old[prop]) p.style[prop]=old[prop];
    collapse(p,!!old?.collapsed); p.hidden=!!old?.hidden; keepVisible(p);
    p.addEventListener('pointerdown',()=>{
      const order=[...panels.values()].sort((a,b)=>Number(a.style.zIndex)-Number(b.style.zIndex)).filter(other=>other!==p);
      [...order,p].forEach((other,i)=>other.style.zIndex=5+i);
    },true);
    header.onpointerdown=e=>{
      if (e.button || e.target.closest('button')) return;
      const box=p.getBoundingClientRect(), x=e.clientX, y=e.clientY;
      header.setPointerCapture(e.pointerId);
      header.onpointermove=event=>{
        p.style.left=box.left+event.clientX-x+'px';p.style.top=box.top+event.clientY-y+'px';keepVisible(p);
      };
      header.onpointerup=header.onpointercancel=()=>{header.onpointermove=null;persist()};
    };
    p.addEventListener('pointerup',persist);
    new ResizeObserver(()=>{clearTimeout(timer);timer=setTimeout(persist,160)}).observe(p);
  }
  const adjust=()=>{for(const p of panels.values())keepVisible(p)};
  window.addEventListener('resize',adjust);
  new ResizeObserver(adjust).observe(document.getElementById('canvas-area'));
}
