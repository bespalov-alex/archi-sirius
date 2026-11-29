import { svg } from './svg.js';

export function drawioAttributes(item) {
  const raw = item.details?.properties?.find(property => property.key === 'drawio.style')?.value;
  const attributes = {};
  for (const name of ['fillColor', 'strokeColor', 'dashed', 'endArrow', 'endFill','horizontal','startSize']) {
    const match = raw?.match(new RegExp('(?:^|;)' + name + '=([^;]*)'));
    if (match) attributes[name] = match[1];
  }
  return attributes;
}

export function drawFreeShape(node, outline) {
  const source = drawioAttributes(node);
  const attrs = { ...outline };
  if (!node.style?.fill && source.fillColor === 'none') attrs.fill = 'transparent';
  if (source.dashed === '1') attrs['stroke-dasharray'] = '7 5';
  const { x, y, width: w, height: h, kind } = node;
  const rx = Math.min(w, h) * .16;
  const d = {
    Diamond: [[.5,0],[1,.5],[.5,1],[0,.5]],
    Triangle: [[.5,0],[1,1],[0,1]],
    Hexagon: [[.22,0],[.78,0],[1,.5],[.78,1],[.22,1],[0,.5]],
    Parallelogram: [[.22,0],[1,0],[.78,1],[0,1]]
  }[kind];
  if (d) return svg('polygon', { ...attrs, points: d.map(([a,b]) => (x + w*a) + ',' + (y + h*b)).join(' ') });
  if (kind === 'Ellipse') return svg('ellipse', { ...attrs, cx: x + w / 2, cy: y + h / 2, rx: w / 2, ry: h / 2 });
  if (kind === 'Document') return svg('path', { ...attrs,
    d: 'M' + x + ' ' + y + 'h' + w + 'v' + h * .88 + 'q' + -w * .25 + ' ' + -h * .2 + ' ' + -w * .5 + ' 0t' + -w * .5 + ' 0Z' });
  if (kind === 'Cylinder') {
    const cap = Math.min(h * .2, 20);
    return svg('g', {},
      svg('path', { ...attrs, d: 'M' + x + ' ' + (y + cap) + 'v' + (h - 2*cap) + 'a' + w/2 + ' ' + cap + ' 0 0 0 ' + w + ' 0v' + -(h-2*cap) + 'Z' }),
      svg('ellipse', { ...attrs, cx: x+w/2, cy: y+cap, rx: w/2, ry: cap }));
  }
  if (kind === 'VisualGroup') {
    const tab = Math.min(w * .5, 56), depth = Math.min(h * .2, 12);
    return svg('path', {...attrs, d:'M'+x+' '+y+'h'+tab+'l'+depth+' '+depth+'h'+(w-tab-depth)+'v'+(h-depth)+'h'+(-w)+'Z'});
  }
  const style = kind === 'Text' ? { fill: 'transparent', stroke: node.details?.line?.color || 'none' }
    : kind === 'GroupFrame' ? { fill: 'transparent', 'stroke-dasharray': '7 5' } : {};
  return svg('rect', { ...attrs, ...style, x, y, width: w, height: h, rx: kind === 'RoundedRectangle' ? rx : 0 });
}
