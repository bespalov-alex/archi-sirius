import {documentCard} from './document-card.js';
import {decorateSequence,loadSequenceIcons,sequenceGlyph} from './sequence-graphics.js';
import {lifeline} from './geometry.js';
import {t} from './i18n.js';
import { glyph, imagePlaceholder, isBpmn, notation, svg, title, tone } from './notation.js';
import { linkGeometry, midpoint, message, participant, snap } from './geometry.js';
import { gridStep, gridCeil, setGridStep } from './lattice.js';
import { routePath } from './routing.js';
import { bpmnActivityMarker, bpmnContainer, eventSpec } from './bpmn.js';
import { drawFreeShape, drawioAttributes } from './free-shapes.js';

const GAP = 21;
export const caption = item => (item?.kind==='Note' && item.details?.label!=null || item?.details?.label?.trim()) ? item.details.label : item?.name ?? '';
export const routing = appearance => appearance.routing ?? (appearance.orthogonal ? 'orthogonal' : 'straight');
export function bounds(nodes) {
  if (!nodes.length) return { x: 0, y: 0, width: 600, height: 380 };
  const x = Math.min(...nodes.map(node => node.x));
  const y = Math.min(...nodes.map(node => node.y));
  return { x, y, width: Math.max(...nodes.map(node => node.x + node.width)) - x,
    height: Math.max(...nodes.map(node => node.y + node.height + GAP)) - y };
}
export function measure(family, kind) {
  const base = baseSize(family, kind);
  const even = size => Math.max(2, Math.round(size / (2 * gridStep)) * 2) * gridStep;
  return {width:even(base.width),height:even(base.height)};
}
function baseSize(family, kind) {
  if(family==="markdown"||family==="erd")return {width:216,height:120};
  if (lifeline({kind})) return { width: 132, height: 330 };
  if (kind === 'Activation') return { width: 22, height: 110 };
  if (kind === 'InteractionFrame') return { width: 286, height: 176 };
  if (kind === 'Pool') return { width: 660, height: 308 };
  if (kind === 'VisualGroup') return {width:288,height:176};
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
  return svg('marker', { id, markerUnits: 'userSpaceOnUse', markerWidth: 14.85, markerHeight: 14.85, refX: 9, refY: 5, orient: 'auto-start-reverse', viewBox: '0 0 10 10' },
    svg('path', { d: geometry.d, stroke: color, fill: geometry.fill, 'stroke-width': 1.05, 'stroke-linejoin': 'round' }));
}

function decoration(format) {
  return [format.underline && 'underline',format.strike && 'line-through'].filter(Boolean).join(' ') || 'none';
}

const overlap=(a,b)=>Math.max(0,Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x))
  * Math.max(0,Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y));

export function externalLabelKind(node) {
  if(!node)return null;
  if(node.family==='activity')return 'optional';
  if(node.family==='gateway' || node.family==='event' || ['DataObjectReference','CollectionDataObject','DataStoreReference','DataInput','DataOutput'].includes(node.kind))return 'external';
  return null;
}

function drawExternalLabel(group,node,occupied,parent) {
  const style=textStyle(node), placement=style.placement??{}, size=style.size??13;
  const lineWidth=placement.width??Math.max(88,Math.min(180,node.width+82));
  const lines=wrapText(caption(node),metrics(style),()=>lineWidth);
  let width=lineWidth+14,height=Math.ceil(lines.length*size*1.22)+14;
  if(style.orientation==='vertical')[width,height]=[height,width];
  const cx=node.x+(node.width-width)/2, cy=node.y+(node.height-height)/2;
  const sides={bottom:[cx,node.y+node.height],top:[cx,node.y-height],left:[node.x-width,cy],right:[node.x+node.width,cy]};
  const preferTop=node.kind.endsWith('BoundaryEvent') && parent && node.y+node.height/2<=parent.y+parent.height/2;
  let side=placement.side;
  if(!Object.hasOwn(sides,side)) {
    const order=preferTop?['top','bottom','right','left']:Object.keys(sides);
    side=order.reduce((best,key)=>{
      const [x,y]=sides[key],score=occupied.reduce((s,obj)=>s+overlap({x,y,width,height},obj),0);
      return score<best.score?{key,score}:best;
    },{score:Infinity}).key;
  }
  const [x,y]=sides[side],box={x:x+(placement.dx??0),y:y+(placement.dy??0),width,height};
  const label=svg('g',{'data-label-node':node.id,'data-side':side,style:'cursor:move'});
  labelNode(label,node,box,0,true);
  for(const text of label.querySelectorAll('text'))text.setAttribute('pointer-events','all');
  group.append(label);
  return box;
}

