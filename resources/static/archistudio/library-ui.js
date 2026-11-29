import {t} from './i18n.js';
export function el(tag,text,attrs={}){
  const node=document.createElement(tag);
  if(text!=null)node.textContent=text;
  for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
  return node;
}
export function action(label,fn){
  const node=el('button',label,{type:'button',title:label});
  node.onclick=async()=>{node.disabled=true;try{await fn()}catch(error){const scope=node.closest('dialog')??document.body;let message=scope.querySelector('.library-error');if(!message){message=el('p',null,{class:'library-error',role:'alert'});scope.prepend(message)}message.textContent=error.message;message.scrollIntoView({block:'nearest'})}finally{node.disabled=false}};
  return node;
}
export function control(label,value,choices){
  const node=choices?el('select'):el('input');
  if(choices)for(const item of choices){
    const [key,text]=Array.isArray(item)?item:[item,item];node.append(el('option',text,{value:key}));
  }
  node.value=value??'';node.setAttribute('aria-label',label);node.title=label;return node;
}
export function field(label,node){const wrapper=el('label',label);wrapper.append(node);return wrapper}
export function bar(...nodes){const row=el('div',null,{class:'library-actions'});row.append(...nodes);return row}
export function surface(title){
  const dialog=el('dialog',null,{class:'library-dialog'}),body=el('div',null,{class:'library-body'}),heading=el('h2',title);
  const close=()=>{if(!dialog.permitClose||dialog.permitClose())dialog.close()};
  dialog.append(bar(heading,action(t('close'),close)),body);
  dialog.addEventListener('cancel',e=>{e.preventDefault();close()});
  dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();return {dialog,body,heading};
}
export async function library(path,entry){
  const res=await fetch('/api/archistudio/library/'+path,{headers:{'Accept-Language':document.documentElement.lang,...(entry?{'Content-Type':'application/json'}:{})},...(entry?{method:'PUT',body:JSON.stringify(entry)}:{})});
  if(!res.ok)throw new Error(res.status===409?t('another.editor.saved.changes.reopen.the.latest.revision.before.retrying'):t('library.request.failed.arg0', res.status));
  return res.json();
}
