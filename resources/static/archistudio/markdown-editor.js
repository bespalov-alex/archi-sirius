import {t} from './i18n.js';
import {action,bar,el} from './library-ui.js';

// The canvas card and document authoring commands mount the same Markdown editor.
export async function mountMarkdown(host,source,options={}){
  const {editMarkdown}=await import('./vendor/editor.js');
  const controls=bar(),body=el('div');
  host.append(controls,body);
  const editor=editMarkdown(body,source);
  controls.append(action(t('space.insert.block'),()=>{
    editor.changeMode('markdown');
    editor.replaceSelection('\n<!-- block:'+crypto.randomUUID()+' -->\n');
    editor.focus();
  }));
  if(options.insertCanvas)controls.append(action(t('space.insert.canvas'),()=>options.insertCanvas(editor)));
  return editor;
}