function drawLink(link, appearance, selected, index, sequenceIndex, offset, points,occupied) {
  const imported = link.kind === 'Association' ? drawioAttributes(link) : {};
  const line = link.details?.line ?? {};
  const color = line.color ?? ( /^#[0-9a-f]{6}$/i.test(imported.strokeColor) ? imported.strokeColor : 'var(--connector-ink, #4c6481)');
  const d = routePath(points, routing(appearance) === 'smooth' && !message(link.kind));
  const format=link.details?.text??{};
  const placement=format.placement??{}, size=format.size??12;
  const value=caption(link);
  const lines=placement.width?wrapText(value,metrics({...format,size}),()=>placement.width):value.split(/\r?\n/);
  const mid=midpoint(points,format.position??.5);
  if(value && format.position==null && placement.dx==null && placement.dy==null){
    const width=Math.max(1,...lines.map(metrics({...format,size}))),height=lines.length*size*1.2;
    const anchor=({left:0,right:1})[format.horizontal]??.5;
    const candidates=[0,-height-4,height+8];
    const boxes=candidates.map(dy=>({x:mid.x-anchor*width,y:mid.y-size-6+dy,width,height}));
    const scores=boxes.map(box=>occupied.reduce((s,obj)=>s+overlap(box,obj),0));
    const i=scores.indexOf(Math.min(...scores));
    mid.y+=candidates[i];occupied.push(boxes[i]);
  } else {mid.x+=placement.dx??0;mid.y+=placement.dy??0}

  const group = svg('g', { 'data-link': link.id, opacity:line.opacity ?? 1, 'data-sequence-index': sequenceIndex, 'data-offset': offset, 'aria-label': title(link.kind) + (caption(link) ? ': ' + caption(link) : '') });
  const path = svg('path', { d, fill: 'none', stroke: color, 'stroke-width': line.width ?? 2 });
  const dashed = ['Realization', 'Access', 'Influence', 'Flow', 'MessageFlow', 'CrossNotationLink', 'ReturnMessage', 'CreateMessage', 'Trace', 'Supports', 'Implements'];
  if (dashed.includes(link.kind) || imported.dashed === '1') path.setAttribute('stroke-dasharray', '6 4');
  if (link.kind === 'DataAssociation' || link.kind === 'ConversationLink') path.setAttribute('stroke-dasharray', '2 4');
  if (line.pattern === 'solid') path.removeAttribute('stroke-dasharray');
  else if (line.pattern === 'dashed' || line.pattern === 'dotted') path.setAttribute('stroke-dasharray',line.pattern === 'dashed' ? '7 4' : '2 4');
  if (selected) group.append(svg('path',{d, fill:'none', stroke:'#91afff', 'stroke-width':(line.width ?? 2)+4}));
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
  const sequence=link.details?.sequence;
  if(sequence?.op){
    const op=sequence.op.replace(/\[[^\]]*\]|#[\w]+(?::[\d.]+)?|:[\d.]+/g,'');
    if(op.includes('--') && !line.pattern)path.setAttribute('stroke-dasharray','6 4');
    const head=points.at(-1);
    if(/^x|x$/i.test(sequence.op)){
      path.removeAttribute('marker-end');
      group.append(svg('path',{d:'M'+(head.x-5)+' '+(head.y-5)+'l10 10m0 -10l-10 10',stroke:color,'stroke-width':2}));
    }else if(op.includes('<')&&op.includes('>')){
      group.append(marker(shapeId+'-reverse',color,{d:'M9 1 0 5 9 9',fill:'none'}));path.setAttribute('marker-start','url(#'+shapeId+'-reverse)');
    }
  }
  const hint = svg('title');
  hint.textContent = message(link.kind) ? t('drag.to.move.the.message.in.time') : t('control.drag.to.move.this.segment');
  group.append(path, svg('path', { d, stroke: 'transparent', 'stroke-width': 13, fill: 'none' }, hint));
  if(link.kind==='EntityRelationship'){
    for(const [side,p] of [['source',points[0]],['target',points.at(-1)]]){
      const label=svg('text',{x:p.x+4,y:p.y-4,fill:color,'font-size':11});label.textContent=link.details?.attributes?.[side]??'1';group.append(label);
    }
  }
  if (caption(link)) {
    const label = svg('text', { x: mid.x, y: mid.y - 6, 'text-anchor': ({left:'start',right:'end'})[format.horizontal]??'middle', fill: format.ink??color, stroke: 'var(--label-halo, #f9fbfd)',
      'stroke-width': 4, 'paint-order': 'stroke', 'stroke-linejoin': 'round', 'font-size': format.size??12, 'font-weight': format.bold?'bold':'normal', 'text-decoration':decoration(format), 'font-style':format.italic?'italic':'normal', 'font-family':fontFamily(format.font), 'data-label-link':link.id });
    const labelTip=svg('title');labelTip.textContent=t('drag.to.move.the.relationship.label');label.append(labelTip);
    if(format.orientation==='vertical')label.setAttribute('transform','rotate(-90 '+mid.x+' '+(mid.y-6)+')');
    lines.forEach((line, i) => {
      const span = svg('tspan', { x: mid.x, dy: i ? (format.size??12)*1.2 : 0 });
      span.textContent = (i===0 && sequence?.number ? sequence.number+'. ':'')+line;
      label.append(span);
    });
    textBackground(group,label,format.background,link.id);
    group.append(label);
  }
  if(sequence)decorateSequence(group,link);
  return group;
}

function drawNode(node, appearance, selected, container, highlighted, parent, doc,figure) {
  const { x, y, width, height, kind, family } = node;
  const mode = node.presentation || appearance.mode;
  const [defaultFill, border] = tone(family,kind);
  const event = family === 'event' ? eventSpec(kind) : null;
  const fill = node.style?.fill || defaultFill;
  const stroke = node.details?.line?.color ?? border;
  const group = svg('g', { 'data-node': node.id, opacity:node.details?.line?.opacity ?? 1, 'aria-label': node.name + ' (' + title(kind) + ')' });
  if(family==="erd" || family==="markdown" && mode!=="symbol")return documentCard(group,node,doc,fill,stroke,figure);
  if (lifeline({kind})) {
    const cx = x + width / 2;
    group.append(svg('rect', { x: cx - 7, y: y + 43, width: 14, height: Math.max(1, height - 43), fill: 'transparent' }),
      svg('path', { d: 'M' + cx + ' ' + (y + 43) + 'V' + (y + height), stroke, 'stroke-width': 1.5, 'stroke-dasharray': '6 4' }),
      svg('rect', { x, y, width, height: Math.min(height, 44), rx: 5, fill, stroke, 'stroke-width': node.details?.line?.width ?? (selected ? 2.6 : 1.45) }));
    const data=node.details?.sequence??{},line=group.querySelector('path');
    if(data.lifelineStyle){
      const color=data.lifelineStyle.match(/#([\w]+)/)?.[1];if(color)line.setAttribute('stroke',/^[a-f\d]{6}$/i.test(color)?'#'+color:color);
      const width=data.lifelineStyle.match(/;([\d.]+)/)?.[1];if(width)line.setAttribute('stroke-width',width);
      if(data.lifelineStyle.includes('solid'))line.removeAttribute('stroke-dasharray');
    }
    if(data.bottom==='true'){group.append(svg('rect',{x,y:y+height-40,width,height:40,rx:4,fill,stroke}));labelNode(group,node,{x,y:y+height-40,width,height:40},0)}
    if(kind==='SequenceGate'){group.replaceChildren(svg('circle',{cx,cy:y+height/2,r:5,fill:stroke}));return group}
    const icon=kind==='SequenceIcon'?sequenceGlyph(node,glyph(kind,family)):glyph(kind,family);
    const size=Math.max(1,Math.min(15,width-10,height-12));
    for (const [key, value] of Object.entries({ x: x + width - size - 5, y: y + 6, width: size, height: size })) icon.setAttribute(key, value);
    group.append(icon);
    if (appearance.captions) labelNode(group, node, { x, y, width, height: Math.min(height,44) }, icon);
    return group;
  }
  if(['SequenceDivider','SequenceBranch','SequenceBox','SequenceReference','SequenceGroup','SequenceLifetime'].includes(kind)){
    const data=node.details?.sequence??{};
    if(kind==='SequenceLifetime'){
      if(data.statement!=='destroysilent' && data.statement!=='create')group.append(svg('path',{d:'M'+x+' '+y+'l'+width+' '+height+'m0 -'+height+'l-'+width+' '+height,stroke,'stroke-width':2}));
      group.append(svg('rect',{x,y,width,height,fill:'transparent'}));return group;
    }
    if(kind==='SequenceDivider'||kind==='SequenceBranch'){
      group.append(svg('line',{x1:x,x2:x+width,y1:y+1,y2:y+1,stroke,'stroke-dasharray':kind==='SequenceBranch'?'5 3':'none'}));
      if(kind==='SequenceDivider')group.append(svg('line',{x1:x,x2:x+width,y1:y+4,y2:y+4,stroke}));
    }else group.append(svg('rect',{x,y,width,height,rx:data.statement==='rbox'?10:1,fill,'fill-opacity':kind==='SequenceGroup'?.15:1,stroke}));
    if(kind==='SequenceReference')group.append(svg('path',{d:'M'+x+' '+(y+15)+'h26l5-6v-9',fill:'none',stroke}));
    labelNode(group,node,{x,y,width,height:kind==='SequenceGroup'?28:height},0);return group;
  }
  const tooltip = svg('title');
  tooltip.textContent = node.name + ' · ' + title(kind);
  group.append(tooltip);
  if(mode==='symbol'&&notation(family)==='archimate' && !kind.endsWith('Junction')){
    group.append(svg('rect',{x,y,width,height,fill:'transparent'}));
    const symbol=glyph(kind,family),labelHeight=appearance.captions?Math.min(height*.32,(textStyle(node).size??13)*1.8):0;
    for(const [k,v] of Object.entries({x,y,width,height:height-labelHeight}))symbol.setAttribute(k,v);
    const ink=symbol.firstElementChild;
    ink.setAttribute('fill',fill);ink.setAttribute('stroke',stroke);
    if(node.details?.line?.width!=null)ink.setAttribute('stroke-width',node.details.line.width*24/Math.max(1,Math.min(width,height-labelHeight)));
    group.append(symbol);
    if(labelHeight)labelNode(group,node,{x,y:y+height-labelHeight,width,height:labelHeight},0,true);return group;
  }
  const outline = { fill, stroke, 'stroke-width': node.details?.line?.width ?? (selected || highlighted ? 2.6 : 1.45) };
  if (notation(family) === 'free') {
    group.append(drawFreeShape(node, outline));
    const image = kind === 'ImageShape' ? imagePlaceholder() : null;
    if (image) {
      image.setAttribute('width', 22); image.setAttribute('height', 22);
      image.setAttribute('x', x + width - 29); image.setAttribute('y', y + 7);
      group.append(image);
    }
    if (appearance.captions) labelNode(group, node, { x, y, width, height }, image,
      ['Text', 'GroupFrame'].includes(kind) || (!node.style?.fill && drawioAttributes(node).fillColor === 'none'));
    return group;
  }
  if (bpmnContainer(kind)) {
    if (kind === 'BlackBoxPool') {
      group.append(svg('rect', { ...outline, x, y, width, height }));
      if (appearance.captions) labelNode(group, node, { x, y, width, height }, 0);
      return group;
    }
    const imported=drawioAttributes(node),topHeader=imported.horizontal==='1';
    const fmt=textStyle(node);
    const orientation=fmt.orientation??(topHeader?'horizontal':'vertical');
    const label={...node,details:{...node.details,text:{...node.details?.text,orientation}}};
    const header=Math.min(swimlaneHeader(node,width,height),(topHeader?height:width));
    group.append(svg('rect',{...outline,x,y,width,height}),
      svg('rect',{x,y,width:topHeader?width:header,height:topHeader?header:height,fill:stroke,'fill-opacity':'.15',stroke}));
    if(appearance.captions)labelNode(group,label,{x,y,width:topHeader?width:header,height:topHeader?header:height},0);
    return group;
  }
  if (kind === 'Group') {
    group.append(svg('rect', { ...outline, x, y, width, height, rx: 10, fill: 'transparent', 'stroke-dasharray': '9 4 2 4' }));
    if (appearance.captions) labelNode(group,node,{x,y,width,height},0);
    return group;
  }
  if (kind === 'TextAnnotation') {
    group.append(svg('rect', { x, y, width, height, fill: 'transparent' }),
      svg('path', { d: 'M' + (x + 12) + ' ' + y + 'H' + x + 'v' + height + 'h12', fill: 'none', stroke, 'stroke-width':outline['stroke-width'] }));
    if (appearance.captions) labelNode(group, node, { x: x + 12, y, width: width - 12, height }, 0);
    return group;
  }
  if (['Conversation', 'SubConversation', 'CallConversation'].includes(kind)) {
    group.append(drawFreeShape({ ...node, kind: 'Hexagon' }, { ...outline, 'stroke-width': node.details?.line?.width ?? (kind === 'CallConversation' ? 2.8 : outline['stroke-width']) }));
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
      fill, 'fill-opacity': frame ? '.21' : '1', stroke, 'stroke-width': node.details?.line?.width ?? (selected || highlighted ? 2.6 : 1.45) }));
  } else {
    const size = Math.min(width, height);
    if (family === 'gateway') {
      const cx = x + width / 2, cy = y + height / 2, radius = size * .44;
      group.append(svg('path', { d: 'M' + cx + ' ' + (cy - radius) + 'L' + (cx + radius) + ' ' + cy + ' ' + cx + ' ' + (cy + radius) + ' ' + (cx - radius) + ' ' + cy + 'Z',
        fill, stroke, 'stroke-width': node.details?.line?.width ?? (selected ? 2.6 : 1.4) }));
    } else if (family === 'event' || kind.endsWith('Junction')) {
      group.append(svg('ellipse', { cx: x + width / 2, cy: y + height / 2, rx: size * .46, ry: size * .46,
        fill, stroke: family === 'event' ? 'none' : stroke, 'stroke-width': node.details?.line?.width ?? (selected ? 2.6 : 1.4) }));
    } else {
      group.append(svg('rect', { x: x + (width - size * .88) / 2, y: y + size * .06, width: size * .88, height: size * .88,
        rx: size * .18, fill, stroke, 'stroke-width': node.details?.line?.width ?? (selected ? 2.6 : 1.0) }));
    }
    group.append(svg('rect', { x, y, width, height, fill: 'transparent' }));
  }
  const centeredSymbol = largeIcon && !['event', 'gateway'].includes(family) && !kind.endsWith('Junction');
  const size = largeIcon
    ? Math.min(width, height) * (centeredSymbol ? appearance.captions ? .33 : .58 : family === 'event' ? .94 : .78)
    : Math.max(1, Math.min(23, width - 14, height - 12));
  const icon = glyph(kind, family);
  if (event && (node.details?.line?.color || node.details?.line?.width != null)) {
    for (const ring of icon.querySelectorAll('g > circle')) {
      ring.setAttribute('stroke', stroke);
      if (node.details.line.width != null) ring.setAttribute('stroke-width', node.details.line.width * 24 / size);
    }
  }
  icon.setAttribute('width', size);
  icon.setAttribute('height', size);
  const corner = !largeIcon || centeredSymbol && appearance.captions;
  icon.setAttribute('x', corner ? x + width - size - Math.min(7,(width-size)/2) : x + (width - size) / 2);
  icon.setAttribute('y', corner ? y + Math.min(6,(height-size)/2) : y + (height - size) / 2);
  icon.setAttribute('pointer-events', 'none');
  if (!activation) group.append(icon);
  const activityMarker = bpmnActivityMarker(kind);
  if (activityMarker) group.append(svg('path', { d: activityMarker,
    transform: 'translate(' + (x + width / 2 - 8) + ' ' + (y + height - 18) + ')',
    fill: 'none', stroke, 'stroke-width': 1.3, 'pointer-events': 'none' }));
  if (appearance.captions && !activation) {
    if (event || family === 'gateway' || kind.endsWith('Junction')) {
      const above = event?.phase === 'BoundaryEvent' && parent && y + height / 2 <= parent.y + parent.height / 2;
      const style=textStyle(node),size=style.size??13;
      const lines=wrapText(caption(node),metrics(style),()=>Math.max(8,width+82));
      const labelHeight=Math.max(40,lines.length*size*1.22+14);
      labelNode(group,node,{x:x-48,y:above?y-labelHeight:y+height+1,width:width+96,height:labelHeight},0,true);
    } else {
      const header=appearance.typeNames && notation(family)==='archimate' && width>=64 && textStyle(node).vertical==='top' ? 15 : 0;
      labelNode(group,node,{x,y:y+header,width,height:Math.max(1,height-header)},corner?icon:null);
    }
  }
  return group;
}

