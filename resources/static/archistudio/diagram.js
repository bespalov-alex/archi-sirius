import { glyph, isBpmn, svg, title, tone } from './notation.js';

const GAP = 21;
export function bounds(nodes) {
  if (!nodes.length) return { x: 0, y: 0, width: 600, height: 380 };
  const x = Math.min(...nodes.map(node => node.x));
  const y = Math.min(...nodes.map(node => node.y));
  return { x, y, width: Math.max(...nodes.map(node => node.x + node.width)) - x,
    height: Math.max(...nodes.map(node => node.y + node.height + GAP)) - y };
}
export function measure(family, kind) {
  if (family === 'event' || family === 'gateway' || kind.endsWith('Junction')) return { width: 52, height: 52 };
  return { width: 132, height: 70 };
}
export function normalize(sheet) {
  for (const [index, node] of sheet.nodes.entries()) {
    const size = measure(node.family, node.kind);
    node.x ??= 48 + (index % 4) * 184;
    node.y ??= 52 + Math.floor(index / 4) * 120;
    node.width ??= size.width;
    node.height ??= size.height;
  }
  return sheet;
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

function drawLink(link, from, to, appearance, offset, selected, index) {
  if (link.nested && (from.parent === to.id || to.parent === from.id)) return null;
  const color = selected ? '#2a52d0' : '#4c6481';
  const fromCenter = [from.x + from.width / 2, from.y + from.height / 2];
  const toCenter = [to.x + to.width / 2, to.y + to.height / 2];
  const dx = toCenter[0] - fromCenter[0];
  const dy = toCenter[1] - fromCenter[1];
  const vertical = Math.abs(dx) < Math.abs(dy);
  const side = vertical ? Math.sign(dy) : Math.sign(dx);
  const start = vertical ? [fromCenter[0] + offset, fromCenter[1] + side * from.height / 2]
    : [fromCenter[0] + side * from.width / 2, fromCenter[1] + offset];
  const end = vertical ? [toCenter[0] + offset, toCenter[1] - side * to.height / 2]
    : [toCenter[0] - side * to.width / 2, toCenter[1] + offset];
  const mid = start.map((value, i) => (value + end[i]) / 2);
  const orthogonal = vertical ? 'V' + mid[1] + ' H' + end[0] + ' V' + end[1]
    : 'H' + mid[0] + ' V' + end[1] + ' H' + end[0];
  let d = 'M' + start.join(' ') + ' ' + (appearance.orthogonal ? orthogonal : 'L' + end.join(' '));
  if (from === to) {
    const x = from.x + from.width, y = from.y + from.height * 0.38;
    d = 'M' + x + ' ' + y + ' c55 -48 84 55 0 ' + from.height * 0.35;
    mid[0] = x + 43;
    mid[1] = y + 8;
  }
  const group = svg('g', { 'data-link': link.id, 'aria-label': title(link.kind) + (link.name ? ': ' + link.name : '') });
  const path = svg('path', { d, fill: 'none', stroke: color, 'stroke-width': selected ? 2.8 : 1.65 });
  const dashed = ['Realization', 'Access', 'Influence', 'Flow', 'MessageFlow', 'CrossNotationLink'];
  if (dashed.includes(link.kind)) path.setAttribute('stroke-dasharray', '6 4');
  if (link.kind === 'DataAssociation') path.setAttribute('stroke-dasharray', '2 4');
  const shapeId = 'marker-' + index;
  const diamond = ['Composition', 'Aggregation'].includes(link.kind);
  const triangle = ['Realization', 'Specialization', 'MessageFlow', 'Triggering', 'Flow', 'SequenceFlow', 'Assignment'].includes(link.kind);
  const solid = ['Triggering', 'Flow', 'SequenceFlow', 'Assignment', 'Composition'].includes(link.kind);
  const open = ['Serving', 'Access', 'Influence', 'DataAssociation'].includes(link.kind);
  if (diamond || triangle || open) {
    const d = diamond ? 'M0 5 4.5 1 9 5 4.5 9Z' : open ? 'M0 1 9 5 0 9' : 'M0 1 9 5 0 9Z';
    group.append(marker(shapeId, color, { d, fill: solid ? color : open ? 'none' : '#fff' }));
    path.setAttribute(diamond ? 'marker-start' : 'marker-end', 'url(#' + shapeId + ')');
  }
  group.append(path, svg('path', { d, stroke: 'transparent', 'stroke-width': 13, fill: 'none' }));
  if (link.name && link.name !== title(link.kind) && link.name !== link.kind) {
    const label = svg('text', { x: mid[0], y: mid[1] - 6, 'text-anchor': 'middle', fill: color, stroke: '#f9fbfd',
      'stroke-width': 4, 'paint-order': 'stroke', 'stroke-linejoin': 'round', 'font-size': 12 });
    label.textContent = link.name;
    group.append(label);
  }
  return group;
}

function drawNode(node, appearance, selected, container, highlighted) {
  const { x, y, width, height, kind, family } = node;
  const mode = node.presentation || appearance.mode;
  const [fill, border] = tone(family);
  const stroke = selected ? '#2a52d0' : border;
  const group = svg('g', { 'data-node': node.id, 'aria-label': node.name + ' (' + title(kind) + ')' });
  const tooltip = svg('title');
  tooltip.textContent = node.name + ' · ' + title(kind);
  group.append(tooltip);
  const isSymbol = (!isBpmn(family) && mode === 'symbol') || family === 'event' || family === 'gateway' || kind.endsWith('Junction');
  const largeIcon = isSymbol && !container;
  const canvasShape = !isSymbol || container;
  if (canvasShape) {
    group.append(svg('rect', { x, y, width, height, rx: family === 'activity' ? 10 : 5,
      fill, 'fill-opacity': container ? '.47' : '1', stroke, 'stroke-width': selected || highlighted ? 2.6 : 1.45 }));
  } else {
    const size = Math.min(width, height);
    if (family === 'gateway') {
      const cx = x + width / 2, cy = y + height / 2, radius = size * .44;
      group.append(svg('path', { d: 'M' + cx + ' ' + (cy - radius) + 'L' + (cx + radius) + ' ' + cy + ' ' + cx + ' ' + (cy + radius) + ' ' + (cx - radius) + ' ' + cy + 'Z',
        fill, stroke, 'stroke-width': selected ? 2.6 : 1.4 }));
    } else if (family === 'event' || kind.endsWith('Junction')) {
      group.append(svg('ellipse', { cx: x + width / 2, cy: y + height / 2, rx: size * .46, ry: size * .46,
        fill, stroke, 'stroke-width': selected ? 2.6 : 1.4 }));
    } else {
      group.append(svg('rect', { x: x + (width - size * .88) / 2, y: y + size * .06, width: size * .88, height: size * .88,
        rx: size * .18, fill, stroke, 'stroke-width': selected ? 2.6 : 1.0 }));
    }
    group.append(svg('rect', { x, y, width, height, fill: 'transparent' }));
  }
  const size = largeIcon ? Math.min(width, height) * (family === 'event' || family === 'gateway' ? .83 : .59) : Math.min(24, width * .45, height * .45);
  const icon = glyph(kind, family);
  icon.setAttribute('width', size);
  icon.setAttribute('height', size);
  icon.setAttribute('x', largeIcon ? x + (width - size) / 2 : x + width - size - 7);
  icon.setAttribute('y', largeIcon ? y + (height - size) / 2 : y + 7);
  icon.setAttribute('pointer-events', 'none');
  group.append(icon);
  if (appearance.captions && node.name) {
    const label = svg('text', { x: x + width / 2, y: y + height + 15, 'text-anchor': 'middle',
      fill: '#19324f', stroke: '#f9fbfd', 'stroke-width': 3, 'paint-order': 'stroke', 'font-size': 12,
      'font-weight': selected ? 700 : 540 });
    label.textContent = node.name.length > 38 ? node.name.slice(0, 36) + '…' : node.name;
    group.append(label);
  }
  return group;
}

export function drawing(sheet, selection = new Set(), hover = null) {
  const scene = svg('g', { 'font-family': 'system-ui, sans-serif' });
  if (!sheet) return scene;
  const parents = new Set(sheet.nodes.map(node => node.parent).filter(Boolean));
  const byId = new Map(sheet.nodes.map(node => [node.id, node]));
  const depths = new Map();
  for (const node of sheet.nodes) {
    let depth = 0;
    for (let current = byId.get(node.parent); current && depth < sheet.nodes.length; current = byId.get(current.parent)) depth++;
    depths.set(node.id, depth);
  }
  const ordered = [...sheet.nodes].sort((a, b) => depths.get(a.id) - depths.get(b.id));
  const draw = node => drawNode(node, sheet.appearance, selection.has(node.id), parents.has(node.id), hover === node.id);
  scene.append(...ordered.filter(node => parents.has(node.id)).map(draw));
  const lanes = new Map();
  for (const [index, link] of sheet.links.entries()) {
    const from = byId.get(link.source), to = byId.get(link.target);
    if (!from || !to) continue;
    const key = [from.id, to.id].sort().join('/');
    const count = lanes.get(key) ?? 0;
    const offset = (count % 2 === 0 ? -1 : 1) * Math.ceil(count / 2) * 8;
    lanes.set(key, count + 1);
    const edge = drawLink(link, from, to, sheet.appearance, offset, selection.has(link.id), index);
    if (edge) scene.append(edge);
  }
  scene.append(...ordered.filter(node => !parents.has(node.id)).map(draw));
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
  let node = sheet.nodes.find(item => item.id === id);
  while (node?.parent) {
    const parent = sheet.nodes.find(item => item.id === node.parent);
    if (!parent) break;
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
  for (const group of groups.values()) {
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
  const links = sheet.links.filter(link => ['SequenceFlow', 'Flow', 'Triggering'].includes(link.kind)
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
  const mode = ['grid', 'layers', 'flow'].includes(command);
  const ids = new Set(selection.size ? selection : mode ? sheet.nodes.filter(node => !node.parent).map(node => node.id) : []);
  const parentById = new Map(sheet.nodes.map(node => [node.id, node.parent]));
  const nodes = sheet.nodes.filter(node => {
    if (!ids.has(node.id)) return false;
    for (let parent = node.parent; parent; parent = parentById.get(parent)) {
      if (ids.has(parent)) return false;
    }
    return true;
  });
  if (nodes.length < 2) return false;
  const place = (node, x, y) => moveBranch(sheet, node.id, x - node.x, y - node.y);
  const frame = bounds(nodes);
  const spacing = sheet.appearance.spacing;
  if (command === 'grid') {
    const columns = Math.ceil(Math.sqrt(nodes.length));
    const width = Math.max(...nodes.map(node => node.width)) + spacing;
    const height = Math.max(...nodes.map(node => node.height)) + GAP + spacing;
    nodes.forEach((node, i) => place(node, frame.x + i % columns * width, frame.y + Math.floor(i / columns) * height));
  } else if (command === 'layers') {
    const layers = new Map(layerOrder.map(family => [family, []]));
    for (const node of nodes) layers.get(node.family)?.push(node);
    groupPositions(nodes, [...layers].filter(([, row]) => row.length), false, spacing, place);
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
    const width = Math.max(...nodes.map(node => node.width));
    const height = Math.max(...nodes.map(node => node.height));
    for (const node of nodes) {
      if (command === 'left') place(node, frame.x, node.y);
      if (command === 'top') place(node, node.x, frame.y);
      if (command === 'hcenter') place(node, node.x, frame.y + (frame.height - GAP - node.height) / 2);
      if (command === 'vcenter') place(node, frame.x + (frame.width - node.width) / 2, node.y);
      if (command === 'size') Object.assign(node, { width, height });
    }
  }
  for (const node of nodes) expandContainers(sheet, node.id);
  return true;
}

export function canNest(node, parent) {
  return node && parent && !isBpmn(node.family) && !isBpmn(parent.family);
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
    return await new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Не удалось сформировать PNG.')), 'image/png'));
  } finally {
    URL.revokeObjectURL(source);
  }
}
