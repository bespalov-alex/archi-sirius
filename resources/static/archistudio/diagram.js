import { glyph, isBpmn, notation, svg, title, tone } from './notation.js';
import { linkGeometry, midpoint, message, participant, snap } from './geometry.js';
import { routePath } from './routing.js';
import { bpmnActivityMarker, bpmnContainer, eventSpec } from './bpmn.js';
import { drawFreeShape, drawioAttributes } from './free-shapes.js';

const GAP = 21;
export const caption = item => item?.details?.label?.trim() ? item.details.label : item?.name ?? '';
export const routing = appearance => appearance.routing ?? (appearance.orthogonal ? 'orthogonal' : 'straight');
export function bounds(nodes) {
  if (!nodes.length) return { x: 0, y: 0, width: 600, height: 380 };
  const x = Math.min(...nodes.map(node => node.x));
  const y = Math.min(...nodes.map(node => node.y));
  return { x, y, width: Math.max(...nodes.map(node => node.x + node.width)) - x,
    height: Math.max(...nodes.map(node => node.y + node.height + GAP)) - y };
}
export function measure(family, kind) {
  if (kind === 'Lifeline' || kind === 'SequenceActor') return { width: 132, height: 330 };
  if (kind === 'Activation') return { width: 22, height: 110 };
  if (kind === 'InteractionFrame') return { width: 286, height: 176 };
  if (kind === 'Pool') return { width: 660, height: 308 };
  if (kind === 'Lane') return { width: 594, height: 132 };
  if (kind === 'BlackBoxPool') return { width: 440, height: 88 };
  if (family === 'event' || family === 'gateway' || kind.endsWith('Junction')) return { width: 66, height: 66 };
  return { width: 132, height: 66 };
}
export function normalize(sheet) {
  for (const [index, node] of sheet.nodes.entries()) {
    const size = measure(node.family, node.kind);
    node.x ??= snap(44 + (index % 4) * 184, false);
    node.y ??= snap(44 + Math.floor(index / 4) * 120, false);
    node.width ??= size.width;
    node.height ??= size.height;
  }
  extendLifelines(sheet);
  return sheet;
}

export function extendLifelines(sheet) {
  const index = new Map(sheet.nodes.map(node => [node.id, node]));
  let order = 0;
  for (const link of sheet.links) {
    if (!message(link.kind)) continue;
    const from = index.get(link.source), to = index.get(link.target);
    if (!participant(from) || !participant(to)) continue;
    const { points } = linkGeometry(link, from, to, false, 0, order++);
    const end = Math.max(...points.map(point => point.y)) + 30;
    for (const node of [from, to]) {
      if (node.kind !== 'Activation') node.height = Math.max(node.height, end - node.y);
    }
  }
}

export function ancestry(nodes, id) {
  const children = new Set([id]);
  const index = new Map();
  for (const node of nodes) {
    if (!index.has(node.parent)) index.set(node.parent, []);
    index.get(node.parent).push(node.id);
  }
  const queue = [id];
  for (const parent of queue) {
    for (const child of index.get(parent) ?? []) {
      if (!children.has(child)) {
        children.add(child);
        queue.push(child);
      }
    }
  }
  return children;
}

function marker(id, color, geometry) {
  return svg('marker', { id, markerWidth: 9, markerHeight: 9, refX: 9, refY: 5, orient: 'auto-start-reverse', viewBox: '0 0 10 10' },
    svg('path', { d: geometry.d, stroke: color, fill: geometry.fill, 'stroke-width': 1.05, 'stroke-linejoin': 'round' }));
}

function decoration(format) {
  return [format.underline && 'underline',format.strike && 'line-through'].filter(Boolean).join(' ') || 'none';
}