function fontFamily(key) {
  return ({system:'system-ui, sans-serif',sans:'Arial, sans-serif',serif:'Georgia, serif',mono:'monospace'})[key]??(key?JSON.stringify(key):'system-ui, sans-serif');
}
function textBackground(group,text,color,id){
  if(!color)return;
  const filter=svg('filter',{id:'text-bg-'+id,x:'-3%',y:'-5%',width:'106%',height:'110%'});
  filter.append(svg('feFlood',{'flood-color':color}),svg('feComposite',{in:'SourceGraphic',operator:'over'}));
  group.append(filter);text.setAttribute('filter','url(#text-bg-'+id+')');
}
let measureContext;
function metrics(style) {
  measureContext ??= document.createElement('canvas').getContext('2d');
  measureContext.font = (style.italic?'italic ':'')+(style.bold?'700 ':'500 ')+(style.size??13)+'px '+fontFamily(style.font);
  return text => measureContext.measureText(text).width;
}
function wrapText(value, measure, available) {
  const lines=[];
  for(const paragraph of value.split(/\r?\n/)){
    let line='';
    for(const word of paragraph.trim().split(/\s+/u)){
      const next=line?line+' '+word:word;
      if(measure(next)<=available(lines.length)){line=next;continue}
      if(line){lines.push(line);line=''}
      for(const ch of word){
        if(line && measure(line+ch)>available(lines.length)){lines.push(line);line=''}
        line+=ch;
      }
    }
    lines.push(line);
  }
  return lines;
}
function textStyle(node) {
  return {...node.style,...Object.fromEntries(Object.entries(node.details?.text??{}).filter(([,v])=>v!=null))};
}
function swimlaneHeader(node,width,height) {
  const style=textStyle(node),size=style.size??13,imported=drawioAttributes(node);
  const top=imported.horizontal==='1',vertical=(style.orientation??(top?'horizontal':'vertical'))==='vertical';
  const measure=metrics(style);
  const along=Math.max(8,(top?width:height)-14);
  const lines=wrapText(caption(node),measure,()=>along);
  const extent=top!==vertical ? lines.length*size*1.22+14 :
    Math.max(1,...caption(node).split(/\r?\n/).map(measure))+14;
  return Math.max(Number(imported.startSize)||44,extent);
}
function labelNode(group, node, frame, icon, onCanvas = false) {
  const value = caption(node);
  if (!value) return;
  const style=textStyle(node);
  let iconBox;
  if (icon) {
    const left = Number(icon.getAttribute('x')) - frame.x;
    const top = Number(icon.getAttribute('y')) - frame.y;
    const width = Number(icon.getAttribute('width')), height = Number(icon.getAttribute('height'));
    iconBox = style.orientation === 'vertical'
      ? {left:frame.height-top-height, top:left, bottom:left+width}
      : {left, top, bottom:top+height};
  }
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
  const measure=metrics(style);
  const inset = i => {
    if (!iconBox || vertical !== 'top') return 0;
    const top = padding + i * lineHeight, gap = 2;
    if (top >= iconBox.bottom + gap || top + lineHeight <= iconBox.top - gap) return 0;
    return Math.max(0, frame.width - padding - iconBox.left + gap);
  };
  const available=i=>Math.max(1,frame.width-2*padding-inset(i)*(horizontal==='center'?2:1));
  const maxLines=Math.max(1,Math.floor((frame.height-8)/lineHeight));
  const lines=wrapText(value,measure,available);
  const displayed=lines.slice(0,maxLines);
  if(lines.length>displayed.length){
    let last=displayed.at(-1);
    while(last && measure(last+'…')>available(maxLines-1))last=last.slice(0,-1);
    displayed[maxLines-1]=last+'…';
  }
  const block = displayed.length * lineHeight;
  const y = vertical === 'top' ? frame.y + padding : vertical === 'bottom'
    ? frame.y + frame.height - block - padding : frame.y + (frame.height - block) / 2;
  const lineX=i=>horizontal==='center'?frame.x+frame.width/2:horizontal==='left'?frame.x+padding:frame.x+frame.width-padding-inset(i);
  const x=lineX(0);
  const text = svg('text', { x, y: y + size * .94, 'text-anchor': horizontal === 'left' ? 'start' : horizontal === 'right' ? 'end' : 'middle',
    fill: style.ink ?? (onCanvas && !node.parent && !style.background ? 'var(--canvas-label, #19324f)' : '#19324f'), 'font-family': fontFamily(style.font),
    'text-decoration':decoration(style), 'font-style':style.italic?'italic':'normal', 'font-size': size, 'font-weight': style.bold ? 700 : 500, 'pointer-events': 'none' });
  const clip = svg('clipPath', { id: 'node-label-' + node.id }, svg('rect', {
    x: frame.x + 2, y: frame.y + 2, width: Math.max(1, frame.width - 4), height: Math.max(1, frame.height - 4)
  }));
  text.setAttribute('clip-path', 'url(#node-label-' + node.id + ')');
  for (const [index, string] of displayed.entries()) {
    const part = svg('tspan', { x:lineX(index), dy: index ? lineHeight : 0 });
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
  const pending = new Map(edges), segments=[];
  while (pending.size) {
    let progress = false;
    for (const [id, link] of pending) {
      const from = nodes.get(link.source) ?? (positions.has(link.source) ? pointNode(link.source, positions.get(link.source)) : null);
      const to = nodes.get(link.target) ?? (positions.has(link.target) ? pointNode(link.target, positions.get(link.target)) : null);
      if (!from || !to) continue;
      const { sequenceIndex, offset } = offsets.get(link.id);
      const geometry = linkGeometry(link, from, to, routing(sheet.appearance), offset, sequenceIndex, sheet.nodes,sheet.appearance.spacing,segments);
      if(routing(sheet.appearance)==='smooth')for(let i=1;i<geometry.points.length;i++)segments.push([geometry.points[i-1],geometry.points[i]]);
      positions.set(id, { ...geometry, from, to, sequenceIndex, offset });
      pending.delete(id);
      progress = true;
    }
    if (!progress) break;
  }
  return positions;
}

export function drawing(sheet, selection = new Set(), hover = null, layouts = null, documents=[],media={}) {
  const scene = svg('g', { 'font-family': 'system-ui, sans-serif' });
  if (!sheet) return scene;
  const parents = new Set([...sheet.nodes.map(node => node.parent).filter(Boolean),
    ...sheet.nodes.filter(node => ['InteractionFrame','SequenceGroup'].includes(node.kind)).map(node => node.id)]);
  const collapsed=sheet.nodes.filter(n=>n.details?.sequence?.statement==='expandable+').map(n=>n.details.sequence);
  const hidden=item=>collapsed.some(frame=>+item.details?.sequence?.line>+frame.line && +item.details?.sequence?.line<+frame.end);
  const byParent = new Map();
  for (const node of sheet.nodes) {
    if (!byParent.has(node.parent ?? null)) byParent.set(node.parent ?? null, []);
    byParent.get(node.parent ?? null).push(node);
  }
  for (const list of byParent.values()) list.sort((a, b) => (a.details?.z ?? 0) - (b.details?.z ?? 0));
  const nodeIndex = new Map(sheet.nodes.map(node => [node.id, node]));
  const occupied=sheet.nodes.filter(n=>!parents.has(n.id));
  const thumbnails=new Map();
  function figure(src){
    if(src.startsWith('./canvas-figures/')){
      const id=src.slice('./canvas-figures/'.length),target=media.canvases?.find(s=>s.id===id);
      if(!target || id===sheet.id || media.parents?.has(id))return null;
      if(!thumbnails.has(id)){
        const canvas=normalize(structuredClone(target)),frame=bounds(canvas.nodes);
        const width=Math.max(16,frame.width+16),height=Math.max(16,frame.height+16);
        const scene=drawing(canvas,new Set(),null,null,documents,{...media,parents:new Set([...(media.parents??[]),sheet.id])});
        const preview=svg('svg',{viewBox:[frame.x-8,frame.y-8,width,height].join(' '),width,height},scene);
        thumbnails.set(id,{width,height,data:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(preview))});
      }
      return thumbnails.get(id);
    }
    return /^data:image\/(png|jpeg|gif|webp);base64,/i.test(src)?{data:src}:
      src.includes('/figures/')?media.assets?.[src.split('/').pop().replace(/\.png$/i,'')]:null;
  }
  const draw=node=>{
    const kind=externalLabelKind(node),side=node.details?.text?.placement?.side;
    const external=kind==='external' || kind==='optional' && side && side!=='internal';
    const group=drawNode(node,external?{...sheet.appearance,captions:false}:sheet.appearance,selection.has(node.id),parents.has(node.id),hover===node.id,nodeIndex.get(node.parent),documents.find(d=>d.id===node.concept),figure);
    if(external && sheet.appearance.captions && caption(node))occupied.push(drawExternalLabel(group,node,occupied,nodeIndex.get(node.parent)));
    if(node.family==='sequence')decorateSequence(group,node);
    return group;
  };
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
    if(hidden(node)&&!lifeline(node))continue;
    const group=containers.get(node.parent)??scene;
    const shape=draw(node.details?.sequence?.statement==='expandable+'?{...node,height:36}:node);
    group.append(shape);
    if(sheet.appearance.typeNames && notation(node.family)==='archimate'){
      const outside=node.kind.endsWith('Junction')||node.width<64;
      const width=outside?Math.max(132,node.width):node.width-30;
      if(width>0){
        const id='type-label-'+node.id;
        const y=outside?node.y-16:node.y;
        shape.append(svg('clipPath',{id},svg('rect',{x:node.x,y,width,height:16})));
        const label=svg('text',{x:node.x+5,y:y+12,'clip-path':'url(#'+id+')','font-size':10,fill:'#24374b','pointer-events':'none'});
        label.textContent=title(node.kind);shape.append(label);
      }
    }
    if(parents.has(node.id)){
      const id='children-'+node.id;
      const children=svg('g',{'clip-path':'url(#'+id+')'});
      group.append(svg('clipPath',{id},svg('rect',{x:node.x,y:node.y,width:node.width,height:node.height})),children);
      containers.set(node.id,children);
    }
  }
  const edgeReferences = new Set(sheet.links.flatMap(link => [link.source, link.target]));
  for (const [index, link] of sheet.links.entries()) {
    if(hidden(link))continue;
    const layout = (layouts ??= edgeLayouts(sheet)).get(link.id);
    if (!layout) continue;
    const { from, to, points, sequenceIndex, offset } = layout;
    if ((from.parent === to.id || to.parent === from.id) && !edgeReferences.has(link.id) && !selection.has(link.id)) continue;
    scene.append(drawLink(link, sheet.appearance, selection.has(link.id), index, sequenceIndex, offset, points,occupied));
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

function fitContents(sheet, roots) {
  const children=new Map();
  for(const n of sheet.nodes){
    if(!children.has(n.parent))children.set(n.parent,[]);
    children.get(n.parent).push(n);
  }
  const gap=gridCeil(sheet.appearance.spacing??44), pad=gridCeil(12);
  function resize(node) {
    const style=textStyle(node);
    const text=caption(node), measureText=metrics(style);
    const size=style.size??13, items=children.get(node.id)??[];
    const reserve=items.length || style.vertical==='top'?68:20;
    const ideal=Math.max(1,...text.split(/\r?\n/).map(measureText));
    let width=gridCeil(Math.min(Math.max(300,size*18),Math.max(64,ideal+reserve+14)));
    const lines=wrapText(text,measureText,()=>Math.max(8,width-reserve-14));
    let height=gridCeil(Math.max(32,16+lines.length*size*1.22));
    const swimlane=bpmnContainer(node.kind) && node.kind!=='BlackBoxPool';
    const sideHeader=swimlane && drawioAttributes(node).horizontal!=='1';
    if((style.orientation??(sideHeader?'vertical':'horizontal'))==='vertical')[width,height]=[height,width];
    if(node.family==='event'||node.family==='gateway'||node.kind.endsWith('Junction'))width=height=Math.max(width,height,48);
    if(participant(node))height=Math.max(height,node.height);
    if(items.length){
      const ordered=[...items].sort((a,b)=>a.y-b.y||a.x-b.x);
      ordered.forEach(resize);
      const columns=Math.ceil(Math.sqrt(items.length));
      const widths=Array(columns).fill(0),heights=[];
      ordered.forEach((n,i)=>{
        const col=i%columns,row=Math.floor(i/columns);
        widths[col]=Math.max(widths[col],n.width);heights[row]=Math.max(heights[row]??0,n.height);
      });
      const header=swimlane?gridCeil(swimlaneHeader(node,width,height)):height;
      const left=sideHeader?header+pad:pad,top=sideHeader?pad:header+pad;
      let y=node.y+top;
      for(let r=0;r<heights.length;r++){
        let x=node.x+left;
        for(let c=0;c<columns;c++){
          const n=ordered[r*columns+c];if(!n)break;
          moveBranch(sheet,n.id,x-n.x,y-n.y);n.width=widths[c];n.height=heights[r];
          x+=widths[c]+gap;
        }
        y+=heights[r]+gap;
      }
      width=Math.max(width,left+pad+widths.reduce((a,b)=>a+b,0)+(columns-1)*gap);
      height=Math.max(height,y-node.y-gap+pad);
      if(!sideHeader)node.style={...node.style,vertical:'top'};
    }
    node.width=gridCeil(width);node.height=gridCeil(height);
  }
  roots.forEach(resize);
  for(const n of roots)expandContainers(sheet,n.id);
  return roots.length>0;
}

function architectureByConnections(sheet,nodes,place,spacing,layerOrder) {
  const order=[...new Set(['strategy','business','application','technology',...layerOrder])];
  const ranks=new Map(order.map((name,i)=>[name,i]));
  const selected=new Map(nodes.filter(n=>notation(n.family)==='archimate').map(n=>[n.id,n]));
  if(selected.size<2)return false;
  const graph=new Map([...selected.keys()].map(id=>[id,new Map()]));
  const all=new Map(sheet.nodes.map(n=>[n.id,n]));
  const owner=id=>{let n=all.get(id);while(n && !selected.has(n.id))n=all.get(n.parent);return n};
  for(const link of sheet.links){
    const a=owner(link.source),b=owner(link.target);if(!a||!b||a===b)continue;
    const weight=({Realization:5,Serving:5,Assignment:4,Composition:3,Aggregation:3,Flow:2,Triggering:2})[link.kind]??1;
    for(const [from,to] of [[a,b],[b,a]])graph.get(from.id).set(to.id,(graph.get(from.id).get(to.id)??0)+weight);
  }
  const rows=[],origin=bounds([...selected.values()]);
  for(const layer of order){
    const members=[...selected.values()].filter(n=>n.family===layer);
    if(!members.length)continue;
    const distance=new Map(), queue=[];
    const cross=n=>[...graph.get(n.id)].filter(([id])=>selected.get(id).family!==layer);
    // The interface to a higher layer starts a band. On the top layer the interface faces downward.
    const higher=members.some(n=>cross(n).some(([id])=>ranks.get(selected.get(id).family)<ranks.get(layer)));
    for(const n of members)if(cross(n).some(([id])=>!higher||ranks.get(selected.get(id).family)<ranks.get(layer))){
      queue.push(n.id);distance.set(n.id,0);
    }
    for(const id of queue)for(const next of graph.get(id).keys())if(selected.get(next).family===layer&&!distance.has(next)){
      distance.set(next,distance.get(id)+1);queue.push(next);
    }
    const last=distance.size?Math.max(...distance.values())+1:0,bands=new Map();
    for(const n of members){
      const depth=distance.get(n.id)??last;
      if(!bands.has(depth))bands.set(depth,[]);
      bands.get(depth).push(n);
    }
    const strength=n=>cross(n).reduce((sum,[,w])=>sum+w,0);
    for(const [,band] of [...bands].sort(([a],[b])=>higher?a-b:b-a)){
      band.sort((a,b)=>strength(b)-strength(a)||a.x-b.x||a.id.localeCompare(b.id));
      rows.push(band);
    }
  }
  const column=new Map(),pending=new Set(rows);
  const externalWeight=n=>[...graph.get(n.id)].reduce((sum,[id,w])=>sum+(selected.get(id).family!==n.family?w:0),0);
  // Fix the business interface first. Place connected bands in its column system so
  // even a single service can sit below the second or third business process.
  const business=rows.filter(row=>row[0].family==='business');
  const anchor=[...(business.length?business:rows)].sort((a,b)=>b.reduce((s,n)=>s+externalWeight(n),0)-a.reduce((s,n)=>s+externalWeight(n),0))[0];
  anchor.forEach((n,i)=>column.set(n.id,i));pending.delete(anchor);
  const affinity=n=>[...graph.get(n.id)].filter(([id])=>column.has(id)).reduce((acc,[id,w])=>{
    const weight=w*(selected.get(id).family===n.family?1:3);
    return {sum:acc.sum+column.get(id)*weight,total:acc.total+weight};
  },{sum:0,total:0});
  while(pending.size){
    const row=[...pending].map(row=>({row,weights:row.map(affinity)}))
      .sort((a,b)=>b.weights.reduce((s,v)=>s+v.total,0)-a.weights.reduce((s,v)=>s+v.total,0))[0];
    const occupied=new Set();
    const ordered=row.row.map((n,i)=>({n,score:row.weights[i]})).sort((a,b)=>b.score.total-a.score.total);
    for(const {n,score} of ordered){
      const ideal=score.total?score.sum/score.total:0;
      let slot=Math.round(ideal);
      for(let d=1;occupied.has(slot);d++){
        const low=Math.floor(ideal)-d+1,high=Math.ceil(ideal)+d-1;
        if(low>=0 && !occupied.has(low)){slot=low;break}
        if(!occupied.has(high)){slot=high;break}
      }
      occupied.add(slot);column.set(n.id,slot);
    }
    pending.delete(row.row);
  }
  const pitch=Math.max(...[...selected.values()].map(n=>n.width))+spacing;
  let y=origin.y;
  for(const row of rows){
    const sorted=[...row].sort((a,b)=>column.get(a.id)-column.get(b.id));
    let left=origin.x+column.get(sorted[0].id)*pitch;
    for(const n of sorted){place(n,left,y);left+=n.width+Math.min(spacing,24)}
    y+=Math.max(...row.map(n=>n.height))+spacing;
  }
  return true;
}

export function arrange(sheet, selection, command, layerOrder) {
  const mode = ['layers-connected','grid', 'layers', 'layers-compact', 'layers-aligned', 'layers-columns', 'flow', 'sequence'].includes(command);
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
  if(command==='fit-content')return fitContents(sheet,nodes);
  if (nodes.length < 2) return false;
  const place = (node, x, y) => moveBranch(sheet, node.id, snap(x, false) - node.x, snap(y, false) - node.y);
  const frame = bounds(nodes);
  const spacing = sheet.appearance.spacing;
  if(command==='layers-connected')return architectureByConnections(sheet,nodes,place,spacing,layerOrder);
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
      groupPositions(nodes, rows, command === 'layers-columns', command === 'layers-compact' ? Math.max(gridStep,spacing*.5) : spacing, place);
    }
  } else if (command === 'sequence') {
    const participants = nodes.filter(node => lifeline(node)).sort((a, b) => a.x - b.x);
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
  if (parent.kind === 'VisualGroup' || parent.kind === 'Grouping' || parent.kind === 'GroupFrame') return true;
  if ((node.kind === 'Note' || notation(node.family) === 'archimate') && notation(parent.family) === 'archimate') return true;
  if (notation(node.family) !== 'bpmn' || notation(parent.family) !== 'bpmn') return false;
  if (['Pool', 'BlackBoxPool'].includes(node.kind)) return false;
  if (['Pool', 'Lane', 'Group', 'SubProcess', 'EventSubProcess', 'Transaction', 'AdHocSubProcess'].includes(parent.kind)) return true;
  return node.kind.endsWith('BoundaryEvent') && parent.family === 'activity';
}

