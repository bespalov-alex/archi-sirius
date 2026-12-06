import {png} from './diagram.js';
import {t} from './i18n.js';

export async function canvasFigure(id,sheets,documents,assets){
  const sheet=sheets.find(item=>item.id===id);
  if(!sheet)throw new Error(t('markdown.missing.canvas',id));
  const blob=await png(sheet,documents,{canvases:sheets,assets});
  const data=await new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob);
  });
  const img=new Image();img.src=data;await img.decode();
  return {data,width:img.naturalWidth,height:img.naturalHeight};
}

// src stays the authored URI in the editor model and in Markdown mode. srcset
// supplies the rendered pixels only to the visual editor and the source preview.
export function previewFigures(host,resolve){
  const cache=new Map();
  async function update(img){
    const uri=img.getAttribute('src')??'';
    if(!uri.startsWith('archisirius://canvas/')&&!uri.includes('/figures/'))return;
    if(!cache.has(uri))cache.set(uri,Promise.resolve().then(()=>resolve(uri)).catch(()=>null));
    const figure=await cache.get(uri);
    if(figure&&host.contains(img)&&img.getAttribute('src')===uri)img.srcset=figure.data;
  }
  function scan(node){
    if(node.nodeType!==1)return;
    if(node.matches('img'))update(node);
    else node.querySelectorAll('img').forEach(update);
  }
  const observer=new MutationObserver(records=>{
    for(const record of records)if(record.type==='attributes')scan(record.target);else record.addedNodes.forEach(scan);
  });
  observer.observe(host,{subtree:true,childList:true,attributes:true,attributeFilter:['src']});
  scan(host);return ()=>observer.disconnect();
}
