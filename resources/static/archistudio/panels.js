const names = ['diagrams','palette','inspector','navigator'];
const panels = new Map();
let topLayer = 5;
const key = 'studio.panel-layout.v1';
function persist() {
  const value=JSON.stringify(Object.fromEntries([...panels].map(([name,p]) => [name, {
    floating:p.classList.contains('floating'), collapsed:p.classList.contains('collapsed'), hidden:p.hidden,
    left:p.style.left, top:p.style.top, width:p.style.width, height:p.style.height
  }])));
  localStorage.setItem(key,value);
  window.webkit?.messageHandlers?.preferences?.postMessage({key,value}).catch(()=>{});
}
function keepVisible(panel) {
  const box = panel.getBoundingClientRect();
  panel.style.left = Math.max(0, Math.min(innerWidth - box.width, box.left)) + 'px';
  panel.style.top = Math.max(0, Math.min(innerHeight - 44, box.top)) + 'px';
}
export function resetPanels() {
  for (const [name,p] of panels) {
    p.classList.remove('floating','collapsed'); p.hidden = false; p.removeAttribute('style');
    if (name === 'palette') {
      p.classList.add('floating');
      Object.assign(p.style,{left:'8px', top:Math.round(innerHeight*.49)+'px', width:'232px', height:Math.round(innerHeight*.48)+'px'});
    }
  }
  persist();
}
export function togglePanel(name) {
  const p = panels.get(name);
  if (p) { p.hidden = !p.hidden; if (!p.hidden && p.classList.contains('floating')) keepVisible(p); persist(); }
}
export function setupPanels() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
  for (const name of names) {
    const p = document.querySelector('section.' + name);
    panels.set(name,p);
    const header = p.querySelector('.panel-header');
    const add = (caption,title,fn) => {
      const b = document.createElement('button'); b.textContent=caption; b.title=title; b.setAttribute('aria-label',title);
      b.onclick=()=>{fn();persist()}; header.append(b);
    };
    add('⌄','Свернуть или развернуть',()=>p.classList.toggle('collapsed'));
    add('×','Скрыть окно',()=>{p.hidden=true});
    header.onpointerdown = event => {
      if (event.button || event.target.closest('button')) return;
      const box=p.getBoundingClientRect(), x=event.clientX, y=event.clientY;
      header.setPointerCapture(event.pointerId);
      header.onpointermove=e=>{
        if (Math.abs(e.clientX-x)+Math.abs(e.clientY-y)<3) return;
        p.classList.add('floating');
        Object.assign(p.style,{left:box.left+e.clientX-x+'px',top:box.top+e.clientY-y+'px',width:box.width+'px',zIndex:++topLayer});
        if(!p.classList.contains('collapsed')) p.style.height=box.height+'px';
        keepVisible(p);
      };
      header.onpointerup=header.onpointercancel=()=>{header.onpointermove=null;persist()};
    };
    p.addEventListener('pointerup',persist);
    if(saved?.[name]) {
      const {floating,collapsed,hidden,left,top,width,height}=saved[name];
      p.hidden=hidden; p.classList.toggle('floating',floating);p.classList.toggle('collapsed',collapsed);
      Object.assign(p.style,{left,top,width,height});
    }
  }
  if (!saved) resetPanels();
  window.addEventListener('resize',()=>{for(const p of panels.values()) if(!p.hidden && p.classList.contains('floating')) keepVisible(p)});
}