function drawLink(link, appearance, selected, index, sequenceIndex, offset, points) {
  const imported = link.kind === 'Association' ? drawioAttributes(link) : {};
  const line = link.details?.line ?? {};
  const color = line.color ?? ( /^#[0-9a-f]{6}$/i.test(imported.strokeColor) ? imported.strokeColor : '#4c6481');
  const d = routePath(points, routing(appearance) === 'smooth' && !message(link.kind));
  const format=link.details?.text??{};
  const mid = midpoint(points,format.position??.5);
  const group = svg('g', { 'data-link': link.id, 'data-sequence-index': sequenceIndex, 'data-offset': offset, 'aria-label': title(link.kind) + (caption(link) ? ': ' + caption(link) : '') });
  const path = svg('path', { d, fill: 'none', stroke: color, 'stroke-width': line.width ?? 1.65 });
  const dashed = ['Realization', 'Access', 'Influence', 'Flow', 'MessageFlow', 'CrossNotationLink', 'ReturnMessage', 'CreateMessage', 'Trace', 'Supports', 'Implements'];
  if (dashed.includes(link.kind) || imported.dashed === '1') path.setAttribute('stroke-dasharray', '6 4');
  if (link.kind === 'DataAssociation' || link.kind === 'ConversationLink') path.setAttribute('stroke-dasharray', '2 4');
  if (line.pattern === 'solid') path.removeAttribute('stroke-dasharray');
  else if (line.pattern === 'dashed' || line.pattern === 'dotted') path.setAttribute('stroke-dasharray',line.pattern === 'dashed' ? '7 4' : '2 4');
  if (selected) group.append(svg('path',{d, fill:'none', stroke:'#91afff', 'stroke-width':(line.width ?? 1.65)+4}));
  const shapeId = 'marker-' + index;
  const diamond = ['Composition', 'Aggregation'].includes(link.kind);
  const triangle = ['Realization', 'Specialization', 'MessageFlow', 'Triggering', 'Flow', 'SequenceFlow', 'ConditionalSequenceFlow', 'DefaultSequenceFlow', 'Assignment', 'SynchronousMessage', 'DestroyMessage'].includes(link.kind);
  const importedArrow = /^(?:classic|block|open)/.test(imported.endArrow);
  const solid = ['Triggering', 'Flow', 'SequenceFlow', 'ConditionalSequenceFlow', 'DefaultSequenceFlow', 'Assignment', 'Composition', 'SynchronousMessage', 'DestroyMessage'].includes(link.kind);
  const open = ['Serving', 'Access', 'Influence', 'DataAssociation', 'AsynchronousMessage', 'ReturnMessage', 'CreateMessage', 'Trace', 'Supports', 'Implements', 'CrossTrigger'].includes(link.kind);
  const hollowArrow = open || importedArrow && imported.endArrow.startsWith('open');
  if (diamond || triangle || hollowArrow || importedArrow) {
    const d = diamond ? 'M0 5 4.5 1 9 5 4.5 9Z' : hollowArrow ? 'M0 1 9 5 0 9' : 'M0 1 9 5 0 9Z';
    const fill = hollowArrow ? 'none' : solid || importedArrow && imported.endFill !== '0' ? color : '#fff';
    group.append(marker(shapeId, color, { d, fill }));
    path.setAttribute(diamond ? 'marker-start' : 'marker-end', 'url(#' + shapeId + ')');
  }
  if (link.kind === 'MessageFlow') {
    const origin = points[0];
    group.append(svg('circle', { cx: origin.x, cy: origin.y, r: 3.5, fill: '#fff', stroke: color, 'pointer-events': 'none' }));
  }
  if (link.kind === 'DefaultSequenceFlow' || link.kind === 'ConditionalSequenceFlow') {
    const a = points[0], b = points[1] ?? a;
    const offset = Math.min(12, Math.hypot(b.x - a.x, b.y - a.y) / 2);
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const c = { x: a.x + (b.x - a.x) * offset / length, y: a.y + (b.y - a.y) * offset / length };
    group.append(link.kind === 'ConditionalSequenceFlow'
      ? svg('rect', { x: c.x - 3.5, y: c.y - 3.5, width: 7, height: 7, fill: 'white', stroke: color,
        transform: 'rotate(45 ' + c.x + ' ' + c.y + ')' })
      : svg('path', { d: 'M' + (c.x - 4) + ' ' + (c.y + 5) + 'l8 -10', stroke: color }));
  }
  group.append(path, svg('path', { d, stroke: 'transparent', 'stroke-width': 13, fill: 'none' }));
  if (caption(link)) {
    const label = svg('text', { x: mid.x, y: mid.y - 6, 'text-anchor': 'middle', fill: format.ink??color, stroke: '#f9fbfd',
      'stroke-width': 4, 'paint-order': 'stroke', 'stroke-linejoin': 'round', 'font-size': format.size??12, 'font-weight': format.bold?'bold':'normal', 'text-decoration':decoration(format), 'font-style':format.italic?'italic':'normal', 'font-family':fontFamily(format.font), 'data-label-link':link.id });
    const labelTip=svg('title');labelTip.textContent='Drag to move the relationship label';label.append(labelTip);
    if(format.orientation==='vertical')label.setAttribute('transform','rotate(-90 '+mid.x+' '+(mid.y-6)+')');
    caption(link).split(/\r?\n/).forEach((line, i) => {
      const span = svg('tspan', { x: mid.x, dy: i ? (format.size??12)*1.2 : 0 });
      span.textContent = line;
      label.append(span);
    });
    textBackground(group,label,format.background,link.id);
    group.append(label);
  }
  return group;
}

function drawNode(node, appearance, selected, container, highlighted, parent) {
  const { x, y, width, height, kind, family } = node;
  const mode = node.presentation || appearance.mode;
  const [defaultFill, border] = tone(family,kind);
  const event = family === 'event' ? eventSpec(kind) : null;
  const fill = node.style?.fill || defaultFill;
  const stroke = selected ? '#2a52d0' : node.details?.line?.color??border;
  const group = svg('g', { 'data-node': node.id, 'aria-label': node.name + ' (' + title(kind) + ')' });
  if (kind === 'Lifeline' || kind === 'SequenceActor') {
    const cx = x + width / 2;
    group.append(svg('rect', { x: cx - 7, y: y + 43, width: 14, height: Math.max(1, height - 43), fill: 'transparent' }),
      svg('path', { d: 'M' + cx + ' ' + (y + 43) + 'V' + (y + height), stroke, 'stroke-width': 1.5, 'stroke-dasharray': '6 4' }),
      svg('rect', { x, y, width, height: Math.min(height, 44), rx: 5, fill, stroke, 'stroke-width': selected ? 2.6 : 1.45 }));
    if (appearance.captions) labelNode(group, node, { x, y, width, height: 44 }, 23);
    const icon = glyph(kind, family);
    for (const [key, value] of Object.entries({ x: x + width - 20, y: y + 6, width: 15, height: 15 })) icon.setAttribute(key, value);
    group.append(icon);
    return group;
  }
  const tooltip = svg('title');
  tooltip.textContent = node.name + ' · ' + title(kind);
  group.append(tooltip);
  const outline = { fill, stroke, 'stroke-width': selected || highlighted ? 2.6 : node.details?.line?.width??1.45 };
  if (family === 'free') {
    group.append(drawFreeShape(node, outline));
    if (kind === 'ImageShape') {
      const image = glyph('ImageShape', family);
      image.setAttribute('width', 22); image.setAttribute('height', 22);
      image.setAttribute('x', x + width - 29); image.setAttribute('y', y + 7);
      group.append(image);
    }
    if (appearance.captions) labelNode(group, node, { x, y, width, height }, 24);
    return group;
  }
  if (bpmnContainer(kind)) {
    if (kind === 'BlackBoxPool') {
      group.append(svg('rect', { ...outline, x, y, width, height }));
      if (appearance.captions) labelNode(group, node, { x, y, width, height }, 0);
      return group;
    }
    const imported=drawioAttributes(node), topHeader=imported.horizontal==='1';
    const header=Math.min(Number(imported.startSize)||44,(topHeader?height:width)*.4);
    const inside = fill;
    group.append(svg('rect', { ...outline, x, y, width, height, fill: inside }),
      svg('rect', { x, y, width: topHeader?width:header, height:topHeader?header:height, fill: stroke, 'fill-opacity': '.15', stroke }));
    if (appearance.captions) {
      const center = { x: x + (topHeader?width:header)/2, y: y + (topHeader?header:height)/2 };
      const fmt={...node.style,...Object.fromEntries(Object.entries(node.details?.text??{}).filter(([,v])=>v!=null))};
      const text = svg('text', { 'text-decoration':decoration(fmt), 'font-style':fmt.italic?'italic':'normal','font-weight':fmt.bold?'bold':'normal','font-family':fontFamily(fmt.font), x: center.x, y: center.y, 'dominant-baseline': 'central',
        'text-anchor': 'middle', 'font-size': fmt.size || 12, fill: fmt.ink || '#213047',
        transform: 'rotate('+(fmt.orientation==='horizontal'?0:-90)+' ' + center.x + ' ' + center.y + ')', 'pointer-events': 'none' });
      text.textContent = caption(node).replace(/\s+/g, ' ');
      textBackground(group,text,fmt.background,node.id);group.append(text);
    }
    return group;
  }
  if (kind === 'Group') {
    group.append(svg('rect', { ...outline, x, y, width, height, rx: 10, fill: 'transparent', 'stroke-dasharray': '9 4 2 4' }));
    if (appearance.captions) labelNode(group, node, { x, y, width, height: 30 }, 0);
    return group;
  }
  if (kind === 'TextAnnotation') {
    group.append(svg('rect', { x, y, width, height, fill: 'transparent' }),
      svg('path', { d: 'M' + (x + 12) + ' ' + y + 'H' + x + 'v' + height + 'h12', fill: 'none', stroke }));
    if (appearance.captions) labelNode(group, node, { x: x + 12, y, width: width - 12, height }, 0);
    return group;
  }
  if (['Conversation', 'SubConversation', 'CallConversation'].includes(kind)) {
    group.append(drawFreeShape({ ...node, kind: 'Hexagon' }, { ...outline, 'stroke-width': kind === 'CallConversation' ? 2.8 : outline['stroke-width'] }));
    if (appearance.captions) labelNode(group, node, { x, y, width, height }, 0);
    return group;
  }
  const isSymbol = (!isBpmn(family) && mode === 'symbol') || family === 'event' || family === 'gateway' || kind.endsWith('Junction');
  const largeIcon = isSymbol && !container;
  const canvasShape = !isSymbol || container;
  const frame = node.kind === 'InteractionFrame';
  const activation = node.kind === 'Activation';
  if (canvasShape) {
    group.append(svg('rect', { x, y, width, height, rx: family === 'activity' ? 10 : 5,
      fill, 'fill-opacity': frame ? '.21' : '1', stroke, 'stroke-width': selected || highlighted ? 2.6 : node.details?.line?.width??1.45 }));
  } else {
    const size = Math.min(width, height);
    if (family === 'gateway') {
      const cx = x + width / 2, cy = y + height / 2, radius = size * .44;
      group.append(svg('path', { d: 'M' + cx + ' ' + (cy - radius) + 'L' + (cx + radius) + ' ' + cy + ' ' + cx + ' ' + (cy + radius) + ' ' + (cx - radius) + ' ' + cy + 'Z',
        fill, stroke, 'stroke-width': selected ? 2.6 : 1.4 }));
    } else if (family === 'event' || kind.endsWith('Junction')) {
      group.append(svg('ellipse', { cx: x + width / 2, cy: y + height / 2, rx: size * .46, ry: size * .46,
        fill, stroke: family === 'event' ? 'none' : stroke, 'stroke-width': selected ? 2.6 : 1.4 }));
    } else {
      group.append(svg('rect', { x: x + (width - size * .88) / 2, y: y + size * .06, width: size * .88, height: size * .88,
        rx: size * .18, fill, stroke, 'stroke-width': selected ? 2.6 : 1.0 }));
    }
    group.append(svg('rect', { x, y, width, height, fill: 'transparent' }));
  }
  const centeredSymbol = largeIcon && !['event', 'gateway'].includes(family) && !kind.endsWith('Junction');
  const size = largeIcon
    ? Math.min(width, height) * (centeredSymbol ? appearance.captions ? .33 : .58 : family === 'event' ? .94 : .78)
    : Math.min(23, width * .4, height * .4);
  const icon = glyph(kind, family);
  icon.setAttribute('width', size);
  icon.setAttribute('height', size);
  const corner = !largeIcon || centeredSymbol && appearance.captions;
  icon.setAttribute('x', corner ? x + width - size - 7 : x + (width - size) / 2);
  icon.setAttribute('y', corner ? y + 6 : y + (height - size) / 2);
  icon.setAttribute('pointer-events', 'none');
  if (!activation) group.append(icon);
  const activityMarker = bpmnActivityMarker(kind);
  if (activityMarker) group.append(svg('path', { d: activityMarker,
    transform: 'translate(' + (x + width / 2 - 8) + ' ' + (y + height - 18) + ')',
    fill: 'none', stroke, 'stroke-width': 1.3, 'pointer-events': 'none' }));
  if (appearance.captions && !activation) {
    if (event || family === 'gateway') {
      const above = event?.phase === 'BoundaryEvent' && parent && y + height / 2 <= parent.y + parent.height / 2;
      labelNode(group, node, { x: x - 48, y: above ? y - 39 : y + height + 1, width: width + 96, height: 40 }, 0);
    } else labelNode(group, node, { x, y, width, height }, Math.min(size + 11, width / 3));
  }
  return group;
}

function fontFamily(key) {
  return ({sans:'Arial, sans-serif',serif:'Georgia, serif',mono:'monospace'})[key]??'system-ui, sans-serif';
}
function textBackground(group,text,color,id){
  if(!color)return;
  const filter=svg('filter',{id:'text-bg-'+id,x:'-3%',y:'-5%',width:'106%',height:'110%'});
  filter.append(svg('feFlood',{'flood-color':color}),svg('feComposite',{in:'SourceGraphic',operator:'over'}));
  group.append(filter);text.setAttribute('filter','url(#text-bg-'+id+')');
}
function labelNode(group, node, frame, iconSpace) {
  const value = caption(node);
  if (!value) return;
  const style = {...node.style,...Object.fromEntries(Object.entries(node.details?.text??{}).filter(([,v])=>v!=null))};
  if(style.orientation==='vertical') {
    const cx=frame.x+frame.width/2,cy=frame.y+frame.height/2;
    const rotated=svg('g',{transform:'rotate(-90 '+cx+' '+cy+')'});
    group.append(rotated);group=rotated;
    frame={x:cx-frame.height/2,y:cy-frame.width/2,width:frame.height,height:frame.width};
  }
  const horizontal = style.horizontal ?? 'center';
  const vertical = style.vertical ?? 'middle';
  const size = style.size ?? 13;
  const lineHeight = size * 1.22;
  const padding = 7;
  const width = Math.max(12, frame.width - padding * 2 - (vertical === 'top' ? iconSpace : 0));
  const maxChars = Math.max(2, Math.floor(width / (size * .59)));
  const maxLines = Math.max(1, Math.floor((frame.height - 8) / lineHeight));
  const lines = [];
  for (const paragraph of value.split(/\r?\n/)) {
    let line = '';
    for (const word of paragraph.trim().split(/\s+/)) {
      if (line && line.length + 1 + word.length > maxChars) { lines.push(line); line = ''; }
      const parts = word.match(new RegExp('.{1,' + maxChars + '}', 'gu')) ?? [];
      for (const part of parts.slice(0, -1)) lines.push(part);
      if (parts.length) line = line ? line + ' ' + parts.at(-1) : parts.at(-1);
    }
    lines.push(line);
  }
  const displayed = lines.slice(0, maxLines);
  if (lines.length > displayed.length) displayed[displayed.length - 1] = displayed.at(-1).slice(0, maxChars - 1) + '…';
  const block = displayed.length * lineHeight;
  const y = vertical === 'top' ? frame.y + padding : vertical === 'bottom'
    ? frame.y + frame.height - block - padding : frame.y + (frame.height - block) / 2;
  const x = frame.x + padding + (horizontal === 'left' ? 0 : horizontal === 'right' ? width : width / 2);
  const fonts = { system: 'system-ui, sans-serif', sans: 'Arial, sans-serif', serif: 'Georgia, serif', mono: 'monospace' };
  const text = svg('text', { x, y: y + size * .94, 'text-anchor': horizontal === 'left' ? 'start' : horizontal === 'right' ? 'end' : 'middle',
    fill: style.ink ?? '#19324f', 'font-family': fonts[style.font] ?? fonts.system,
    'text-decoration':decoration(style), 'font-style':style.italic?'italic':'normal', 'font-size': size, 'font-weight': style.bold ? 700 : 500, 'pointer-events': 'none' });
  const clip = svg('clipPath', { id: 'node-label-' + node.id }, svg('rect', {
    x: frame.x + 2, y: frame.y + 2, width: Math.max(1, frame.width - 4), height: Math.max(1, frame.height - 4)
  }));
  text.setAttribute('clip-path', 'url(#node-label-' + node.id + ')');
  for (const [index, string] of displayed.entries()) {
    const part = svg('tspan', { x, dy: index ? lineHeight : 0 });
    part.textContent = string;
    text.append(part);
  }
  textBackground(group,text,style.background,node.id);
  group.append(clip, text);
}

export function depths(nodes) {
  const index = new Map(nodes.map(node => [node.id, node]));
  const result = new Map();
  for (const node of nodes) {
    const stack = [];
    let item = node;
    while (item && !result.has(item.id) && stack.length <= nodes.length) {
      stack.push(item);
      item = index.get(item.parent);
    }
    let value = item ? result.get(item.id) ?? -1 : -1;
    while (stack.length) result.set(stack.pop().id, ++value);
  }
  return result;
}

export function edgeLayouts(sheet) {
  const nodes = new Map(sheet.nodes.map(node => [node.id, node]));
  const edges = new Map(sheet.links.map(link => [link.id, link]));
  const positions = new Map();
  const lanes = new Map();
  const offsets = new Map();
  let order = 0;
  for (const link of sheet.links) {
    const pair = [link.source, link.target].sort().join('/');
    const lane = lanes.get(pair) ?? 0;
    lanes.set(pair, lane + 1);
    offsets.set(link.id, { sequenceIndex: message(link.kind) ? order++ : 0,
      offset: (lane % 2 === 0 ? -1 : 1) * Math.ceil(lane / 2) * 8 });
  }
  const pointNode = (id, edge) => {
    const point = midpoint(edge.points);
    return { id, x: point.x - 1, y: point.y - 1, width: 2, height: 2, name: edges.get(id).name };
  };
  const pending = new Map(edges);
  while (pending.size) {
    let progress = false;
    for (const [id, link] of pending) {
      const from = nodes.get(link.source) ?? (positions.has(link.source) ? pointNode(link.source, positions.get(link.source)) : null);
      const to = nodes.get(link.target) ?? (positions.has(link.target) ? pointNode(link.target, positions.get(link.target)) : null);
      if (!from || !to) continue;
      const { sequenceIndex, offset } = offsets.get(link.id);
      const geometry = linkGeometry(link, from, to, routing(sheet.appearance), offset, sequenceIndex, sheet.nodes);
      positions.set(id, { ...geometry, from, to, sequenceIndex, offset });
      pending.delete(id);
      progress = true;
    }
    if (!progress) break;
  }
  return positions;
}

export function drawing(sheet, selection = new Set(), hover = null, layouts = null) {
  const scene = svg('g', { 'font-family': 'system-ui, sans-serif' });
  if (!sheet) return scene;
  const parents = new Set([...sheet.nodes.map(node => node.parent).filter(Boolean),
    ...sheet.nodes.filter(node => node.kind === 'InteractionFrame').map(node => node.id)]);
  const byParent = new Map();
  for (const node of sheet.nodes) {
    if (!byParent.has(node.parent ?? null)) byParent.set(node.parent ?? null, []);
    byParent.get(node.parent ?? null).push(node);
  }
  for (const list of byParent.values()) list.sort((a, b) => (a.details?.z ?? 0) - (b.details?.z ?? 0));
  const nodeIndex = new Map(sheet.nodes.map(node => [node.id, node]));
  const draw = node => drawNode(node, sheet.appearance, selection.has(node.id), parents.has(node.id), hover === node.id, nodeIndex.get(node.parent));
  const stack = [...(byParent.get(null) ?? [])].reverse();
  const ordered = [];
  const seen = new Set();
  while (stack.length) {
    const node = stack.pop();
    if (seen.has(node.id)) continue;
    seen.add(node.id);
    ordered.push(node);
    stack.push(...[...(byParent.get(node.id) ?? [])].reverse());
  }
  for (const node of sheet.nodes) if (!seen.has(node.id)) ordered.push(node);
  // Parents paint before descendants. Peer branches retain their stacking order.
  const containers=new Map();
  for (const node of ordered) {
    const group=containers.get(node.parent)??scene;
    group.append(draw(node));
    if(parents.has(node.id)){
      const id='children-'+node.id;
      const children=svg('g',{'clip-path':'url(#'+id+')'});
      group.append(svg('clipPath',{id},svg('rect',{x:node.x,y:node.y,width:node.width,height:node.height})),children);
      containers.set(node.id,children);
    }
  }
  const edgeReferences = new Set(sheet.links.flatMap(link => [link.source, link.target]));
  for (const [index, link] of sheet.links.entries()) {
    const layout = (layouts ??= edgeLayouts(sheet)).get(link.id);
    if (!layout) continue;
    const { from, to, points, sequenceIndex, offset } = layout;
    if ((from.parent === to.id || to.parent === from.id) && !edgeReferences.has(link.id) && !selection.has(link.id)) continue;
    scene.append(drawLink(link, sheet.appearance, selection.has(link.id), index, sequenceIndex, offset, points));
  }
  return scene;
}

export function moveBranch(sheet, id, dx, dy) {
  const affected = ancestry(sheet.nodes, id);
  for (const node of sheet.nodes) {
    if (affected.has(node.id)) {
      node.x += dx;
      node.y += dy;
    }
  }
}

export function expandContainers(sheet, id) {
  const index = new Map(sheet.nodes.map(node => [node.id, node]));
  let node = index.get(id);
  while (node?.parent) {
    const parent = index.get(node.parent);
    if (!parent) break;
    if (node.kind.endsWith('BoundaryEvent') && parent.family === 'activity') { node = parent; continue; }
    const left = Math.min(parent.x, node.x - 13);
    const top = Math.min(parent.y, node.y - 29);
    parent.width = Math.max(parent.x + parent.width, node.x + node.width + 14) - left;
    parent.height = Math.max(parent.y + parent.height, node.y + node.height + 25) - top;
    parent.x = left;
    parent.y = top;
    node = parent;
  }
}

function groupPositions(nodes, groups, horizontal, spacing, place) {
  const origin = bounds(nodes);
  let main = horizontal ? origin.x : origin.y;
  for (const [, group] of groups) {
    let cross = horizontal ? origin.y : origin.x;
    let extent = 0;
    for (const node of group) {
      place(node, horizontal ? main : cross, horizontal ? cross : main);
      cross += (horizontal ? node.height + GAP : node.width) + spacing;
      extent = Math.max(extent, horizontal ? node.width : node.height + GAP);
    }
    main += extent + spacing;
  }
}

function flowGroups(sheet, nodes) {
  const ids = new Set(nodes.map(node => node.id));
  const links = sheet.links.filter(link => ['SequenceFlow', 'ConditionalSequenceFlow', 'DefaultSequenceFlow', 'Flow', 'Triggering'].includes(link.kind)
    && ids.has(link.source) && ids.has(link.target) && link.source !== link.target);
  const outgoing = new Map(nodes.map(node => [node.id, []]));
  const indegree = new Map(nodes.map(node => [node.id, 0]));
  const rank = new Map(nodes.map(node => [node.id, 0]));
  for (const link of links) {
    outgoing.get(link.source).push(link.target);
    indegree.set(link.target, indegree.get(link.target) + 1);
  }
  const pending = new Set(ids);
  const queue = nodes.map(node => node.id).filter(id => indegree.get(id) === 0);
  // A back-edge in a process must not prevent layout of the rest of the flow.
  while (pending.size) {
    if (!queue.length) queue.push(pending.values().next().value);
    const id = queue.shift();
    if (!pending.delete(id)) continue;
    for (const other of outgoing.get(id)) {
      if (!pending.has(other)) continue;
      rank.set(other, Math.max(rank.get(other), rank.get(id) + 1));
      indegree.set(other, indegree.get(other) - 1);
      if (indegree.get(other) === 0) queue.push(other);
    }
  }
  const levels = new Map();
  for (const node of nodes) {
    const level = rank.get(node.id);
    if (!levels.has(level)) levels.set(level, []);
    levels.get(level).push(node);
  }
  return [...levels].sort(([a], [b]) => a - b);
}

export function arrange(sheet, selection, command, layerOrder) {
  const mode = ['grid', 'layers', 'layers-compact', 'layers-aligned', 'layers-columns', 'flow', 'sequence'].includes(command);
  const ids = new Set(selection.size ? selection : mode ? sheet.nodes.filter(node => !node.parent).map(node => node.id) : []);
  if(command==='size') {
    const index=new Map(sheet.nodes.map(n=>[n.id,n]));
    const [first,...rest]=[...ids].map(id=>index.get(id)).filter(Boolean);
    for(const n of rest){n.width=first.width;n.height=first.height}
    return rest.length>0;
  }
  const parentById = new Map(sheet.nodes.map(node => [node.id, node.parent]));
  const nodes = sheet.nodes.filter(node => {
    if (!ids.has(node.id)) return false;
    for (let parent = node.parent; parent; parent = parentById.get(parent)) {
      if (ids.has(parent)) return false;
    }
    return true;
  });
  if (nodes.length < 2) return false;
  const place = (node, x, y) => moveBranch(sheet, node.id, snap(x, false) - node.x, snap(y, false) - node.y);
  const frame = bounds(nodes);
  const spacing = sheet.appearance.spacing;
  if (command === 'grid') {
    const columns = Math.ceil(Math.sqrt(nodes.length));
    const width = Math.max(...nodes.map(node => node.width)) + spacing;
    const height = Math.max(...nodes.map(node => node.height)) + GAP + spacing;
    nodes.forEach((node, i) => place(node, frame.x + i % columns * width, frame.y + Math.floor(i / columns) * height));
  } else if (command.startsWith('layers')) {
    const standard = ['business', 'application', 'technology'];
    const order = [...standard, ...layerOrder.filter(family => !standard.includes(family))];
    const layers = new Map(order.map(family => [family, []]));
    for (const node of nodes) layers.get(node.family)?.push(node);
    const rows = [...layers].filter(([, row]) => row.length);
    if (command === 'layers-aligned') {
      const width = Math.max(...nodes.map(node => node.width)) + spacing;
      let y = frame.y;
      for (const [, row] of rows) {
        row.sort((a, b) => a.x - b.x);
        row.forEach((node, i) => place(node, frame.x + i * width, y));
        y += Math.max(...row.map(node => node.height)) + GAP + spacing;
      }
    } else {
      for (const [, row] of rows) row.sort((a, b) => a.x - b.x);
      groupPositions(nodes, rows, command === 'layers-columns', command === 'layers-compact' ? 18 : spacing, place);
    }
  } else if (command === 'sequence') {
    const participants = nodes.filter(node => ['Lifeline', 'SequenceActor'].includes(node.kind)).sort((a, b) => a.x - b.x);
    if (participants.length < 2) return false;
    const position = bounds(participants);
    let x = position.x;
    for (const node of participants) {
      place(node, x, position.y);
      x += node.width + spacing;
    }
  } else if (command === 'flow') {
    const ranks = flowGroups(sheet, nodes);
    if (ranks.length === 1) {
      return arrange(sheet, new Set(nodes.map(node => node.id)), 'grid', layerOrder);
    }
    groupPositions(nodes, ranks, true, spacing, place);
  } else if (command === 'horizontal' || command === 'vertical') {
    const horizontal = command === 'horizontal';
    const key = horizontal ? 'x' : 'y';
    const dimension = horizontal ? 'width' : 'height';
    const ordered = [...nodes].sort((a, b) => a[key] - b[key]);
    const sum = ordered.reduce((result, node) => result + node[dimension], 0);
    const end = Math.max(...nodes.map(node => node[key] + node[dimension]));
    const gap = Math.max(12, (end - frame[key] - sum) / (nodes.length - 1));
    let at = frame[key];
    for (const node of ordered) {
      place(node, horizontal ? at : node.x, horizontal ? node.y : at);
      at += node[dimension] + gap;
    }
  } else {
    for (const node of nodes) {
      if (command === 'left') place(node, frame.x, node.y);
      if (command === 'top') place(node, node.x, frame.y);
      if (command === 'hcenter') place(node, node.x, frame.y + (frame.height - GAP - node.height) / 2);
      if (command === 'vcenter') place(node, frame.x + (frame.width - node.width) / 2, node.y);

    }
  }
  for (const node of nodes) expandContainers(sheet, node.id);
  return true;
}

export function canNest(node, parent) {
  if (!node || !parent) return false;
  if (parent.kind === 'Grouping' || parent.kind === 'GroupFrame') return true;
  if (notation(node.family) === 'archimate' && notation(parent.family) === 'archimate') return true;
  if (notation(node.family) !== 'bpmn' || notation(parent.family) !== 'bpmn') return false;
  if (['Pool', 'BlackBoxPool'].includes(node.kind)) return false;
  if (['Pool', 'Lane', 'Group', 'SubProcess', 'EventSubProcess', 'Transaction', 'AdHocSubProcess'].includes(parent.kind)) return true;
  return node.kind.endsWith('BoundaryEvent') && parent.family === 'activity';
}

export async function png(sheet) {
  const frame = bounds(sheet.nodes);
  const padding = 85;
  const width = Math.ceil(frame.width + padding * 2), height = Math.ceil(frame.height + padding * 2);
  const x = frame.x - padding, y = frame.y - padding;
  const root = svg('svg', { width, height, viewBox: [x, y, width, height].join(' ') },
    svg('rect', { x, y, width, height, fill: '#ffffff' }), drawing(sheet));
  const source = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(root)], { type: 'image/svg+xml' }));
  try {
    const image = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = source;
    });
    const scale = Math.min(2, 6400 / Math.max(width, height), Math.sqrt(16_000_000 / (width * height)));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not generate PNG.')), 'image/png'));
  } finally {
    URL.revokeObjectURL(source);
  }
}
