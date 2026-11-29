import {t} from './i18n.js';
import { svg } from './notation.js';
import { gridPorts, midpoint, sideNormal, sidePoint } from './geometry.js';

export function controls(sheet, selection, zoom, drag, layouts, connecting = false) {
  const overlay = svg('g', { 'data-editor-controls': '' });
  if (!sheet) return overlay;
  const scale = 1 / zoom;
  const radius = 4.7 * scale;
  const outline = { fill: '#fff', stroke: '#244fd1', 'stroke-width': 1.55 * scale };
  if (drag?.type === 'marquee') {
    const point = drag.pointerPosition;
    overlay.append(svg('rect', { x: Math.min(drag.start.x, point.x), y: Math.min(drag.start.y, point.y),
      width: Math.abs(point.x - drag.start.x), height: Math.abs(point.y - drag.start.y), fill: '#315fe52b',
      stroke: '#244fd1', 'stroke-width': scale, 'pointer-events': 'none' }));
    return overlay;
  }
  if (drag?.type === 'connect') {
    const origin = drag.origin;
    const pointer = drag.pointerPosition;
    const side = drag.anchor?.side;
    const elbow = side === 'top' || side === 'bottom' ? 'V' + pointer.y : 'H' + pointer.x;
    const path = 'M' + origin.x + ' ' + origin.y + (drag.free ? '' : elbow) + 'L' + pointer.x + ' ' + pointer.y;
    overlay.append(svg('path', { d: path,
      fill: 'none', stroke: '#244fd1', 'stroke-width': 2 * scale, 'stroke-dasharray': 6 * scale + ' ' + 4 * scale, 'pointer-events': 'none' }));
    if(drag.attached)overlay.append(svg('circle',{cx:pointer.x,cy:pointer.y,r:5*scale,fill:'#244fd1','pointer-events':'none'}));
    return overlay;
  }
  if (!selection.size || (drag && !['resize', 'route'].includes(drag.type))) return overlay;
  const id = [...selection].at(-1);
  for(const node of sheet.nodes.filter(n=>selection.has(n.id))){
    outline.fill=node.id===id?'#ffffff':'#b6bfca';
    for (const [dx, dy, direction] of [[0, 0, 'nw'], [1, 0, 'ne'], [1, 1, 'se'], [0, 1, 'sw'], [.5, 0, 'n'], [1, .5, 'e'], [.5, 1, 's'], [0, .5, 'w']]) {
      const x = node.x + dx * node.width, y = node.y + dy * node.height;
      overlay.append(svg('rect', { ...outline, x: x - radius, y: y - radius, width: radius * 2, height: radius * 2,
        rx: scale, 'data-resize': direction, 'data-control-node': node.id, 'aria-label': connecting ? t('drag.to.connect') : t('resize.arg0', direction) },
        Object.assign(svg('title'), {textContent: connecting ? t('drag.to.connect') : t('resize.arg0', direction)})));
    }

    for (const side of Object.keys(sideNormal)) {
      const normal = sideNormal[side];
      let previous=null;
      for (const anchor of gridPorts(node, side)) {
        const center = sidePoint(node, anchor);
        if(previous && Math.hypot(center.x-previous.x,center.y-previous.y)*zoom<15)continue;
        previous=center;
        overlay.append(svg('circle', { ...outline, cx: center.x + normal.x * 13 * scale, cy: center.y + normal.y * 13 * scale,
          r: Math.min(radius, 9), 'data-connect-side': side, 'data-connect-ratio': anchor.ratio,
          'data-control-node': node.id, 'aria-label': t('drag.to.connect') },Object.assign(svg('title'),{textContent:t('drag.to.connect')})));
      }
    }
  }
  outline.fill='#fff';
  const link = sheet.links.find(item => item.id === id);
  const layout = layouts.get(id);
  if (!link || !layout) return overlay;
  const { points, sequence } = layout;
  const handle = (point, attrs) => svg('circle', { ...outline, cx: point.x, cy: point.y, r: radius, 'data-control-link': id, ...attrs });
  if (sequence) {
    overlay.append(handle(midpoint(points), { 'data-route-time': '', 'aria-label': t('move.message.in.time') }));
    return overlay;
  }
  overlay.append(handle(points[0], { 'data-route-anchor': 'source', 'aria-label': t('source.anchor') }),
    handle(points.at(-1), { 'data-route-anchor': 'target', 'aria-label': t('target.anchor') }));
  const middle = midpoint(points);
  overlay.append(handle({ x: middle.x, y: middle.y - 15 * scale },
    { 'data-connect-edge': '', fill: '#e8efff', 'aria-label': t('connect.to.relationship') }));
  for (let index = 0; index < points.length - 1; index++) {
    const a = points[index], b = points[index + 1];
    if (Math.hypot(a.x - b.x, a.y - b.y) < 25 * scale) continue;
    overlay.append(handle({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      { 'data-insert-bend': index, fill: '#eef4ff', 'aria-label': t('drag.to.add.a.bend.control.drag.to.move.this') }));
  }
  for (const { point, index } of layout.bendHandles ?? []) {
    overlay.append(handle(point, { 'data-bend': index, 'aria-label': t('move.bend', index+1) }));
  }
  return overlay;
}
