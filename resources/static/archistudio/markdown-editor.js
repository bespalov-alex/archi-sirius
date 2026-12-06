import {t} from './i18n.js';
import {action,bar,el} from './library-ui.js';

// The canvas card and document authoring commands mount the same Markdown editor.
export async function mountMarkdown(host,source,options={}){
  const {editMarkdown}=await import('./vendor/editor.js');
  const controls=bar(),body=el('div');
  host.classList.add('markdown-host');body.className='markdown-editor-body';
  host.append(controls,body);
  const editor=editMarkdown(body,source,options.fill?'100%':undefined);
  const marker=action(t('space.insert.block'),()=>{
    editor.changeMode('markdown');
    editor.replaceSelection('\n<!-- block:'+crypto.randomUUID()+' -->\n');
    editor.focus();
  });
  marker.title=t('markdown.block.help');
  controls.append(marker);
  for(const command of ['undo','redo'])controls.append(action(t(command),()=>{editor.exec(command);editor.focus()}));
  const transform=el('select');transform.setAttribute('aria-label',t('markdown.case'));transform.title=t('markdown.case');
  transform.append(el('option',t('markdown.case'),{value:''}),el('option',t('markdown.upper'),{value:'upper'}),el('option',t('markdown.lower'),{value:'lower'}));
  transform.onchange=()=>{
    const value=editor.getSelectedText();
    if(value&&transform.value)editor.replaceSelection(transform.value==='upper'?value.toLocaleUpperCase():value.toLocaleLowerCase());
    transform.value='';editor.focus();
  };
  for(const [tag,key] of [['u','markdown.underline'],['mark','markdown.highlight']]){
    controls.append(action(t(key),()=>{
      if(editor.isWysiwygMode())editor.exec(tag);
      else{
        const text=editor.getSelectedText();
        editor.replaceSelection('<'+tag+'>'+text+'</'+tag+'>');
      }
      editor.focus();
    }));
  }
  controls.append(transform);
  if(options.insertCanvas)controls.append(action(t('space.insert.canvas'),()=>options.insertCanvas(editor)));
  return editor;
}
