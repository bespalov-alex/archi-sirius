import {t} from './i18n.js';
import {iconControl} from './icons.js';

const names = ['diagrams','palette','inspector','navigator','visual','openviews','systems'];
const panels = new Map();
const key = 'studio.panel-layout.v1';
let timer;
const anchors=new Map();
function travel(p) {
  return [Math.max(1, innerWidth-(p.offsetWidth||parseFloat(p.style.width))),
    Math.max(1,innerHeight-canvasTop()-(p.offsetHeight||parseFloat(p.style.height)))];
}
function rememberAnchor(p) {
  const [w,h]=travel(p);
  anchors.set(p,[Math.min(1,Math.max(0,parseFloat(p.style.left)/w)),Math.min(1,Math.max(0,(parseFloat(p.style.top)-canvasTop())/h))]);
}
function placeAnchor(p) {
  const anchor=anchors.get(p);
  if(!anchor)return;
  const [w,h]=travel(p);
  p.style.left=Math.round(anchor[0]*w)+'px';
  p.style.top=canvasTop()+Math.round(anchor[1]*h)+'px';
}
function persist() {
  const value = JSON.stringify(Object.fromEntries([...panels].map(([name,p]) => [name, {
    anchor:anchors.get(p), floating:true, collapsed:p.classList.contains('collapsed'), hidden:p.hidden, left:p.style.left,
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
  panel.style.top = Math.max(top, Math.min(Math.max(top,innerHeight-panel.offsetHeight), parseFloat(panel.style.top)))+'px';
}
function defaults(name) {
  if(name==='systems')return {left:'12px',top:(canvasTop()+16)+'px',width:Math.min(318,innerWidth*.34)+'px',height:'310px',zIndex:'8'};
  const left = ['diagrams','palette','openviews'].includes(name);
  const stack = left ? [['diagrams',.38],['palette',.43],['openviews',.19]] : [['inspector',.34],['visual',.47],['navigator',.19]];
  const top=canvasTop()+6, space=Math.max(180,innerHeight-top-18);
  let offset=0;
  for(const [panel,fraction] of stack) {
    const height=Math.floor(space*fraction)-4;
    if(panel===name) {
      const width=Math.min(318,Math.floor(innerWidth*.34));
      return {left:(left?8:innerWidth-width-8)+'px',top:(top+offset)+'px',width:width+'px',height:height+'px',zIndex:'5'};
    }
    offset+=height+6;
  }
}
function collapse(panel,value) {
  panel.classList.toggle('collapsed',value);
  iconControl(panel.querySelector('[data-collapse]'),value?'expand':'collapse',value?t('expand.panel'):t('collapse.panel'))
    .setAttribute('aria-expanded',String(!value));
}
export function resetPanels() {
  for (const [name,p] of panels) {
    p.hidden=name==='systems'; collapse(p,false); Object.assign(p.style,defaults(name)); rememberAnchor(p);
  }
  persist();
}
function bringForward(panel) {
  const order=[...panels.values()].filter(p=>p!==panel).sort((a,b)=>Number(a.style.zIndex)-Number(b.style.zIndex));
  [...order,panel].forEach((p,i)=>p.style.zIndex=5+i);
}
export function togglePanel(name) {
  const p=panels.get(name);
  if (p) { p.hidden=!p.hidden; if(!p.hidden)bringForward(p); placeAnchor(p); keepVisible(p); persist(); }
}
export function showPanel(name) {
  const panel = panels.get(name);
  if (!panel) return;
  panel.hidden = false;
  collapse(panel, false);
  bringForward(panel);
  placeAnchor(panel);
  keepVisible(panel);
  persist();
}
function addResizeGrip(panel,name) {
  const grip=document.createElement('button');
  grip.className='panel-resize';
  grip.title=t('resize.arg0.panel.drag.the.corner.or.use.the.arrow', name);
  grip.setAttribute('aria-label',grip.title);
  panel.append(grip);
  const resize=(width,height)=>{
    const box=panel.getBoundingClientRect();
    panel.style.width=Math.max(180,Math.min(width,innerWidth-box.left))+'px';
    panel.style.height=Math.max(70,Math.min(height,innerHeight-box.top))+'px';
  };
  grip.onpointerdown=e=>{
    if(e.button)return;
    e.preventDefault();
    const box=panel.getBoundingClientRect(),x=e.clientX,y=e.clientY;
    grip.setPointerCapture(e.pointerId);
    grip.onpointermove=move=>resize(box.width+move.clientX-x,box.height+move.clientY-y);
    grip.onlostpointercapture=()=>{grip.onpointermove=null;rememberAnchor(panel);persist()};
  };
  grip.onkeydown=e=>{
    const delta={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,-12],ArrowDown:[0,12]}[e.key];
    if(delta){e.preventDefault();resize(panel.offsetWidth+delta[0],panel.offsetHeight+delta[1]);rememberAnchor(panel);persist()}
  };
}

// Divide the two original panels once on upgrade. Retain their saved positions and widths.
function migrateLayout(saved) {
  for(const [parent,child,ratio] of [['inspector','visual',.43],['diagrams','openviews',.68]]) {
    const previous=saved?.[parent];
    if(!previous?.floating || saved[child])continue;
    const h=parseFloat(previous.height), top=parseFloat(previous.top);
    if(!Number.isFinite(h) || !Number.isFinite(top) || h<190 || previous.hidden || previous.collapsed)continue;
    const upper=Math.min(h-86,Math.round(h*ratio));
    saved[parent]={...previous,height:upper+'px'};
    saved[child]={...previous,top:(top+upper+5)+'px',height:(h-upper-5)+'px'};
  }
}
export function refreshPanelLabels(){
  for(const panel of panels.values()){
    const header=panel.querySelector('.panel-header'),name=header.querySelector('h2').textContent;
    header.title=t('drag.to.move.arg0',name);
    const grip=panel.querySelector('.panel-resize');
    grip.title=t('resize.arg0.panel.drag.the.corner.or.use.the.arrow',name);
    grip.setAttribute('aria-label',grip.title);
    iconControl(header.querySelector('.icon-control:last-child'),'close',t('close.panel'));
    collapse(panel,panel.classList.contains('collapsed'));
  }
}
export function setupPanels() {
  let saved;
  try { saved=JSON.parse(localStorage.getItem(key)); } catch {}
  migrateLayout(saved);
  for (const name of names) {
    const p=document.querySelector('section.'+name), header=p.querySelector('.panel-header');
    panels.set(name,p);
    header.title=t('drag.to.move.arg0', header.querySelector('h2').textContent);
    addResizeGrip(p,header.querySelector('h2').textContent);
    const fold=document.createElement('button');
    fold.dataset.collapse=''; header.append(fold);
    fold.onclick=()=>{collapse(p,!p.classList.contains('collapsed'));persist()};
    const close=iconControl(document.createElement('button'),'close',t('close.panel'));
    header.append(close); close.onclick=()=>togglePanel(name);
    const old=saved?.[name];
    p.classList.add('floating');
    Object.assign(p.style,defaults(name));
    if (old?.floating) for (const prop of ['left','top','width','height','zIndex']) if (old[prop]) p.style[prop]=old[prop];
    collapse(p,!!old?.collapsed); p.hidden=old?.hidden??(name==='systems'); if(old?.anchor){anchors.set(p,old.anchor);placeAnchor(p)}else rememberAnchor(p);keepVisible(p);
    p.addEventListener('pointerdown',()=>bringForward(p),true);
    header.onpointerdown=e=>{
      if (e.button || e.target.closest('button')) return;
      const box=p.getBoundingClientRect(), x=e.clientX, y=e.clientY;
      header.setPointerCapture(e.pointerId);
      header.onpointermove=event=>{
        p.style.left=box.left+event.clientX-x+'px';p.style.top=box.top+event.clientY-y+'px';keepVisible(p);
      };
      header.onpointerup=header.onpointercancel=()=>{header.onpointermove=null;rememberAnchor(p);persist()};
    };
    p.addEventListener('pointerup',persist);
    new ResizeObserver(()=>{clearTimeout(timer);timer=setTimeout(persist,160)}).observe(p);
  }
  const adjust=()=>{for(const p of panels.values()){placeAnchor(p);keepVisible(p)}};
  window.addEventListener('resize',adjust);
  new ResizeObserver(adjust).observe(document.getElementById('canvas-area'));
}
