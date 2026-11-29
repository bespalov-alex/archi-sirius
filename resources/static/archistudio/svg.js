export const SVG = 'http://www.w3.org/2000/svg';
export function svg(tag, attributes = {}, ...children) {
  const element = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  if(attributes['aria-label'] && tag!=='svg') {
    const hint=document.createElementNS(SVG,'title');
    hint.textContent=attributes['aria-label'];element.append(hint);
  }
  element.append(...children);
  return element;
}
