import {marked} from 'marked';
import DOMPurify from 'dompurify';

// An inert fragment for the canvas renderer and document exporters. Keep local image IDs
// readable across sanitization without granting custom schemes to active HTML.
export function markdownFragment(markdown){
  const html=marked.parse(markdown??'').replace(/(<img\b[^>]*?\bsrc=")archisirius:\/\/canvas\/([^"?#/]+)"/gi,'$1./canvas-figures/$2"');
  return DOMPurify.sanitize(html,{RETURN_DOM_FRAGMENT:true,USE_PROFILES:{html:true}});
}
