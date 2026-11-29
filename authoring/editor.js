import Editor from '@toast-ui/editor';
import '@toast-ui/editor/dist/toastui-editor.css';
import '@toast-ui/editor/dist/i18n/ru-ru';
import '@toast-ui/editor/dist/theme/toastui-editor-dark.css';
import {marked} from 'marked';
import DOMPurify from 'dompurify';
import {Document, Packer, Paragraph, TextRun, ImageRun, HeadingLevel, Table, TableCell, TableRow, WidthType} from 'docx';
import pdfMake from 'pdfmake/build/pdfmake';
import fonts from 'pdfmake/build/vfs_fonts';
pdfMake.addVirtualFileSystem(fonts);

export function editMarkdown(el, markdown) {
  return new Editor({el, language:document.documentElement.lang==='ru'?'ru-RU':'en-US', initialValue:markdown, initialEditType:'wysiwyg', previewStyle:'tab', height:'420px',
    theme:document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
    usageStatistics:false, toolbarItems:[['heading','bold','italic','strike'],['hr','quote'],['ul','ol','task'],['table','link'],['code','codeblock']]});
}

function runs(node, style={}) {
  if(node.nodeType===3)return [{text:node.textContent,...style}];
  const tag=node.tagName;
  if(tag==='BR')return [{text:'\n',...style}];
  return [...node.childNodes].flatMap(child=>runs(child,{...style,
    bold:style.bold||tag==='STRONG'||tag==='TH',italics:style.italics||tag==='EM',strike:style.strike||tag==='DEL'}));
}

function content(markdown, assets) {
  const body=DOMPurify.sanitize(marked.parse(markdown),{RETURN_DOM_FRAGMENT:true});
  const blocks=[];
  function visit(el) {
    if(el.tagName==='IMG'){
      const asset=assets[el.getAttribute('src')?.split('/').pop()?.split('.')[0]];
      if(asset)blocks.push({image:asset.data,width:asset.width,height:asset.height});
      blocks.push({text:[{text:el.alt||'Diagram',italics:true}]});return;
    }
    if(el.tagName==='TABLE'){
      blocks.push({rows:[...el.rows].map(row=>[...row.cells].map(cell=>runs(cell)))});return;
    }
    if(['UL','OL'].includes(el.tagName)){
      [...el.children].forEach((li,i)=>blocks.push({text:[{text:el.tagName==='OL'?(i+1)+'. ':'• '},...runs(li)]}));return;
    }
    if(el.querySelector('img')){
      for(const n of el.childNodes){
        if(n.nodeType===1)visit(n);
        else if(n.textContent.trim())blocks.push({text:runs(n)});
      }
    }else blocks.push({text:runs(el),level:/^H[1-6]$/.test(el.tagName)?Number(el.tagName[1]):0});
  }
  for(const el of body.children)visit(el);
  return blocks;
}
export async function exportDocument(format, doc, assets) {
  const blocks=[{level:1,text:[{text:doc.title}]},...content(doc.body,assets)];
  if(format==='PDF'){
    const items=blocks.map(b=>{
      if(b.image)return {image:b.image,fit:[490,600],margin:[0,6,0,4]};
      if(b.rows)return {table:{headerRows:1,widths:b.rows[0].map(()=>'*'),body:b.rows.map(row=>row.map(text=>({text,fontSize:9})))},layout:'lightHorizontalLines',margin:[0,6,0,8]};
      return {text:b.text,fontSize:b.level?Math.max(12,24-b.level*2):11,bold:!!b.level,margin:[0,b.level?10:2,0,4]};
    });
    return new Promise(resolve=>pdfMake.createPdf({pageSize:'A4',content:items}).getBlob(resolve));
  }
  const paragraph=(text,level)=>new Paragraph({heading:level?HeadingLevel['HEADING_'+level]:undefined,
    children:text.map(r=>new TextRun({...r,italics:r.italics}))});
  const children=blocks.map(b=>{
    if(b.image){
      const scale=Math.min(600/b.width,750/b.height,1);
      return new Paragraph({children:[new ImageRun({type:'png',data:Uint8Array.from(atob(b.image.split(',')[1]),c=>c.charCodeAt(0)),
        transformation:{width:Math.round(b.width*scale),height:Math.round(b.height*scale)}})]});
    }
    if(b.rows)return new Table({width:{size:100,type:WidthType.PERCENTAGE},rows:b.rows.map((row,i)=>new TableRow({tableHeader:i===0,
      children:row.map(text=>new TableCell({children:[paragraph(text)]}))}))});
    return paragraph(b.text,b.level);
  });
  return Packer.toBlob(new Document({sections:[{children}]}));
}
