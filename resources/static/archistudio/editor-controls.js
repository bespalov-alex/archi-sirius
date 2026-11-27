import { svg } from './notation.js';
import { linkGeometry, midpoint, sidePoint } from './geometry.js';

export function controls(sheet, selection, zoom, drag, scene) {
  const overlay = svg('g', { 'data-editor-controls': '' });
  if (!sheet) return overlay;
  const scale = 1 / zoom;
  const radius = 4.7 * scale;
  const outline = { fill: '#fff', stroke: '#244fd1', 'stroke-width': 1.55 * scale };
  if (drag?.type === 'connect') {
    const origin = drag.origin;
    const pointer = drag.pointerPosition;
    overlay.append(svg('path', { d: 'M' + origin.x + ' ' + origin.y + 'L' + pointer.x + ' ' + pointer.y,
      fill: 'none', stroke: '#244fd1', 'stroke-width': 2 * scale, 'stroke-dasharray': 6 * scale + ' ' + 4 * scale, 'pointer-events': 'none' }));
    return overlay;
  }
  if (selection.size !== 1 || (drag && !['resize', 'route'].includes(drag.type))) return overlay;
  const id = selection.values().next().value;
  const node = sheet.nodes.find(item => item.id === id);
  if (node) {
    for (const [dx, dy, direction] of [[0, 0, 'nw'], [1, 0, 'ne'], [1, 1, 'se'], [0, 1, 'sw'], [.5, 0, 'n'], [1, .5, 'e'], [.5, 1, 's'], [0, .5, 'w']]) {
      const x = node.x + dx * node.width, y = node.y + dy * node.height;
      overlay.append(svg('rect', { ...outline, x: x - radius, y: y - radius, width: radius * 2, height: radius * 2,
        rx: scale, 'data-resize': direction, 'data-control-node': id, 'aria-label': 'Изменить размер ' + direction }));
    }
    for (const [side, dx, dy] of [['left', -1, 0], ['right', 1, 0], ['top', 0, -1], ['bottom', 0, 1]]) {
      const lifeline = node.kind === 'Lifeline' || node.kind === 'SequenceActor';
      const ratio = lifeline && dx ? Math.min(.5, 22 / node.height) : .5;
      const center = sidePoint(node, { side, ratio });
      overlay.append(svg('circle', { ...outline, cx: center.x + dx * 13 * scale, cy: center.y + dy * 13 * scale,
        r: radius, 'data-connect-side': side, 'data-connect-ratio': ratio, 'data-control-node': id, 'aria-label': 'Протянуть связь ' + side }));
    }
    return overlay;
  }
  const link = sheet.links.find(item => item.id === id);
  const rendered = [...scene.querySelectorAll('[data-link]')].find(element => element.dataset.link === id);
  if (!link || !rendered) return overlay;
  const source = sheet.nodes.find(item => item.id === link.source);
  const target = sheet.nodes.find(item => item.id === link.target);
  const { points, sequence } = linkGeometry(link, source, target, sheet.appearance.orthogonal,
    Number(rendered.dataset.offset), Number(rendered.dataset.sequenceIndex));
  const handle = (point, attrs) => svg('circle', { ...outline, cx: point.x, cy: point.y, r: radius, 'data-control-link': id, ...attrs });
  if (sequence) {
    overlay.append(handle(midpoint(points), { 'data-route-time': '', 'aria-label': 'Перенести сообщение по времени' }));
    return overlay;
  }
  overlay.append(handle(points[0], { 'data-route-anchor': 'source', 'aria-label': 'Точка начала связи' }),
    handle(points.at(-1), { 'data-route-anchor': 'target', 'aria-label': 'Точка конца связи' }));
  if (!link.route?.points?.length) {
    overlay.append(handle(midpoint(points), { 'data-insert-bend': '', 'aria-label': 'Добавить изгиб протягиванием' }));
  }
  for (const [i, point] of (link.route?.points ?? []).entries()) {
    overlay.append(handle(point, { 'data-bend': i, 'aria-label': 'Переместить точку изгиба ' + (i + 1) }));
  }
  return overlay;
}
