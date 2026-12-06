import Editor from '@toast-ui/editor';
import '@toast-ui/editor/dist/toastui-editor.css';
import '@toast-ui/editor/dist/i18n/ru-ru';
import '@toast-ui/editor/dist/theme/toastui-editor-dark.css';
import {markdownFragment} from './markdown.js';
import {Document, Packer, Paragraph, TextRun, ImageRun, HeadingLevel, Table, TableCell, TableRow, WidthType} from 'docx';
import pdfMake from 'pdfmake/build/pdfmake';
import fonts from 'pdfmake/build/vfs_fonts';
pdfMake.addVirtualFileSystem(fonts);

export function editMarkdown(el, markdown, height) {
  const tags=['u','mark'];
  const htmlInline=Object.fromEntries(tags.map(tag=>[tag,node=>({
    type:/^<\//.test(node.literal??'')?'closeTag':'openTag',tagName:tag
  })]));
  const editor=new Editor({el,customHTMLRenderer:{htmlInline}, language:document.documentElement.lang==='ru'?'ru-RU':'en-US', initialValue:markdown, initialEditType:'wysiwyg', previewStyle:'tab', height:height??'420px',
    theme:document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
    usageStatistics:false, toolbarItems:[['heading','bold','italic','strike'],['hr','quote'],['ul','ol','task','indent','outdent'],['table','image','link'],['code','codeblock']]});
  for(const tag of tags){
    editor.addCommand('wysiwyg',tag,(_,state,dispatch)=>{
      const mark=state.schema.marks[tag],{from,to,empty,$from}=state.selection;
      const tr=state.tr;
      if(empty){
        if(mark.isInSet(state.storedMarks??$from.marks()))tr.removeStoredMark(mark);
        else tr.addStoredMark(mark.create());
      }else if(state.doc.rangeHasMark(from,to,mark))tr.removeMark(from,to,mark);
      else tr.addMark(from,to,mark.create());
      dispatch(tr);return true;
    });
  }
  return editor;
}

function runs(node, style={}) {
  if(node.nodeType===3)return [{text:node.textContent,...style}];
  const tag=node.tagName;
  if(tag==='BR')return [{text:'\n',...style}];
  return [...node.childNodes].flatMap(child=>runs(child,{...style,
    bold:style.bold||['B','STRONG','TH'].includes(tag),italics:style.italics||['I','EM'].includes(tag),strike:style.strike||['S','DEL'].includes(tag),
    underline:style.underline||tag==='U',highlight:style.highlight||tag==='MARK'}));
}

async function content(markdown, assets, canvasFigure) {
  const body=markdownFragment(markdown);
  const figures=new Map();
  for(const img of body.querySelectorAll('img')){
    const src=img.getAttribute('src')??'';
    if(figures.has(src))continue;
    if(src.startsWith('./canvas-figures/') && canvasFigure)figures.set(src,await canvasFigure(src.slice('./canvas-figures/'.length)));
    else if(/^data:image\/png;base64,/i.test(src)){
      const image=new Image();image.src=src;await image.decode();
      figures.set(src,{data:src,width:image.naturalWidth,height:image.naturalHeight});
    }else figures.set(src,assets?.[src.split('/').pop()?.replace(/\.png$/i,'')]);
  }
  const blocks=[];
  function visit(el) {
    if(el.tagName==='IMG'){
      const asset=figures.get(el.getAttribute('src'));
      if(asset)blocks.push({image:asset.data,width:asset.width,height:asset.height});
      blocks.push({text:[{text:el.alt||'Diagram',italics:true}]});return;
    }
    if(el.tagName==='TABLE'&&!el.querySelector('img')){
      blocks.push({rows:[...el.rows].map(row=>[...row.cells].map(cell=>runs(cell)))});return;
    }
    if(['UL','OL'].includes(el.tagName)&&!el.querySelector('img')){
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
export async function exportDocument(format, doc, assets, canvasFigure) {
  const blocks=[{level:1,text:[{text:doc.title}]},...await content(doc.body,assets,canvasFigure)];
  if(format==='PDF'){
    const pdfRuns=row=>row.map(({underline,strike,highlight,...run})=>({...run,
      decoration:[...(underline?['underline']:[]),...(strike?['lineThrough']:[])],background:highlight?'#ffeb81':undefined}));
    const items=blocks.map(b=>{
      if(b.image)return {image:b.image,fit:[490,600],margin:[0,6,0,4]};
      if(b.rows)return {table:{headerRows:1,widths:b.rows[0].map(()=>'*'),body:b.rows.map(row=>row.map(text=>({text:pdfRuns(text),fontSize:9})))},layout:'lightHorizontalLines',margin:[0,6,0,8]};
      return {text:pdfRuns(b.text),fontSize:b.level?Math.max(12,24-b.level*2):11,bold:!!b.level,margin:[0,b.level?10:2,0,4]};
    });
    return new Promise(resolve=>pdfMake.createPdf({pageSize:'A4',content:items}).getBlob(resolve));
  }
  const paragraph=(text,level)=>new Paragraph({heading:level?HeadingLevel['HEADING_'+level]:undefined,
    children:text.map(r=>new TextRun({...r,underline:r.underline?{}:undefined,highlight:r.highlight?'yellow':undefined}))});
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