export function publicationScene(original,documents=[],media={}) {
  const previous=gridStep;
  setGridStep(original.appearance?.gridStep);
  try{
    const sheet=normalize(structuredClone(original));
    const scene=drawing(sheet,new Set(),null,null,documents,media),frame=bounds(sheet.nodes);
    const host=svg('svg',{style:'visibility:hidden;position:fixed;pointer-events:none',width:1,height:1},scene);
    document.body.append(host);
    try {
      const box=scene.getBBox();
      if(box.width || box.height){
        const right=Math.max(frame.x+frame.width,box.x+box.width),bottom=Math.max(frame.y+frame.height,box.y+box.height);
        frame.x=Math.min(frame.x,box.x);frame.y=Math.min(frame.y,box.y);
        frame.width=right-frame.x;frame.height=bottom-frame.y;
      }
    }finally{host.remove();scene.remove()}
    return {frame,scene};
  }finally{setGridStep(previous)}
}

export async function png(sheet,documents=[],media={}) {
  if(sheet.nodes.some(n=>n.kind==='SequenceIcon'))await loadSequenceIcons();
  const {frame,scene}=publicationScene(sheet,documents,media);
  const padding = 85;
  const width = Math.ceil(frame.width + padding * 2), height = Math.ceil(frame.height + padding * 2);
  const x = frame.x - padding, y = frame.y - padding;
  const root = svg('svg', { width, height, viewBox: [x, y, width, height].join(' ') },
    svg('rect', { x, y, width, height, fill: '#ffffff' }), scene);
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
    return await new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error(t('could.not.generate.png'))), 'image/png'));
  } finally {
    URL.revokeObjectURL(source);
  }
}
